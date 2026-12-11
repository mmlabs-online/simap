SIM-171 consult (API platform view). Read-only; no files changed.

## Findings

1. **Spec/ticket conflict on `ref` and the request id.**
   - `docs/spec-v1.md:2190-2192` (PTS-01, D168) says every human-started write, kudos included, carries a browser UUID request id stored as the ledger `ref`. A repeat writes nothing and returns the first result.
   - `docs/spec-v1.md:167` (§4 Kudos) and the ticket say the ledger `ref` = kudos id.
   - Both hold if the body's `requestId` becomes `kudos.id`. The ledger unique key `(org, member, source, ref)` (`db/migrations/20261209120000_points_ledger.sql:26`) then gives replay safety for free.
   - Grants use this same pattern: `findLedgerRowByKey` then a 200 replay (`src/server/points/grants.ts:133-139`).
   - Add a `kudos` primary key on `id` and a unique `(org_id, id)` so the ledger can reference it.

2. **The ticket's "pair window from settings" has no backing column.**
   - `points_settings` only has `kudos_points`, `kudos_weekly_budget` and `kudos_pair_limit` (migration lines 92-94, `src/lib/points/settings.ts:12-14`).
   - OQ-137 (`docs/spec-v1.md:2876-2878`, answered "default", D167) fixes the window as the UTC+7 calendar month, both directions counted together, with the limit Admin-configurable from 1 to 10.
   - So there is no window setting to add. Count pairs per UTC+7 month and do not add a column.
   - The ticket's "Risks" line should be closed this way.

3. **Reusable pieces for the ledger write.**
   - `insertLedgerRow` (`src/server/points/ledger.ts:41`) and `readPointsSettings`.
   - `POINTS_OFF` (409 `points_off`) and `POINTS_NOT_FOUND` (404) from `src/server/points/history.ts:19-22`.
   - `withTx`, `orgQuery`, `writeAudit` and `writeNotifications`.
   - `grantPoints` (`src/server/points/grants.ts:106-187`) is the template: lock, settings, member lookup `for key share`, replay, assignable check, limit check, insert, audit, notify.
   - The member lookup treats status `active`, `left_org_at` and `removal_requested_at` as "not assignable" (`grants.ts:140-146`). Kudos should apply the same test to both sender and recipient.
   - The ledger `reason` check already allows a kudos row to carry the reason (`btrim` equal, 1 to 200 characters, migration lines 36-38). The history join shows the sender's name (`history.ts:28-35`). The recipient's history therefore needs no change.

4. **Validator.**
   - `src/lib/validate/points.ts:18,34` already has `pointsReason` (max 200, control-character check).
   - `docs/spec-v1.md:2263` requires NFC with a code-point count. `src/lib/validate/announcement.ts:24` and `chat.test.ts:24` show the NFC-then-count pattern. Check that `pointsReason` normalizes NFC and counts code points. If it does not, the kudos validator needs its own.
   - Use `hasExactKeys` (body keys `memberId`, `reason`, `requestId`) and reject unknown keys, as `validateGrantBody` does (`points.ts:89-106`).

5. **Notification kind.**
   - New kind `kudos_received`. Follow `mission_claim_*`: migration `20261210150000_mission_claim_notifications.sql` drops and re-adds `notifications_kind_check` as a superset, with `set local lock_timeout`.
   - Also touch `src/lib/notifications/types.ts:2-20`, `build.ts` (a `kudosReceived` builder like `pointsGranted` at `build.ts:159`), `src/ui/copy/notifications.ts` and `src/ui/notifications/notifications-state.ts` (text and href).
   - Entity type `points`, entity id = the ledger row id or kudos id. Payload `{amount}` only, no reason and no sender name.
   - NTF-01 scope is a decision for Ming (see open questions).

## Recommendations

**Migration** `db/migrations/<ts>_kudos.sql`
- Expand-only, with `set local lock_timeout = '5s'` (R2).
- `kudos (id uuid pk, org_id, from_member_id, to_member_id, reason, points int, week date (Monday, UTC+7), created_at)`.
- Org-scoped FKs `(org_id, from_member_id)` and `(org_id, to_member_id)` to `members (org_id, id)`.
- `check (from_member_id <> to_member_id)` and the reason check (btrim, 1-200).
- Add a stored `month date` column, because pair counting is per UTC+7 month. `week` alone cannot serve it. Alternatively compute it from `created_at at time zone 'Asia/Ho_Chi_Minh'`, as the ledger trigger does (migration line 66). Never write 'UTC+7' as a zone name.
- Store the week as the Monday date (`date`). Weeks in an ISO year do not map cleanly to a text key.
- Indexes: `(org_id, from_member_id, week)` for budget, and `(org_id, least(from,to), greatest(from,to), month)` for the pair count.
- Add the notification kind check in the same migration or a sibling.
- Decide whether kudos rows are append-only. Recommended yes, with the same trigger pattern as the ledger, so budget and pair counts cannot be tampered with.

**Pure logic** `src/lib/points/kudos.ts`
- `weekStartUtc7(now)`: Monday of the UTC+7 week, reusing `workDateUtc7` (`src/lib/presence/work-date.ts:4`).
- `checkKudosLimits({ settings, sentThisWeek, pairCountThisMonth, self })` returns one of `self_kudos`, `kudos_budget` or `kudos_pair_limit`.
- `remainingKudos = max(0, budget - sent)`.
- Tests for Sunday 23:59 and Monday 00:00 UTC+7 across the UTC boundary, the month rollover, and budget 0 (allowed 0 to 50, so 0 means every send is `kudos_budget`).

**Server** `src/server/points/kudos.ts`
- Lock first.
  - One tx-scoped advisory lock per sender, modelled on `lockGrantor` (`grants.ts:47-55`), with its own key prefix such as `simap.kudos_send:`.
  - A sender-only lock covers the budget. The pair limit counts both directions, so A to B and B to A, sent in parallel under different locks, could both pass.
  - Fix: also take a pair lock keyed on the ordered pair `least(a,b)` and `greatest(a,b)`. Always take the sender lock first, then the pair lock, so lock order is fixed and cannot deadlock.
  - Alternative: lock on the pair only, plus the sender lock. This is the same thing.
  - This is the one real concurrency trap in the ticket, and `test:db` must cover it with both a same-direction and an opposite-direction parallel send.
- Order checks as `grantPoints` does.
  - Points off (409).
  - Replay lookup. Replay by the same sender returns 200 with the first result. A different sender with the same id is 409 `not_allowed`.
  - Recipient not in org returns 404.
  - Self returns 422 `self_kudos`. Do this before the 404 reveals nothing, as grants do.
  - Sender or recipient not active returns 422 `member_not_assignable`. (The ticket says "refused" without a code. `member_deactivated` is an auth-wrapper code under R7, so use the domain code, 422, consistent with grants.)
  - Then budget, then pair limit.
- Then insert kudos, then the ledger row with `ref = kudos.id`, `actor = sender sub`, `reason` and `amount = settings.kudosPoints`.
- Then `writeAudit` and `writeNotifications` (R7: only after all checks).
- The sender's member id comes from the token `sub`. The sender needs a member row, so a D86 super-admin with no member row cannot send: return 422 or 403 from the auth wrapper, and test it. Check how `myMemberId` (`src/server/notifications/read.ts`) behaves.
- Read remaining budget with the same count query and helper as send, so criterion 3 holds by construction.

**API** `src/app/api/kudos/route.ts`
- POST `{memberId, reason, requestId}` returns 201, or 200 on replay, with `{entry}` or `{kudos}`. Use `withAuth` with the member tier (not `manager`).
- GET `/api/kudos/budget` (or `/api/kudos/limits`) returns `{weeklyBudget, used, remaining, weekStart, resetsAt, points}` with `Cache-Control: no-store`.
  - Add `pairRemaining` per recipient only if the dialog needs it (`?memberId=`). Leave that for SIM-172, but keep the response additive.
  - Return 409 `points_off` when points are off, as `points/limits` does.
- Error body shape: follow `ApiErrorBody` in `grants/route.ts:33-37`. For `kudos_budget` return `{code, limit, remaining: 0}`, and for `kudos_pair_limit` return `{code, limit}`. Do not echo the other member or the reason.
- Use `invalid_request` (400) for a bad body and `invalid_reason` (422) for a bad reason, as grants do.

**Visibility and PTS-10**
- Add no list endpoint beyond history. Admins already see a member's ledger history, including the reason.
- If the sender must see their sent kudos, say where: the ticket says "visible to sender" but there is no sent list in scope. The ledger history shows only the recipient's rows, so either add a small `GET /api/kudos/sent` or declare "sender sees only the dialog result". Raise this with Ming.
- Audit meta only `{memberId, amount}` as grants do (`grants.ts:178`). Add a test that audit meta, logs and the notification payload contain no reason text. A 500 path must not log the body.
- Never put the reason in the notification payload.

**Tests**
- Unit: week and limit helpers, validator, route status mapping (as `points-routes.test.ts`).
- `test:db` (`src/server/points/kudos.db.test.ts`), following the `grants.db.test.ts` and `missions.db.test.ts` patterns.
  - Atomicity: kudos row plus ledger row in one tx, and rollback when a later step fails.
  - Parallel sends: N+k parallel sends against budget N, with exactly N succeeding; the same for pair limit in both directions.
  - Replay with the same request id.
  - Cross-org member returns 404, using R6 `orgQuery` scoping.
  - Deactivated sender or recipient, points off.
  - The schema check `pnpm schema:check` and `migrate:smoke` still pass.
  - The `from <> to` check refuses a direct insert.

## Risks

- **Pair-limit race.** A sender-only lock lets two opposite-direction sends exceed the pair limit. Use a pair lock with fixed ordering (see above).
- **Reversals.** An Admin can reverse a kudos ledger row (`reversals.ts` accepts any non-purchase row). The kudos row then still counts against budget and pair limit. The spec says limits are "counted from these rows", so the plan should state that reversal does not refund budget, as the Manager budget does ("no refund", `grants.ts:26`). Confirm with Ming.
- **Timezone.** Compute weeks and months in UTC+7 from one helper and `Asia/Ho_Chi_Minh` in SQL, not `date_trunc` on UTC (the migration comment at line 4 warns that 'UTC+7' means UTC-7 in POSIX).
- **Settings changed mid-week.** Budget and pair limit are read at send time from current settings. Lowering the budget refuses sends already within the old budget. Fine, but document it.
- **R7.** A 401/403 after a write would repeat the write. The replay key (kudos id = request id) covers the `apiFetch` re-send.
- **Kudos points drift.** `kudos.points` is a snapshot of `kudos_points` at send time, so the ledger amount equals `kudos.points`, not the current setting.
- **R1 and layers.** The new lib code stays pure (`src/lib/points/kudos.ts`) and the server file begins with `import "server-only"`.
- **Notification kind rollout.** The previous image shows an unknown kind as a text-only row, so this is safe. It is expand-only, per the `20261210150000` migration comment.

## Open questions

1. Should the sender be able to list or see their own sent kudos? The spec says visible to the sender, but no read exists.
2. Does a reversal of a kudos ledger row refund the sender's budget or the pair count? Recommend no.
3. Notification kind name: recommend `kudos_received`, entity type `points`.
4. A D86 super-admin has no member row: confirm they cannot send, and confirm the code.
5. Should kudos rows be append-only (trigger)? Recommend yes.
6. Is recipient-side unique `(from, to)` per day or per request id needed? Recommend no: the pair limit already bounds it.

Key paths:
- /home/user/simap-wt171/work/tickets/SIM-171/ticket.md
- /home/user/simap-wt171/docs/spec-v1.md (167, 2186-2192, 2262-2272, 2876-2878)
- /home/user/simap-wt171/db/migrations/20261209120000_points_ledger.sql
- /home/user/simap-wt171/db/migrations/20261210150000_mission_claim_notifications.sql
- /home/user/simap-wt171/src/server/points/grants.ts
- /home/user/simap-wt171/src/server/points/ledger.ts
- /home/user/simap-wt171/src/server/points/history.ts
- /home/user/simap-wt171/src/lib/notifications/build.ts
- /home/user/simap-wt171/src/lib/notifications/types.ts
- /home/user/simap-wt171/src/lib/validate/points.ts
- /home/user/simap-wt171/src/app/api/points/grants/route.ts
