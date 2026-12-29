# SIM-293: Start a tug-of-war play and settle it: service and API (GAM-20)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-289, SIM-290, SIM-292 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/614 |

## Goal
A play charges once, the server alone decides the result, and a first win of the week pays once.

## Scope reference
`docs/spec-v1.md`: GAM-20; GAM-18 *During an event* and *Stopping*; GAM-22 *Ledger* and *Event hold*. OQ-377 to OQ-379, OQ-381, OQ-382, OQ-384; D168, R6, R7. D256, D257.

## Scope
- Read machines and the own ladder, start a play, send its input; the data-free `tug` room signal.

## Out of scope
- Any UI; detecting auto-clickers.

## Acceptance criteria
- [x] Starting takes 50 cookies and stores the play in one transaction; a refused start charges nothing and the balance never goes below 0.
- [x] All GAM-20 refusals of a start come before any write (R7).
- [x] The server replays the input and decides; input that is out of order, too long, too large or sent too early is 422 `invalid_timeline`.
- [x] Only the first win over an opponent in the week of the start pays, also when two results arrive in parallel; later wins pay nothing.
- [x] A machine takes one player and a member one match at a time, also under parallel starts; both are free again as GAM-20 says.
- [x] A result is accepted up to 2 minutes after the match, also after a restart, after the member walked away and while the game or points are off; later it is `play_closed`, with no refund.
- [x] Re-sent starts and results change nothing and return the first answer; another org's machine or play is 404.

## Technical notes
- SIM-290 and SIM-293 must both be live in production one release before SIM-296 (D258).
- One player per machine is a lock here, not a database rule (D258). Start, in this order: (1) own member row `for no key update`; (2) `pg_advisory_xact_lock(hashtextextended('simap.tug_machine:' || org || ':' || room || ':' || x || ':' || y, 0))`; (3) in a separate, later statement: busy when a play on this org, room and tile is `running` with `match_ends_at > now()`; (4) close the own overdue play, insert the play, write the fee. Never write another member's play. Test parallel starts on one machine.
- Plan approval although no High path is expected: this creates cookies.
- Reuse `src/server/lottery/near.ts`, `src/server/pet-battle/{tx,in-flight,store}.ts` and the lock order of SIM-264. The arena lookup takes one per room; machines need a lookup by room and tile.
- The weekly limit is the real protection against scripts (D257); the input checks stop only crude cheating.
- From SIM-289: the result request carries `hold: boolean`, because the server needs the mode to replay. `tugReplay` throws on a bad opponent or seed, so check them first.
- From the SIM-290 security review: end the play with `where status = 'running'` and write the reward only from the row that update returned with `reward_paid = true`, in the same transaction; use the database `now()` for `ended_at`; test that every paid play has exactly one matching reward row and no reward row lacks a play.
- From SIM-292: `TUG_AVAILABLE` guards only the switch from off to on. The start transaction must itself require `TUG_AVAILABLE`, the switch, points on and the event ranking off; an Admin may turn points off at the same moment. Read the switch with the function in `src/server/tug/settings.ts`.

## Test plan
- Unit: input validator, refusal order. DB: every case listed in GAM-20 *DB tests*, late result, event hold during a play, org scope.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

Plan approved, Ming 2026-12-29: "Duyệt plan SIM-293" (all five defaults, D261).

## Handoff

### 2026-12-29 — claude — BLOCKED (plan approval)
- Agent calls: 3, tokens as reported: api-platform-engineer 108k, database-optimizer 126k, planner 231k
- Done: two consults and a READY plan; no code, no migration needed.
- In progress / next: Ming answers the five decisions or approves the defaults, then implement.
- Gotchas: decision 3 also changes one line of `docs/spec-v1.md`; estimated 600 production and 800 test lines.

### 2026-12-29 — claude — DONE
- Agent calls: 4 more after the plan, tokens as reported (last total of a resumed agent): implementer×2 217k, reviewer 148k, security 143k
- Done: start, result and reads; review and security review PASS on attempt 1. Attempt 1b is not a rework: two refusal texts and a wait in the DB tests, checked by the orchestrator.
- In progress / next: Ming merges, then SIM-294.
- Gotchas: SIM-294 must not offer a new start while a result is being sent (D261) and must send its rules version with a start; SIM-296 needs this live one release earlier (D258).
