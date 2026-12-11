SIM-171 consult (db/api/security). Read-only. All paths under /home/user/simap-wt171.

## Findings

**Reusable pieces already in place**
- The ledger accepts source `kudos` (db/migrations/20261209120000_points_ledger.sql:30-31). The sign check requires amount > 0 (:33). The reason check allows a 1-200 char reason for any source (:36-38). The unique key is (org_id, member_id, source, ref) (:26).
- Settings columns `kudos_points`, `kudos_weekly_budget` (0-50) and `kudos_pair_limit` (1-10) exist (:92-94, :107-108). They are mapped in src/lib/points/settings.ts:12-14, :48-50. `readPointsSettings` is at src/server/points/settings.ts:12.
- **There is no pair-window column.** OQ-137 (spec-v1.md:2876-2878, answered with the default in D167) fixes the window at the UTC+7 calendar month, with the limit counted across both directions together. Do not add a column. Put the window in the pure helper.
- `src/server/points/grants.ts` is the template to copy:
  - `withTx`, then an advisory lock taken first (:47-55, :114).
  - Settings read and `POINTS_OFF` (:115-116).
  - Member lookup with `for key share`, org-scoped (:117-131), returning 404 `POINTS_NOT_FOUND` for another org's member.
  - Active check: status, `left_org_at` and `removal_requested_at` (:140-146).
  - `insertLedgerRow` (src/server/points/ledger.ts:41), then `writeAudit` with ids and amounts only (:173-179), then `writeNotifications` (:180).
  - Route shape: src/app/api/points/grants/route.ts uses `withAuth`, `readJson`, a validator and `apiError`. It sets `Cache-Control: no-store`.
- The week helper does not exist. src/lib/points/month.ts and src/lib/presence/work-date.ts (`workDateUtc7`, fixed +7 offset) cover only the month and day. Add the ISO-week function to `src/lib/points/kudos.ts`.
- Notifications:
  - No kudos kind exists. The kind check was last widened in db/migrations/20261210150000_mission_claim_notifications.sql:14. The earlier points migration was 20261209130000 (kind check at :10-16, entity type at :17-19).
  - Existing entity type `points` can be reused. Add kind `kudos_received` to `NOTIFICATION_KINDS` (src/lib/notifications/types.ts:2-20), to a builder next to `pointsGranted` (src/lib/notifications/build.ts:159), and to the UI copy and state: src/ui/copy/notifications.ts:73, src/ui/notifications/notifications-state.ts:45 (text and href defaults), and the test at notifications-state.test.ts:305.
  - The migration must be a plain drop and re-add of `notifications_kind_check`, as db/migrations/README.md:308 describes.
- Error codes live in the `API_ERROR_CODES` array in src/lib/api/error.ts (:131-143, last entry `invalid_mission`). Add `kudos_budget`, `self_kudos`, `kudos_pair_limit` and `invalid_reason` (already present). Add UI copy in src/ui/copy/api.ts near :145. The `ApiErrorBody` shape (:147-159) can carry `limit`/`cap`/`remaining` for the budget refusal.
- Sender-side visibility gap:
  - The recipient's ledger row (actor = sender sub) already appears in the recipient's history via `memberPage` (src/server/points/history.ts:67-85) and the Admin's `listMemberHistory` (:184). `HISTORY_COLUMNS` (:28) does not expose `ref` and does expose `reason`.
  - The sender has no ledger row, so "visible to the sender" needs a separate read from the `kudos` table. `listGrantedBy` (:198) is limited to `source in ('grant','mission')` and cannot be reused as is.
  - The ticket scope says "GET remaining budget" and does not list a sent-kudos list. Decide whether it is in or out (see Open questions).
- Spec conflict on `ref`:
  - spec-v1.md:167 says ref = kudos id.
  - spec-v1.md:2190-2192 (PTS-01, D168) says every human-started write, kudos included, carries a browser request id stored as `ref`, and a repeat returns the first result.
  - The two cannot both hold on the ledger row. Resolution: store `request_id` on the `kudos` table with `unique (org_id, from_member_id, request_id)`, and set the ledger `ref` to the kudos id (which is unique). On replay, look up by (org, sender, request_id) and return the first result with 200. Flag this to Ming as a spec-vs-spec point (the spec wins; here it is internally ambiguous).

## Recommendations

1. **Migration `db/migrations/<ts>_kudos.sql`** (forward-only, `set local lock_timeout`, expand-only; R2). Follow the init.sql pattern: composite org FKs and `unique (org_id, id)` (init.sql:3, :53).
   - Columns: `id uuid pk default gen_random_uuid()`, `org_id`, `from_member_id`, `to_member_id`, `request_id uuid`, `reason text`, `points int`, `week date` (the UTC+7 Monday of the ISO week; store the date, which is cheap to compare) and `created_at`.
   - Constraints: `from_member_id <> to_member_id`; `char_length(reason) between 1 and 200` with `btrim(reason) = reason`; `points > 0`; both FKs `(org_id, x) references members (org_id, id)`; `unique (org_id, from_member_id, request_id)`; `unique (org_id, id)`.
   - Indexes: `(org_id, from_member_id, week)` for the budget count. For the pair count, use two lookups on `(org_id, from_member_id, to_member_id, created_at)` (A to B plus B to A), or one index on `(org_id, least(from,to), greatest(from,to), created_at)`. Pick one in the plan and EXPLAIN it.
   - Same migration: add `kudos_received` to `notifications_kind_check`.
   - Append-only is not required by the spec for `kudos`. Consider a no-update/delete trigger to match the ledger, because the limits are counted from these rows (spec:167); otherwise an Admin-level delete would silently free budget.
2. **`src/lib/points/kudos.ts`** (pure, lib layer):
   - `weekStartUtc7(now)` as the Monday date (ISO week, UTC+7 fixed offset, same approach as work-date.ts:1-8).
   - `pairWindowStartUtc7(now)` as the first of the month, reusing `earnMonthUtc7` (month.ts:4).
   - `checkKudosLimits({settings, usedThisWeek, pairCount})` that returns the first failing code.
   - `remainingKudos(budget, used)`; reuse `remainingBudget` from limits.ts:4, which never goes negative.
   - Tests for week boundaries: Sunday 23:59 UTC+7, Monday 00:00 UTC+7, a year boundary and ISO week 53. Note that UTC and UTC+7 disagree for the 17 hours before each +7 Monday, so test instants around 16:59 and 17:00 UTC Sunday.
3. **Concurrency** (`src/server/points/kudos.ts`):
   - Take the sender's advisory lock first, using a new key such as `simap.kudos_send:<org>:<sub>`.
   - The budget is per sender, so the sender lock covers it.
   - The pair limit is cross-sender (A to B and B to A). A sender-only lock lets A and B send to each other in parallel and exceed the pair limit. Also take a pair lock keyed on the sorted member id pair.
   - Always take the locks in a fixed order (sender lock, then pair lock) to avoid deadlock. Two opposite sends A to B and B to A take different sender locks and the same pair lock. Sender-then-pair is a consistent order for each send, but the two sends hold different sender locks and then contend only on the pair lock, so there is no cycle.
   - Do not reuse `lockGrantor` (its key is `simap.points_grant:`); it is a different budget.
   - Alternative: `pg_advisory_xact_lock` on both, taken in sorted-id order.
4. **Send order** (mirrors grants.ts, R7: every 401/403-class check before any write):
   1. locks.
   2. settings and `POINTS_OFF` (409).
   3. replay lookup by (org, sender member, request_id), returning 200 with the first result.
   4. resolve the sender's member row from the token `sub`; a super-admin with no member row has no kudos to send, so refuse.
   5. resolve the recipient in the scope org. A missing or other-org member gives 404 `not_found`.
   6. self gives 422 `self_kudos`.
   7. sender or recipient not active gives 422 `member_not_assignable`.
   8. weekly budget, then pair limit.
   9. insert the kudos row, then the ledger row (`source:'kudos'`, `amount = kudos_points`, `ref = kudos.id`, `reason`, `actor = sender sub`), then audit, then notification.
   - Put the replay lookup before the active and limit checks, so a re-send after the limit was reached still returns the first result. grants.ts does this at :133-139.
   - Check self before the 404 or active checks only if the 404 check can pass without leaking. Doing the lookup first means self can only be compared after the member row is found; that is fine.
5. **GET remaining budget**:
   - Route `src/app/api/kudos/budget/route.ts` or `/api/kudos/remaining`.
   - It must call the same functions (`weekStartUtc7`, a shared `usedThisWeek` query) that send uses, so the "matches what send enforces" criterion holds.
   - Return `{budget, used, remaining, points}`; optionally `pairLimit`.
   - It gives 409 `points_off` when off. It runs on a read-only pool and takes no lock (the figure is advisory).
6. **Validator** in `src/lib/validate/points.ts` (or a new `kudos.ts` in `src/lib/validate/`), shaped like `validateGrantBody` (:91-106):
   - Exact keys `memberId`, `reason`, `requestId`; canonical UUIDs.
   - The reason is NFC-normalised, trimmed, and counted in code points. `[...s].length` is 1-200, not `.length` (UTF-16 units). The SQL `char_length` counts code points, so the two agree. Note that `v.normalize("NFC").trim()` at :32 is already used; reuse it.
   - Test with an astral character such as an emoji, 200 code points exactly, and 201.
   - The ticket says "points" is not client-supplied; do not accept an amount from the client.
7. **Privacy (PTS-10, AC 5)**:
   - Audit meta: `{kudosId, memberId (recipient), amount}`. Do not put the reason in meta, and do not log the pair beyond ids. grants.ts:178 sets the pattern.
   - No `console.*` of the body.
   - The kudos table's `from`/`to` pair is business data, but do not echo the reason in error bodies.
   - Check the `writeAudit` implementation and any request logger for body capture.
8. **Auth wrapper** (R7): `withAuth` with `tier` member (the default, not `manager` as in grants/route.ts:41), so 401/403 only come from the wrapper. Use `ctx.sub` for the sender, never a body field. Roles come only from the token (R6). The sender is identified by `sub` to `members.sub`.
9. **Tests** (R5):
   - Unit: week and pair helpers, validator, limit order.
   - Route tests like src/app/api/points/points-routes.test.ts.
   - `test:db`: parallel sends (use `Promise.all` of N+1 sends against budget N; assert exactly N succeed and N ledger rows); parallel A to B and B to A against pair limit 2; replay returns 200 with no new row; another-org member answers 404; deactivated sender and recipient refused; points off refused; the DB check `from <> to` (direct insert); a ledger row written together with the kudos row (rollback test: force the notification to fail, and check both rows are gone); the sender's balance unchanged; the budget GET equals what send enforces after each send.
   - `pnpm schema:check` and `migrate:smoke`. Update db/migrations/README.md (it documents each migration).

## Risks

- **Pair-limit race:** a sender-only lock does not protect the cross-direction limit (Recommendation 3). This is the most likely defect.
- **Budget window mismatch:** the UTC+7 week versus a UTC `date_trunc('week')`. Compute the week start in code, pass it as a parameter, and use that same value for the stored `week` column, the count in send, and the count in GET. A mismatch makes GET disagree with send.
- **Settings change mid-week:** lowering `kudos_weekly_budget` below what was used gives `remaining = 0`, not a negative number (`remainingBudget` handles it). Changing `kudos_points` does not alter old rows, since `points` is stored per kudos.
- **Sender deactivation:** "points off refuses" and the status checks read the member row, but a `member_deactivated` code is returned by the auth wrapper (R7). A deactivated sender with a still-valid token must be caught by the wrapper, not mid-transaction, so check how `withAuth` treats members (CLAUDE.md R7 lists `member_deactivated`).
- **Idempotency vs ledger key:** if the plan uses ref = request id on the ledger (D168 literal reading) and the kudos id is also needed (spec:167), the two references conflict. Decide before coding (Finding on `ref`).
- **Super-admin:** a D86 super-admin has no member row, so they cannot send kudos. Return a clear refusal (compare how `no_linked_member` is used in missions/seats).
- **Notification leak:** the notification payload must not carry the reason or the sender's name beyond what NTF-01 shows. Decide the payload: `{amount}` only is the safest, like `points_granted`; a sender display name would be a new privacy surface under PTS-10.
- **Scope drift (R4):** the sent-kudos list for the sender, any UI copy beyond error strings, and SIM-172's dialog are separate.

## Open questions

1. Kind name: `kudos_received` (recommended, consistent with `points_granted`/`mission_claim_*`) or `points_kudos`? Entity type: reuse `points` with the ledger row id (consistent with `pointsGranted`) or the kudos id? Reusing the ledger row id lets the UI link to the history entry.
2. Does the sender need a read of the kudos they sent (spec:2271 says visible to the sender) in this ticket, or does SIM-172 add it? Recommend a small `GET /api/kudos/sent` keyed on the token sub, with the keyset pagination used in history.ts, in this ticket only if Ming agrees. Otherwise list it as a follow-up.
3. Ref vs request id (see Findings): approve the kudos-table `request_id` approach?
4. Should `kudos` be append-only (trigger) like the ledger?
5. Is a message to the recipient showing the sender's name acceptable under PTS-10 (the history row already shows the actor name via `HISTORY_ACTOR_JOIN`, history.ts:34-35, so the recipient already learns the sender)?
6. Gate is plan-approval; Areas include `security` and `db`, so check `.github/risk-tiers.yml` for High paths (migrations, auth) before planning.
