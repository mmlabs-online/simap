# Security review: SIM-270, attempt 1 (pet battle opening limit and indexes)

**Verdict: PASS. No 🔴, no 🟡, 6 💭.** I found no way around the limit. None of the notes needs a code change in this ticket; note 1 is worth telling Ming.

This was a static, read-only review with Read, Grep and Glob. I ran nothing. Paths are relative to `/home/user/simap/`.

## Earlier findings: are they closed?

| Finding | Status | Why |
|---|---|---|
| SIM-264 no. 1, room read scans the battle history | **Closed** | The live read uses the partial index `pet_battles_org_room_live_key`. The history read (`src/server/pet-battle/read.ts:47-49`) matches `pet_battles_org_room_finished_idx` in filter and order. Cancelled and expired rows are not in that index, so open/cancel loops cannot slow it. The impl log reports the `EXPLAIN` test green. |
| SIM-264 no. 2, no rate limit on open and cancel | **Closed** | Every insert passes the limit. An open/cancel loop now makes at most 10 rows and 20 signals per 10 minutes, per member and org. Holding the arena without a loop is still possible, see note 1. |
| SIM-267 no. 1, SIM-270 must ship with or before the battle switch | **Closed in code; the release order still applies** | It closes in production once this image and migration are live. Until then, no org should turn battles on. |

## Findings

### 💭 1. One member can still hold an arena for a full 10 minutes within the limit
`src/lib/pet-battle/gates.ts:6,9`, `src/server/pet-battle/challenge.ts:219-225`
- **Scenario:** a member opens at the highest stake, lets the challenge expire after 2 minutes, then opens again. Five openings cover 10 minutes and the limit allows ten. Others get `arena_busy`.
- **What softens it:**
  - Anyone near who has the cookies can accept.
  - If the challenger walked away, that attempt cancels the challenge.
  - An accepter who is short of cookies or cap is refused and does not free the arena (`challenge.ts:353-354`).
- This is the approved rule (2-minute expiry, 10 in 10 minutes), and the ticket's goal covers only open/cancel loops. It is not a defect of this change.
- **Fix (Ming's choice, follow-up):** if it happens in practice, add a pause for the same member after an expired challenge, or a shorter expiry.

### 💭 2. Refused openings and re-sends are cheap to send without limit
`src/app/api/pet-battles/route.ts:37-38`, `challenge.ts:201-230`, `src/server/db/pool.ts:15`
- Each one still runs the settlement probe and a short transaction with several reads. The chosen placement (limit last) adds a few reads.
- **Scenario:** one member sends many openings in parallel. They queue on that member's own row, and each waiting request holds one of the 5 pool connections that all orgs share. Other requests can then slow down or hit the 3 s connect timeout.
- The queue on the own row existed before this ticket (SIM-264 N2). The limit neither causes nor fixes it, and no signal or row results.
- **Fix (follow-up):** a small in-process request limit per org and `sub` on battle writes, before any database work, or a short `lock_timeout` on these transactions.

### 💭 3. Cancel, moves and give-up lock a match before checking who is asking
`challenge.ts:267-270`, `src/server/pet-battle/play.ts:43-47`
- **Scenario:** a spectator gets the match id from the room read and floods `POST /[id]/cancel`. Each call takes the match row `for update`, then answers `not_allowed`. The fighters' moves queue behind these calls, which matters with an 8 s window. Settlement sweeps in "skip" mode pass over the row while it is locked.
- Each lock is short, no data leaks and nothing is written. This existed before the ticket.
- **Fix (follow-up):** read the match unlocked, refuse anyone who is not the challenger or a fighter, then lock and recheck status. The challenger never changes and a set opponent never changes (trigger).

### 💭 4. A member's own battle read still grows with their history
`read.ts:130-137`
- The limit caps growth at 1,440 own openings a day, so this is now slow. A member who scripts it for months makes their own `GET /me` slower and can repeat it.
- Already listed as a follow-up in the plan.
- **Fix:** split it as the room read was. Find the live match through `pet_battle_fighters`, then the newest finished match per side with `limit 1` and a suitable index.

### 💭 5. The import guard does not forbid `src/test` in production code
`scripts/check-layers.mjs:29-35,63-65`
- `layerOf` returns null for `src/test/**`, so an import of `@/test/db/pet-battle` from server code would pass `check:layers`.
- Today nothing does this: a search of all non-test files under `src` found no such import.
- **Fix (follow-up):** report any non-test file that imports from `src/test/`.

### 💭 6. Parallel openings against the limit are not tested
`src/server/pet-battle/challenge.db.test.ts:712-804`
- The plan's reason is right for two plain parallel openings: the second gets `already_in_battle`. The lock order is correct by reading, so this is only a regression guard.
- **Fix (optional):** give a member nine stored openings, send several openings with different ids in parallel, cancel the winner, and expect exactly one new row and 429 for the next opening.

## What you asked me to check

| Question | Result |
|---|---|
| Parallel requests | **Safe.** The own member row is locked first (`challenge.ts:202-207`) and held to commit. The count is a later statement at the default isolation level, so it should see every committed opening. |
| Several request ids | Each new id is counted. The count does not use the request id. |
| Replay ids | Looked up by org, member and id. A known id returns the stored challenge, with no write and no signal. The conflict path (`:248-253`) only reads. |
| Several rooms or arenas | The count has no room filter, so all arenas share one limit. |
| Several orgs | One limit per org, as specified. Each org needs its own membership, check-in and position. |
| Clock | Database clock, read after the member lock, and the same value is stored as `opened_at`. The client sends no time. No app code changes `opened_at` or deletes battle rows. |
| Boundaries | `opened_at > now - 10 min` agrees with `openWaitS`: exactly 10 minutes old is free again. The longer wait wins. |
| Member lock and R6 | Count, lock and insert are all bound to the token's org; the member comes from the verified `sub`. `members.tier` is not used. |
| Refused opening | Returns before the insert and `notifyRoom`, so it writes and signals nothing. The route's earlier settlement sweep may end an overdue match and signal that. This is existing GAM-10 behaviour. |
| Accept | Not limited, but each success or cancellation needs an open challenge, so the challenger's limit bounds it. |
| Cancel | Signals once per opening; a re-send is silent. |
| Moves and give-up | A repeated move signals nothing unless overdue rounds are resolved. A match has at most 10 rounds. |
| Reads | Not limited, and may trigger settlement. The room read is now cheap; see note 4 for `/me`. |
| Retry-After and error | Whole seconds from the caller's own openings only. The body has just the code. The 429 comes last, so it reveals nothing about other members. |
| R7 | 429 is a domain refusal before any write of the opening. No late 401/403. |
| Client | Accepts digits only from the header and formats them as text. No injection path. |
| Trigger-disabling helpers | **Not reachable from production.** `ageOpens` is in `src/test/db/pet-battle.ts` and is imported only by `*.db.test.ts` files. The final image copies the standalone build and `db/`, not `src`. The test pool points to a throwaway `simap_test_*` database, and the suites that use these fixtures import `assertTestDb`. The trigger change is transactional, so an error rolls it back. |
| Dev demo | Still behind `NODE_ENV === "development"`; otherwise `notFound()`. |
| Migration and R2 | Two plain `create index` statements and no data change; the previous image ignores them. Writes to `pet_battles` are blocked while it builds, reads are not. A 5 s `lock_timeout` applies, then full rollback. Writers can queue behind it for up to those 5 s, which is harmless while battles are off. The version sorts last in this checkout. |
| Rolling deploy | An old image does not enforce the limit, but its openings are stored and counted by the new one. |
| Secrets (R3) | None found in the changed files I read. |
| Spec and decision | GAM-09 (`docs/spec-v1.md:3943-3950`) and D244 match the code. |

## What I could not verify
- **The diff.** I had no shell, so I reviewed the current files. I cannot confirm that no other file changed or that no applied migration was edited.
- **Tests, build, `EXPLAIN` and migration runs.** Results come from `impl-log.md`.
- **Production.** I cannot see the size of `pet_battles`, the planner's choice on real data, or whether an org already has battles on.
- **Load.** Notes 2 and 3 come from reading the code and pool settings, not from measurement.
- **Open PRs.** I cannot see whether one adds a later migration version. The impl log says this was not checked, so check it before the PR.
- **Screenshots.** I did not open them.

## Follow-ups (out of scope)
- Notes 2 and 3 are the most useful before battles are widely used.
- Notes 4 and 5 are small.
- Note 1 needs Ming's opinion only if it happens.
