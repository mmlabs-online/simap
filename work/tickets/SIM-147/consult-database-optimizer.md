# SIM-147 consult: database-optimizer

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09. Based on the SIM-145/SIM-146 plans, `tx.ts`, `presence.ts` 75-304; `handoffs.ts` and `members.ts` only skimmed; OQ-138 and `device_handoffs` columns not read.)

## 1. Helper SQL — one statement, no settings pre-read
A pre-read costs a round trip and still races a settings change. All inputs bound; rule columns come from a fixed const map of three literal SQL strings, never caller input.

```sql
insert into points_ledger (org_id, member_id, amount, source, ref, actor)
select s.org_id, m.id, s.checkin_early_points, 'checkin_early', $3, 'system'
from points_settings s
join members m on m.org_id = s.org_id and m.id = $2
where s.org_id = $1
  and s.enabled and s.checkin_early_on
  and m.status = 'active' and m.left_org_at is null and m.removal_requested_at is null
  and extract(epoch from (($4::timestamptz at time zone 'Asia/Ho_Chi_Minh')::time)) < s.checkin_cutoff_minutes * 60
on conflict (org_id, member_id, source, ref) do nothing
```

- No row / switch off / rule off / inactive member / after cutoff → zero rows, no error.
- `$4` = the same `now` `checkIn` uses to derive `today` (one instant; injectable in tests). Strict `<`: 09:00:00 does not pay; cutoff 0 never pays.
- Provider check-in: pass server `now`, not the provider's `at` (a late pull of an early arrival would otherwise pay after the cutoff). Confirm against PTS-04.
- Active definition as `recipients.ts:17`: `status = 'active' and left_org_at is null and removal_requested_at is null`.
- `device_return_on_time`: join `device_handoffs h on h.org_id = s.org_id and h.id = $ref`, require `h.kind = 'return'` and `h.status = 'confirmed'` (helper runs after `setConfirmed`); member = `h.from_member_id`; started-on-or-before = `(h.created_at at time zone 'Asia/Ho_Chi_Minh')::date <= $expires::date` where `$expires` = `p.d.expires_on` from `lockPlacement` (read under the device lock before `clearDevice` → expiry in force incl. applied extension). Null expiry → null comparison → nothing inserted. Verify the real "started" column.
- `profile_complete`: same pattern, ref `'profile'`, OQ-138 predicate in the `where`.
- Early check-in row stores only the work date (`ref = today`), per PTS-04.

## 2. What can still raise, and the SAVEPOINT
Normal data cannot fail it (points 1–1000 from settings checks; `actor='system'`; ref is a date/uuid/`profile`; trigger only computes `earn_month`; FK guaranteed by the join; unique absorbed by `do nothing`).
Can still raise: 40P01 deadlock (§3), 55P03 lock timeout (if set), 57014 statement timeout, waiting on a concurrent uncommitted same-key insert (rare; presence serialized per member), schema drift, connection loss.

**Recommendation: narrow SAVEPOINT.** `withTx` aborts on any throw, so without it a points failure rolls back the check-in / return confirm / profile save. Points are an honour-system bonus; the host action is the product.
- `savepoint pts; <insert>; release savepoint pts`; on error `rollback to savepoint pts; release savepoint pts` and continue.
- Catch only DB errors with SQLSTATE in an allowlist: class 23, 40P01, 55P03, 57014, 42xxx. Rethrow connection errors (class 08 / no code) and non-DB errors.
- Hidden-bug mitigation: log at error level with code, constraint, source, rule — no member/personal data (R3); DB tests assert each rule pays (a broken statement fails CI); one test with a stub that throws 23514 asserts the host action still commits and the helper logs.
- A JS try/catch alone is not enough: the aborted transaction needs the savepoint rollback.

## 3. Lock order — ledger row always the last write
- Place the call after `writeAudit`, `notifyRoom`, `writeNotifications`, before the final read (`loadActive`, `loadOne`).
- `checkIn` / `applyProviderCheckIn`: member already locked `for no key update` at the top; the FK's KEY SHARE is compatible. Order member → room (share) → seat (share) → presence → ledger (matches rooms.ts). Call the helper only when the decision is `insert`, never for `reopen`, `same` or refusals (D81); `on conflict` is the backstop.
- `setOwnDisplayName`: holds the member `for update` via `find(..., true)`. Call the helper before the `if (!rows[0]) return` early exit, so a member who already meets the definition (points were off before) is checked even when nothing changed.
- **`confirmReturnOnce` deadlock risk (must fix):** it locks no member row (device → handoff); the ledger FK then takes KEY SHARE on the holder's member row; `deactivateMember` locks member `for update` first, then room, seat, device, handoff → deadlock. Fix: at the top, before `lockPlacement`, `select status from members where org_id=$1 and id=$2 for key share` on `h0.from_member_id` (as `confirmTransferOnce` does for the recipient). Order becomes member → room → seat → device → handoff → ledger. Do it unconditionally.
- My Portal open hook: a GET that writes needs its own `withTx`, locks the member `for no key update` first, then the helper; only 2xx/domain codes (R7).

## 4. Indexes
None needed (`points_settings` by PK; `members` by `(org_id, id)`; conflict probe on `points_ledger_org_member_source_ref_key`; `device_handoffs` by `(org_id, id)`).

## 5. DB tests (fresh `newOrg()` per test; points on via raw `insert into points_settings`; inject `now`)
- Early check-in pays once: cutoff 09:00, `now` 08:59:59 UTC+7 → 1 row (amount = rule points, `checkin_early`, ref = work date, actor `system`, reason null). Checkout + same-day reopen → still 1. Repeated `checkIn` (`same`) → still 1.
- Boundary: 09:00:00 → 0; cutoff 0 → 0; UTC+7 date edge `2026-12-09T16:59Z` vs `2026-12-09T17:01Z` → ref follows UTC+7 date.
- Provider: pays the same; `at` before cutoff but `now` after → 0; skip outcomes (`skip_active`, `skip_today_row`) → 0; provider then self check-in → no double pay.
- Off: no settings row, `enabled=false`, rule off → 0 rows, unchanged response; switching on → no back-fill (OQ-140).
- Deactivated / left / removal-pending → 0.
- After cutoff → 0; check-in still succeeds.
- Return: on/before expiry pays once (ref = handoff id); on expiry day pays; after expiry → 0; no expiry → 0; applied extension turns late into on-time → pays; take-back and transfer → 0; repeated confirm → `handoff_not_pending`, still 1 row.
- Profile: first qualifying save pays once; second → 0; no-change save while met (early-exit path) pays; removing a part takes nothing back; Portal-open pays once, idempotent.
- Side effects: no notification and no `points.*` audit row (OQ-147); `readMemberBalance` equals the paid amount; responses and status codes unchanged.
- Resilience: stub insert throwing → host change committed; parallel `checkIn` pair → 1 ledger row.
- Deadlock regression: concurrent `confirmReturnOnce` + `deactivateMember` for the same holder → no 40P01.

## 6. Performance
+1 statement + 2 savepoint statements (~1 ms) on a path of ~10–12 queries; three PK lookups, no write when off, subtransaction id only when a row is written. No call on `same`/`reopen`/refusals. New member `for key share` on return only waits for `deactivateMember`.

## Open questions for the plan
1. Provider cutoff uses server `now`, not `at`?
2. Verify the handoff "started" column and expiry semantics.
3. OQ-138 profile-complete predicate, evaluable in one SQL statement on the member's own data.
4. Any pool/role-level `lock_timeout` / `statement_timeout`?
5. Hooks honour points off by returning silently (no 409).
