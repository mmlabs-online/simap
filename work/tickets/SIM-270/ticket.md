# SIM-270: Limit how often a member opens a pet battle challenge, and index recent results by room (GAM-09)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-264 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/589 |

## Goal
A member cannot keep an arena busy or load the map of everyone in the room by opening and cancelling challenges in a
loop, and reading a room's battle stays fast as match history grows.

## Scope reference
`docs/spec-v1.md` §6 GAM-09 *Open a challenge*, *Refusals*; GAM-11 *Spectators*, *Performance*. D236. The limit is not in
the spec yet: this ticket adds it to GAM-09 with a decision row. Source: security review of SIM-264, findings 1 and 2.

## Scope
- A per-member limit on opening challenges: one every 3 seconds and 10 in 10 minutes.
- An index for a room's recent finished matches.
- The spec text, the decision row, and the message for the new refusal.

## Out of scope
- Limits on accepting, moves or reads.
- Lock order in `src/server/identity/sync.ts` and the database guard on a running match's stake, pets and room.

## Acceptance criteria
- [ ] Opening faster than the limit is refused with 429, a `Retry-After` header and a clear message; nothing is written and no signal is sent.
- [ ] Re-sending the same request id returns the first result and does not count toward the limit (D168).
- [ ] The limit is per member and per org (R6); another member is not affected.
- [ ] Reading a room with no live match uses the new index with a long match history (checked with `EXPLAIN`).
- [ ] The migration is forward-only and works with the previous image (R2).
- [ ] The spec states the limit and `work/decisions.md` records it.

## Technical notes
- Release it before or together with SIM-267, which lets production turn battles on.
- Code: `openChallenge` in `src/server/pet-battle/challenge.ts` (after the replay lookup), `src/server/pet-battle/read.ts`.
  Patterns: the 429 answers in `src/server/chat/chat.ts` and `src/server/chat/images.ts`.
- Suggested index from the review: `(org_id, room_id, ended_at) where status = 'finished'`.
- The planner chooses between an in-process limit (lost on restart, no extra index) and a count in the database.
- Migration versions must be unique and sort last: check `origin/main` and open PRs before the PR (SIM-269 may add one).
- The new code needs a message in the battle sheet copy if SIM-265 is merged first.

## Test plan
- Unit: limit boundaries, `Retry-After`, a re-sent request.
- DB: refused opening writes nothing, two members, two orgs, `pnpm schema:check`.

## Notes / answers from Ming
- 2026-12-23 — Ming: "Tạo ticket này", after the proposal of one challenge every 3 seconds, 10 in 10 minutes, and the index.

- 2026-12-23 — Ming: "Duyệt plan SIM-270".
- Plan approved (2026-12-23), both questions with their defaults: played challenges count; the lost-answer bug is BUG-047.

## Handoff

### 2026-12-23 — claude — BLOCKED (plan approval)
- Agent calls: 3, tokens as reported: database-optimizer 92k, api-platform-engineer 99k, planner 235k
- Done: consults and plan (READY): limit counted in the database, one migration with two indexes.
- In progress / next: Ming approves the plan and answers its two questions (both have defaults); then implement.
- Gotchas: the PR is High, so Ming merges it. D244 and the migration version must be checked against `origin/main` before the PR.

### 2026-12-23 — claude — DONE
- Agent calls: 3 in BUILD, tokens as reported: implementer 142k, security 132k, reviewer (total not known when this was written)
- Done: opening limit, two indexes, message, spec; attempt 1 PASS, security review without a blocker.
- In progress / next: Ming merges the PR (High). It ships before or with the battle release (M-267).
- Gotchas: follow-ups from the security review (arena held by expiring challenges, unlimited refused requests, cancel locks the match before checking the caller) are in the PR and have no ticket yet.
