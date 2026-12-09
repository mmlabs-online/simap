# Consult — api-platform-engineer (SIM-169)

## Findings

- The merged grant path in `src/server/points/grants.ts` is the template, and the mission code should follow it closely:
  - `withTx`, then the advisory lock per grantor, then `readPointsSettings` (off returns `POINTS_OFF`, i.e. 409 `points_off`), then the checks, then `insertLedgerRow`, then `writeAudit`.
  - The route calls `withAuth(..., { tier: "manager" })`, then `readJson`, a validator and `getPool` (503 if there is no pool), then `apiError`.
  - 401/403 come only from `withAuth`, before any side effect (R7). Domain refusals are 409/422.
- The budget lock and the budget sum are private to `grants.ts`:
  - The lock key is `hashtextextended('simap.points_grant:' || org || ':' || sub, 0)`.
  - `usedInMonth` is not exported. It sums `amount` for `actor = sub`, `source in ('grant','mission')` and `earn_month = earnMonthUtc7(now)`. The partial index `points_ledger_org_actor_month_idx` already covers it, and mission rows are already counted.
  - Mission approvals must take the same lock and the same sum, or concurrent grant and approve calls can overspend.
- The ledger already supports missions:
  - The unique key `(org_id, member_id, source, ref)` gives D168 idempotence. Using `ref = claim id` with `source = 'mission'` makes a re-send a no-op.
  - The sign check needs amount > 0.
  - `reason` is optional for the `mission` source (required only for grant and reversal).
  - `actor` must be the approver's sub.
  - `insertLedgerRow` uses `on conflict do nothing`, so after `inserted: false` look the key up with `findLedgerRowByKey`. Never treat 0 rows as a replay.
- `checkGrantLimit` / `remainingBudget` in `src/lib/points/limits` do the per-grant and monthly checks. Reuse them. Admin has a separate per-grant cap (`adminGrantCap`) and no monthly budget.
- `mission_closed`, `invalid_points` and similar codes may need adding to `src/lib/api/error.ts` and `src/ui/copy/api.ts`. `not_allowed`, `points_off` and `grant_limit` already exist. I grepped only `error.ts`, so check for `mission_closed` and the other new codes yourself.
- The spec says the per-grant cap applies at create and edit (PTS-06). Approval is not re-checked against the cap, only against the monthly budget. A Manager reward is checked at create and edit against `managerGrantCap`; an Admin creator is checked against `adminGrantCap`.

## Recommendations

### Routes (all `withAuth`, `dynamic = "force-dynamic"`, `Cache-Control: no-store`)

| Method and path | Tier | Purpose |
|---|---|---|
| `GET /api/missions` | member | Open missions plus own claims |
| `POST /api/missions` | manager | Create |
| `GET /api/missions/[id]` | member | Detail; pending claims only for the creator or an Admin |
| `PATCH /api/missions/[id]` | manager | Edit (creator or Admin) |
| `POST /api/missions/[id]/close` | manager | Close (creator or Admin; closing again is a 200 no-op) |
| `POST /api/missions/[id]/claims` | member | Claim ("Done") |
| `DELETE /api/missions/[id]/claims/mine` | member | Withdraw own pending claim |
| `POST /api/missions/[id]/claims/decide` | manager | Bulk decide |

- Put the handler code in `src/server/points/missions.ts` with `import "server-only"`. Put validators in `src/lib/validate/missions.ts`. Add route tests for every refusal code.
- `GET /api/missions` should return a `waiting` count (pending claims across the missions the caller may decide). A user-tier member gets none.
- "Creator or any Admin" is enforced in the server function (the route tier only gates Manager+).
  - A Manager who is not the creator gets 409 `not_allowed`. That is the code `grants.ts` already uses for this refusal.
  - The ticket's "User refused with 422 `not_allowed`" refers to create, edit and close by a User. Decide how `withAuth` tier refusal is expressed (see Risks).

### Request and response shapes

- Create/edit body: `{ title, description, link?, reward, maxClaimants?, dueDate? }`. Edit is a partial update, and a null clears an optional field.
  - Check the exact `points` key naming against `validateGrantBody`.
  - `dueDate` is a date in UTC+7. "Past due" means today (UTC+7) is after the due date; state this in the validator.
  - The link must be `https://` only and at most some length (propose 2,000).
- Mission response: `{ mission: { id, title, description, link, reward, maxClaimants, dueDate, status, createdBy: memberId, createdAt, closedAt, claimCount (pending+approved), myClaim?: {id,status}, pendingClaims?: [{id, memberId, createdAt}] } }`. Keep Identity subs out of the response; use member ids.
- Claim: 201 with `{ claim }`. A repeat while pending returns 409 `already_claimed`. The unique key (org, mission, member) means one claim ever per member per mission (OQ-150). That includes rejected and withdrawn claims, so a withdrawn claim cannot be re-claimed.
- Claim refusals:
  - 409 `mission_closed` for closed, past due, or full. Full means count of pending+approved claims ≥ `max_claimants`.
  - 422 `own_mission` for the creator claiming their own mission.
  - 404 for another org's mission.
- Lock the mission row (`for update`) inside the claim transaction so max claimants cannot be exceeded under concurrency.
- Bulk decide body: `{ decision: "approve" | "reject", claimIds: string[], note?: string }`.
  - Limit `claimIds` to 1–100 unique ids.
  - Note is optional, at most 200 code points, NFC, same as the reason validators.
- Bulk decide result is 200 with `{ results: [{ claimId, outcome: "applied" | "skipped", reason?, ledgerEntryId? }], applied: n, skipped: n, remaining: number | null }`. Reasons are a closed enum:
  - `not_found`
  - `not_pending` (already decided or withdrawn)
  - `over_budget` (with the same `cap`/`remaining` data as `grant_limit`)
  - `member_not_assignable` (claimant left or is deactivated)
  - `wrong_mission`
- The endpoint is scoped to one mission (the id is in the path). Claim ids that belong to another mission or org become per-claim `not_found`, not a 404 for the whole request. The 404 for the whole request is only for the mission id itself.
- Rejection never touches the budget or the ledger.

### Bulk decide behaviour (one transaction, per-claim result)

- One `withTx`: advisory lock for the approver (same key), settings check (`points_off`), mission lookup (org-scoped, 404), creator-or-Admin check, then `select ... for update` on the claims in id order (stable order avoids deadlocks).
- Compute `used` once with the shared `usedInMonth`, then add each approved amount to it as you go. For each claim in input order:
  - If a Manager and `reward > remaining`, mark it skipped with `over_budget`.
  - Otherwise insert the ledger row.
  - Do not abort the transaction on a skip.
- Sums:
  - The reward is read from the mission at decision time. Do not store the amount on the claim.
  - Admin approvals are not subject to the monthly budget, but the sum is still written because Admin actor rows are still counted if the Admin is also a Manager (they are not; skip).
  - Do not apply the per-grant cap at decide (spec: create and edit only).
- Approve steps per claim:
  - `update mission_claims set status='approved', decided_by, decided_at, note where status='pending'`.
  - `insertLedgerRow({ source: 'mission', ref: claimId, amount: reward, actor: ctx.sub, reason: null })`.
  - If `inserted: false`, `findLedgerRowByKey` and treat it as already applied (idempotent), reusing the existing row.
- Order matters for R7. All auth and refusal checks happen before the first write. Skips are inside the result, not HTTP errors. Responses after writes are always 200.
- Re-sending the same request is harmless: already-approved claims return `not_pending` (or `applied` with the same ledger id, see Open questions).
- Claims stay decidable after close, so do not check mission status at decide.
- The tier check for Manager approvers uses `ctx.tier`. An Admin who is the creator uses the Admin path. Budget accounting uses the approver's sub, not the creator's.

### Idempotence

- Claim creation: the unique key plus `on conflict do nothing`.
- Ledger: `ref = claim id` (D168).
- Create mission: no natural key. Propose an optional `requestId` stored on the mission, or accept the risk (see Open questions).

### Budget lock sharing

- Export from `src/server/points/grants.ts` (or move to a new `src/server/points/budget.ts`) `lockGrantor(db, scope, sub)` and `usedInMonth`, so the key string exists in one place. Do not copy the SQL.
- Both grants and mission approvals call `lockGrantor` first. Only one lock per transaction per grantor, so no deadlock between them.
- Add a `test:db` case: concurrent grant and bulk approve cannot together exceed the budget.

### Audit (`writeAudit`, ids only)

- Actions: `mission.create`, `mission.edit`, `mission.close`, `mission.claim_decide`.
- Entity is `missions` / `mission_claims`. `meta` carries ids and counts: e.g. `{ missionId, decision, claimId }` or `{ changed: ["reward","title"] }` (field names, not values).
- Use one audit row per decided claim, or one per bulk call with ids and counts. Propose one row per applied or rejected claim (matches DEV-14 per-device audit).
- Do not audit claim create or withdraw (not required by the spec). Do not notify (OQ-142 says a decision claim does notify the claimant; see the first question).

### Cross-cutting

- R6: every query goes through `orgQuery` and is scoped by `ctx.scope`. A mission or claim id from another org returns 404 `not_found` (via the mission lookup). Add `test:db` cases for R6 and ledger idempotence.
- Roles come only from `ctx.tier`. Do not read `members.tier`.
- Every route reads `readPointsSettings` first, so all return 409 `points_off` while points are off.
- Never delete missions. Close sets `status = 'closed'` and `closed_at`.
- Editing a closed mission is refused (409 `mission_closed`). Reward edits do not change claims already approved.

## Risks

- Spec conflict: PTS-06 bullet 4 says "no NTF-01 per claim" (waiting count only), but PTS-03/OQ-142 and the notifications entry at spec line 1267 say a member is notified when their claim is approved or rejected. The ticket's out-of-scope note ("Notifications per claim (OQ-142: none)") reads only the first half. Flag to Ming. Default: notify the claimant on decision (via `writeNotifications`, needs a new notification kind and a migration, which SIM-168 does not include), or defer to a follow-up.
- Budget overspend if approvals skip the shared lock. Mitigation above.
- Deadlocks: lock order must be advisory lock, then mission row, then claim rows by id. Never lock a member row before the advisory lock.
- `apiFetch` re-sends once on 401/403, so no domain refusal after a write may use those codes (R7).
- A claimant who left the org or was deactivated between claim and decision would otherwise receive points. Skip with `member_not_assignable`, as grants do.
- Full-mission check races with concurrent claims unless the mission row is locked.
- Creator-cannot-claim is API-only (SIM-168 default). A race on a mission's creator change cannot happen (the creator is immutable), so this is safe.
- SIM-168 is not merged yet. Column names (`reward_points`, `max_claimants`, `created_by`, `decided_by`) and the read helpers in `missions-sql.ts` may differ from what I describe; re-check before coding.

## Open questions (with proposed defaults)

1. Notify the claimant on approve/reject? Default: yes in a follow-up ticket; SIM-169 writes none, as its out-of-scope line says. Ming should confirm.
2. Bulk decide in one transaction or per claim? Default: one transaction with a per-claim skip result (the ticket's default).
3. Re-sending an approve for an already approved claim: `skipped` with `not_pending`, or `applied` with the existing ledger id? Default: `skipped / not_pending`, and exactly one ledger row stays.
4. Should the user tier refusal for create/edit/close be 422 `not_allowed` (the ticket says so) while `withAuth` gives 403 `forbidden` for tier violations? Default: use `withAuth { tier: "manager" }` (403 `forbidden`, as the grants route does) for create/edit/close, and use 409 `not_allowed` for "not the creator and not Admin". The AC "User is refused (422 `not_allowed`)" needs a wording fix, or the routes must use `tier: "member"` and check the tier in the server function. Ask Ming or fix the AC. R7 prefers the wrapper.
5. Max length of the link: default 2,000 characters; the DB check in SIM-168 does not bound it, so add an API check.
6. Create idempotence: default is an optional `requestId` stored on the mission, otherwise accept duplicate missions on a double click (the UI disables the button).
7. Does "full" count pending claims? Default: pending + approved count toward max claimants; rejected and withdrawn free the slot (but cannot be re-claimed by the same member).
8. Does a Manager see only their own missions' pending claims, and may an Admin edit another creator's mission? Default: Admin may edit and close any mission, and decide any claim; a Manager only their own (ticket AC 4). Reward at edit is checked against the editor's cap.
9. Whether to rate-limit bulk decide size: default 100 ids per call, 422 `invalid_request` above.

Files read: `/home/user/simap-wt169/src/server/points/grants.ts`, `/home/user/simap-wt169/src/server/points/ledger.ts`, `/home/user/simap-wt169/src/app/api/points/grants/route.ts`, `/home/user/simap-wt169/db/migrations/20261209120000_points_ledger.sql`, `/home/user/simap-wt169/db/migrations/20261209130000_points_notifications.sql`, `/home/user/simap-wt169/docs/spec-v1.md` (PTS-02/03/06, OQ-150).
