# Security review: SIM-267, attempt 1

**Verdict: PASS for the SIM-267 code. No 🔴, 1 🟡 (release order), 6 💭.** I found no new defect in the merged battle endpoints that must be fixed before battles are switched on. The only precondition is SIM-270.

This was a static, read-only review with Read, Grep and Glob. Paths are relative to `/home/user/simap/`.

## Findings

### 🟡 1. SIM-270 is not done, and this change makes the switch usable in production
`src/ui/gaming/GamingSettingsPage.tsx:44`, `work/tickets/SIM-270/ticket.md:5,43`, `work/batches/2026-12-23-2.md:6,57`
- **State:** SIM-270 is still `BACKLOG`, outside this batch, and needs plan approval. The batch runs with `--auto-merge`. SIM-270 and the SIM-264 security re-check both ask for it before, or together with, this ticket.
- **Scenario:**
  1. SIM-267 is released alone and an Admin turns battles on.
  2. A checked-in member near the arena scripts open and cancel. `openChallenge` (`src/server/pet-battle/challenge.ts:166-214`) has no limit.
  3. Each cycle adds a permanent row and sends two room signals. Each signal makes every viewer run the unindexed query at `src/server/pet-battle/read.ts:73-80`.
- **Fix:** no code change here. Merging is acceptable, but do not release SIM-267 to production before SIM-270. If they must be split, tell Ming that no org should turn battles on until SIM-270 is live.
- Hiding the section was never a security control: an Admin can already call the `PUT` directly. The plan's pre-release query for orgs already enabled is still needed.

### 💭 2. The uuid cast is safe today, but relies on the writers only
`src/server/points/history.ts:76`
- **Not attacker-controlled:** the only app writers of battle rows are `challenge.ts:344-351` and `store.ts:165-172`. Both use the database-generated match id. Request ids go to `pet_battles`, never to the ledger `ref`.
- The cast is inside a `CASE` on the source, so check-in dates and other values are not cast.
- **Remaining scenario:** a manual SQL fix inserts a `battle_*` row with a non-uuid `ref`. Every page containing that row then answers 500, for the member and for Admins. Gift and lottery rows already have the same weakness.
- **Fix (optional follow-up):** a database check that `ref` is uuid-shaped for these sources. This needs a migration.

### 💭 3. The API returns an opponent id that the label does not use
`src/lib/points/history.ts:107-113`
- `battle.opponent.id` is the org-local member id, not the Identity `sub`. `entryLabel` reads only `displayName`.
- Fighters already receive this id in the battle view, and gift rows have the same shape, so nothing new is exposed to them.
- **Fix (optional):** drop `id` from the DTO. Keeping it for consistency with gifts is fine.

### 💭 4. A member who left, or is being removed, can still finish a running match
`src/server/pet-battle/play.ts:43-48`, `src/server/members/gate.ts:25`
- Already recorded as SIM-264 finding 4 and still open. The gate refuses only `deactivated`.
- **Scenario:** with a still-valid token, a fighter whose `left_org_at` was set mid-match can keep choosing and win the pot. They cannot open or accept a new match.
- A match lasts at most 105 s, so this does not block go-live.
- **Fix:** record it as intended, or refuse with 409/422 (never 403, R7).

### 💭 5. An event hold does not include cookies staked in a running match
`src/server/points/event-hold.ts:106-116`, `src/server/pet-battle/store.ts:164-174`
- **Scenario:** two members have 20 cookies each in a running match when an Admin starts the hold. The stakes are already deducted, so they are not held. The winner then receives 40 spendable cookies during the event.
- No cookies are created. The amount is bounded by the stake, and the file comment already accepts later awards.
- **Fix (optional):** document it, or turn battles off about two minutes before a hold.

### 💭 6. A match that can never settle logs on every battle request
`src/server/pet-battle/settle.ts:73-75`
- Already recorded as SIM-264 finding 7. Opening Cookie rules now also triggers this sweep through the settings `GET`.
- The error is swallowed, so the page still works. Only the log volume is affected.
- **Fix (follow-up):** log at most once per match per minute.

### 💭 7. The history `reversed` check scans the whole ledger, across orgs
`src/server/points/history.ts:36`
- The impl log reports a sequential scan as a hashed subplan. It is not a data leak, because the match requires the same `org_id`. It is not from this change.
- Cost grows with every org's rows, and battles add three or four rows per match.
- **Fix (follow-up):** check for a usable index on `(org_id, reverses)` and add a partial one if it is missing.

## What you asked me to check

| Question | Result |
|---|---|
| Name or id from another org | **Not possible.** `pet_battles` and `members` are both joined on `org_id = l.org_id`, and the ledger is bound to the token's org. The composite foreign keys keep both fighters in the match's org. |
| A match the member did not fight | **Not shown.** The join requires `l.member_id in (challenger_id, opponent_id)`. A DB test covers this and the cross-org case (`history.db.test.ts:429-451`). |
| Who sees `battle.opponent` | The member, in their own history, and Admins of the same org (including D86). Managers and other members cannot: the route is `tier: "admin"`, and a member id from another org gives 404. |
| Members who left | Still named, with their current `display_name`, as planned. A null name falls back to the plain label. |
| SQL parameters | All request values are bound. Interpolated parts are constants. The cursor is scoped to the org and the member. |
| Settings section for non-Admins | **Not exposed.** The page returns the forbidden view before mounting `GamingAdmin`, so no request is sent (`GamingSettingsPage.tsx:24-38`). |
| Settings `PUT` | Independently guarded by `tier: "admin"` in the route, and audited. |
| Who reads `GET /api/pet-battles/settings` | Any authenticated member of the org, as GAM-08 says. It returns the switch, the two limits, whether cookies are on, and arena room codes and names. Disabled rooms are hidden from Users. `updated_by` is not returned. |
| Dev demos in production | `/dev/pet-battle` and `/dev/gaming` import the demo only when `NODE_ENV` is `development`; otherwise they call `notFound()`. A test covers the battle page. |
| Secrets | None found in the changed source files I read. The demo uses made-up names and ids. |

## Merged battle endpoints
I re-read all routes in `src/app/api/pet-battles/**` and the non-test files in `src/server/pet-battle/**`.
- **Access:** every route uses `withAuth`. Read, move and give-up answer 404 to non-fighters.
- **Secrecy:** pending moves reach only their owner. Error logs carry a code and, for settlement, the match id, but not the Postgres detail.
- **Cookies:** both members are locked in id order before balance and cap are checked. Payout is protected by the match lock, the `running` check and the unique ledger key.
- **Collusion:** losing on purpose is accepted by the spec (OQ-353).

## What I could not verify
- **The diff itself.** I had no shell, so I reviewed the current files, not `git diff origin/main`. I cannot confirm that no other file changed.
- **Tests, build and `EXPLAIN`.** I ran none. Results quoted here come from `impl-log.md`.
- **The production bundle.** That no demo chunk ships is inferred from the code and its test.
- **Production data.** I cannot see whether an org already has battles on, or whether any `battle_*` row has a non-uuid `ref`.
- **Screenshots.** I did not open them to check for real names.
