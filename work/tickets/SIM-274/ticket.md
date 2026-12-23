# SIM-274: Keep floods of pet battle requests from slowing the server (GAM-09, GAM-10)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | api, security, db |
| Gate | none |
| Depends on | SIM-270 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/594 |

## Goal
One member who sends many pet battle requests at once cannot slow the app for everyone else or delay a match they are not in.

## Scope reference
`docs/spec-v1.md` §6 GAM-09 *Opening limit*, *Cancel*; GAM-10 *Rounds*. D244. Findings 2 and 3 of
`work/tickets/SIM-270/security-review.md`.

## Scope
- Battle writes (open, accept, cancel, move, give up): one member cannot hold several of the shared database connections
  at the same time by sending requests in parallel.
- Cancel, move and give up refuse a caller who is not part of the match before they lock it.

## Out of scope
- The opening limit itself (SIM-270), and its numbers.
- A general rate limit for the whole API.
- `readMyBattle` reading a member's whole match history.

## Acceptance criteria
- [ ] While one member sends many battle writes in parallel, requests of another member are still answered in normal time.
- [ ] A normal fight is never refused by the new protection: a double press, a re-send after a lost answer, two tabs and
      both fighters choosing at once all work as today.
- [ ] A refused request writes nothing and sends no signal; the answer has a clear code, and the UI shows a message.
- [ ] Someone who is not in the match cannot make a fighter's move wait by sending cancel, move or give-up requests, and
      gets the same answer as today.
- [ ] The match is checked again after the lock, so a change in between cannot be missed.
- [ ] The spec states the protection.

## Technical notes
- Files: `src/server/pet-battle/{challenge,play,respond}.ts`, `src/app/api/pet-battles/**`.
- By reading, not measured: the pool has 5 connections shared by all orgs (`src/server/db/pool.ts`), and parallel requests of
  one member queue on their own member row while each holds one. `cancelChallenge` and `asFighter` lock the match before
  they check the caller. Reproduce both before fixing.
- Options for the plan: a small per-member limit in the process before any database work, or a short `lock_timeout` on these
  transactions. A limit in memory counts per app instance.
- The challenger of a match never changes and a set opponent never changes (trigger), so an unlocked first check is safe.
- The path may be High in `.github/risk-tiers.yml`; the plan checks the tier.

## Test plan
- DB tests: parallel requests of one member beside another member's; a non-fighter's cancel while the match is locked.
- Unit: the limit, if one is added.

## Notes / answers from Ming
- 2026-12-23 — Ming: "Tạo hai ticket", after the report of batch 2026-12-23-3 proposed it for before many people play.
- 2026-12-23 — Ming: "Duyệt hết, cho merge", before the plan was written. Plan approved with its defaults, merge approved for Medium (2026-12-23, batch 2026-12-23-4).

## Handoff
- 2026-12-23 — claude — DONE: attempt 1 PASS, security review pass. Tokens: planner 154k, implementer 107k, security review 115k; the reviewer's count was not known when this was written. Follow-ups are in the PR; they have no tickets yet.
