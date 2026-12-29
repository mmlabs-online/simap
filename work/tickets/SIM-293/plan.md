Status: READY

# Plan — SIM-293: Start a tug-of-war play and settle it: service and API (GAM-20)

## Decisions for Ming (approve or change; the default is what gets built)
1. **Member removed during a match.** If an Admin deactivates a member during a match, that member loses the fee and any win, because every request from them is refused; a member who only asked for removal is still paid. *Default: yes.*
2. **Starting again while a win is still being sent.** If the network drops and the member starts a new match before the old result has arrived, the old match closes with no reward and no refund, as GAM-20 says; the sheet (SIM-294) will not offer a new start while a result is still being sent. *Default: yes.*
3. **Open tab after the game rules change.** A tab that still has the old rules is asked to reload **before** the 50 cookies are taken. This adds one refusal to the GAM-20 list (`tug_rules_changed`). *Default: yes.*
4. **Maintenance during a match.** If maintenance is turned on during a match and lasts longer than the 2 minutes for sending the result, a Manager or User loses the fee and any win, and an Admin can grant the 50 cookies back. *Default: no exception for the game.*
5. **Win message on the map.** A win shows to the room for 5 seconds, also when the member had already beaten that opponent this week and gets nothing. *Default: yes.*

## Scope summary
`docs/spec-v1.md`:
- GAM-20 *Start* (4346): "takes the fee (`tug_play`, −50) and stores the play with a random start value in one transaction under the member's lock (PTS-01). If the start fails, nothing is charged."
- *Result* (4348): "sends only its list of presses and releases, never a result. The server replays it and decides. It refuses (422 `invalid_timeline`) input that is out of order, longer than the match, too large, or sent sooner than the match could have been played."
- *Reward* (4351): "The first win over an opponent in the week pays its reward (`tug_reward`), in the transaction that stores the result."
- *Leaving* (4354): "keeps sending the result for up to 2 minutes after the match. After that the play counts as unfinished: no reward, no refund."
- *One at a time* (4358): the machine "is free again when the result arrives, or when the match time is over"; the member "after its match time … may start a new one, which closes the old play as unfinished."
- *Re-sends* (4361): "never charges or pays twice and returns the first answer." *Refusals* (4363). *No scheduler* (4366). *DB tests* (4367).
- GAM-18 *During an event* and *Stopping* (4317-4320): "A running play finishes and pays, also while points are off."
- GAM-19 *Ladder* (4334): the week is "taken from the start of the play".
- GAM-21 *On the map* (4378): "Each start and end sends a data-free `tug` room signal (D93)"; "a loss is not announced".
- GAM-22 *Ledger*, *Event hold* (4389, 4393): "A hold may start during a play."
- D257 (one paid win per opponent and week; one player per machine). D258 (server lock per machine; SIM-293 live one release before SIM-296; not playable until then). D168, R6, R7.

## Acceptance criteria → verification
DB test names refer to `src/server/tug/plays.db.test.ts` unless another file is named.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A start takes 50 cookies and stores the play in one transaction; a refused start charges nothing; the balance never goes below 0 | › start, › every refusal writes nothing, › a failed ledger insert leaves no play, › start against a gift, › start against an event hold |
| 2 | All refusals of a start come before any write (R7) | › every refusal writes nothing (row counts before and after); › refusal order; code reading: the first write is step 11 below |
| 3 | The server replays and decides; out of order, too long, too large or too early is 422 `invalid_timeline` | › result decides; › refused input; `routes.test.ts` › oversize body is 422; `src/lib/tug/play.test.ts` |
| 4 | Only the first win over an opponent in the week of the start pays, also with two results in parallel | › one reward per paid win, › same result twice in parallel, › Sunday midnight |
| 5 | One player per machine and one match per member, also with parallel starts; both free again as GAM-20 says | › two members on one machine, › one member on two machines, › busy is read after the lock, › free again |
| 6 | A result is accepted up to 2 minutes after the match, also after a restart, after walking away and with the game or points off; later `play_closed`, no refund | › late result (all state is in the database, so a seeded play is the same as one from before a restart) |
| 7 | Re-sends change nothing and return the first answer; another org's machine or play is 404 | › re-sends, › org scope |
| 8 | Nothing can be played while `TUG_AVAILABLE` is false | › not available; `routes.test.ts` › no route passes `available` |

## Ming verification after merge
None visible: there is no UI, and the game cannot be switched on until SIM-296. After the release, `GET /api/tug/settings` still answers `enabled: false`.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/play.ts` + `play.test.ts` | Create: `TUG_MATCH_MS` (= countdown + 300 ticks = 18,000), `TUG_RESULT_MS` (120,000), `TUG_WIN_SHOW_MS` (5,000), `playTimes(start)`, `sentTooEarly(start, endTick, now)`, `opponentByNo(no)`, and the response types | Pure rules and types shared with SIM-294/295 | No |
| `src/lib/validate/tug.ts` + `tug.test.ts` | Create: `validateStartPlay`, `validatePlayResult` (exact keys, as `validate/xidach.ts`) | Input boundary | No |
| `src/lib/api/error.ts` (after 219) | Add `tug_off`, `no_machine`, `machine_busy`, `opponent_locked`, `play_closed`, `invalid_timeline`, `tug_rules_changed`, `too_many_tug_requests` | New codes | No |
| `src/ui/copy/api.ts` (223, 229, after 237) | Text for the 8 codes (the `satisfies` type requires it); make `event_running` and `already_playing` neutral, as they now serve two games | D36 | No |
| `src/lib/realtime/signal.ts` (12) + `signal.test.ts`, `src/lib/validate/room-signal.test.ts` | Add kind `tug` | GAM-21 signal | No |
| `src/server/tug/store.ts` | Create: play row reads, `readTugGate`, `listRoomMachines`, this week's paid wins, answer builders | Start, result and reads share them | No |
| `src/server/tug/plays.ts` | Create: `startPlay`, `sendResult` | AC 1-8 | No |
| `src/server/tug/read.ts` | Create: `readRoomTug`, `readMyTug` | Ticket scope "Read machines and the own ladder" | No |
| `src/server/tug/in-flight.ts` | Create: `asTugWrite`, copy of `xidach/in-flight.ts` with its own key | Parallel requests must not use up the 5 connections | No |
| `src/app/api/tug/route.ts`, `me/route.ts`, `plays/route.ts`, `plays/[id]/result/route.ts` | Create | API | No |
| `src/app/api/tug/routes.test.ts` | Create, after `xidach/routes.test.ts` | API tests | No |
| `src/server/tug/plays.test.ts`, `plays.db.test.ts`, `read.db.test.ts`, `src/test/db/tug.ts` | Create | Tests and fixtures | No |
| `docs/spec-v1.md` (4363) | Add `tug_rules_changed` to the 409 list, only if Ming accepts decision 3 | The spec is the source of truth | No |

**No file matches a High path** in `.github/risk-tiers.yml` (no SQL, `auth*`, `config.*`, `src/server/http/**`). The gate is `plan-approval` because this ticket creates cookies. `src/server/` triggers the security review.

**Not touched:** `db/**`, `src/lib/tug/{rules,match,schedule,ladder,settings}.ts`, `src/server/tug/settings.ts`, `src/server/lottery/near.ts`, `src/server/pet-battle/**`, `src/ui/checkin/useRoomEvents.ts` (an unhandled kind is ignored there, as `xidach` is; SIM-295 adds the handler).

## Data model / migration
None. Uses `tug_plays` and the ledger sources of `20261229110000_tug.sql`. Every query below is served by an existing index (database consult).

## API contract
All routes use `withAuth` with tier `user` and answer `no-store`. All can answer 503 `unavailable` without a database.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/tug?roomId=` | — | `{ serverNow, enabled, pointsOn, eventRunning, machines: [{ x, y, player: { memberId, name, opponent, until } \| null }], wins: [{ x, y, memberId, name, opponent, at }] }` | 400; 404 room not visible | user |
| GET | `/api/tug/me` | — | `{ serverNow, enabled, pointsOn, eventRunning, canPlay, balance, fee, busyUntil, opponents: [{ id, reward, state }] }` | — | user |
| POST | `/api/tug/plays` | `{ requestId, roomId, x, y, opponent, rulesVersion }` | 201 new, 200 re-send: `{ serverNow, play: { id, opponent, status, rulesVersion, seed, startedAt, matchEndsAt, resultUntil, fee, reward } }` | 400; 404 `not_found`; 409 `points_off`, `tug_off`, `event_running`, `tug_rules_changed`, `no_machine`, `not_checked_in`, `already_playing`, `machine_busy`; 422 `not_allowed`, `not_checked_in_here`, `too_far`, `opponent_locked`, `not_enough_points`; 429 | user |
| POST | `/api/tug/plays/[id]/result` | `{ hold: boolean, input: number[] }` | 200: `{ play: { id, opponent, status: "won" \| "lost", reward, rewardPaid } }` | 400; 404; 409 `play_closed`; 422 `invalid_timeline`, `not_allowed`; 429; 503 | user |

- `enabled` = `TUG_AVAILABLE` and the stored switch. `state` is `locked`, `open` or `beaten` from `tugLadder`. `balance` is null with points off. `canPlay` is false for a D86 account or an inactive member.
- `seed` leaves the server only in the answer to the start's own `requestId`. `/me` returns only `busyUntil`, so a reloaded page cannot resume a match (GAM-20 *Leaving*).
- The room read never returns a play id, seed, input, `hold`, `rewardPaid` or a loss (GAM-21, GAM-22).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `play.test.ts` | 18 s and 120 s times; too early at `3000 + endTick*50 − 1` ms, accepted at exactly that; the five opponents by number, unknown gives null |
| `validate/tug.test.ts` | Exact keys, extra key, uuids, unknown opponent, negative or fractional tile; `hold` not a boolean and `input` not an array fail; wrong array contents pass on to the replay |
| `signal.test.ts`, `room-signal.test.ts` | `tug` holds exactly org, room and kind |
| `routes.test.ts` | `withAuth` on every export; 401 before work; scope and caller from the token; **no route passes `deps` or `available`**; 201/200; each refusal keeps its status; body over 8,192 bytes is 422 on the result route and 400 on the start; bad id 404; 429 with `Retry-After` for the sixth write, reads not limited; 503 |
| `plays.test.ts` (fake pool) | 23505 on each of the three `tug_plays` unique keys reruns the whole transaction once; a second one is thrown; other errors are not rerun |
| `plays.db.test.ts` › start | Play, times, UTC+7 week, amounts, one −50 row with `ref` = play id; exactly one signal with the commit, none for a refusal; a balance of exactly 50 works, 49 does not |
| › every refusal writes nothing; › refusal order | One case per refusal, then neighbouring pairs, as `xidach/rounds.db.test.ts:242-437`; D86, left and removal-requested members; disabled room 404 for a User, `no_machine` for an Admin |
| › a failed ledger insert leaves no play | Client wrapper that throws on the ledger insert: no play, no charge |
| › not available | Switch stored on, points on, **default `available`**: start is `tug_off`, no play and no ledger row (SIM-296 passes `false` explicitly) |
| › two members on one machine | Holder has the machine key; wait for 2 waiters; release: one 201, one `machine_busy`, one fee |
| › busy is read after the lock | Holder has the key and inserts B's running play; A waits; holder commits: A gets `machine_busy`, no charge |
| › one member on two machines | 50 cookies; holder has the member row; 2 waiters; release: one 201, one `already_playing`, balance 0 |
| › start against a gift; › start against an event hold | Holder has the member row, both queue, in both orders: only one spend succeeds; after a hold the start is `not_enough_points`; never below 0 |
| › free again | After a result at once; after the match time without a result; the member's next start closes the old play as `unfinished`, with no refund |
| › result decides | Bot input that wins and one that loses, tap and hold; a wrong `hold` is replayed as sent |
| › refused input | Out of order, tick 300, 1,001 entries, non-number, one sent too early: 422, no write, play still running, and the right input is then accepted |
| › unknown rules version | Seeded play with version 99: `unavailable`, no write, still running |
| › one reward per paid win | First win pays; second win the same week is stored unpaid; other opponents pay their own amount |
| › same result twice in parallel | Holder has the member row; 2 waiters; release: identical answers, one reward row |
| › result and new start in parallel | Both orders: result first pays and the start works; start first closes the play and the result is `play_closed`, no reward |
| › Sunday midnight | Play started Sunday 23:59:59 UTC+7 with `result_until` still ahead: pays for the old week even if this week's win is already paid, and does not open the next opponent this week |
| › late result | Accepted before `result_until` with points off, switch off, event on, checked out, machine removed; after `result_until` `play_closed`, still no refund |
| › re-sends | Start: same id in sequence and in parallel, after the result, after `unfinished`, with the game off, and with a different opponent, tile or `rulesVersion`: first play, one fee. Result: same and different body, also after `result_until`: first answer |
| › org scope | Other org's room and play 404 and unchanged; another member's play in the same org 404 |
| `read.db.test.ts` | Several machines, busy and free; a win shown for 5 s, also unpaid; no loss; no private field (exact keys); hidden room 404; ladder by week; D86; points off; `enabled` false by default |
| **Money check** `moneyOk(w)` in `src/test/db/tug.ts`, called at the end of every money test | Each play has exactly one `tug_play` row (its member, −fee). Each `reward_paid` play has exactly one `tug_reward` row (its member, its reward). No tug ledger row lacks such a play |

**Deterministic races:** a separate client holds the lock, the test polls `pg_stat_activity` until the expected **number** of waiters is reached, then releases it (as `waiting` and `withHolder` in `xidach/rounds.db.test.ts:76-99`). DB test files run one at a time (`vitest.db.config.ts:20`), so the count is exact. No sleeps and no "repeat 8 times" races.

**Fixtures** (`src/test/db/tug.ts`, on the pet battle ones like `test/db/xidach.ts`): `machine.tug` at (5, 5), players at (5, 7). `seedPlay` inserts the play **and** its fee row with a past `started_at`, because the guard forbids moving times later; the week comes from `started_at` in SQL. "This week" plays start at the later of Monday 00:00 and 30 s ago, so a run just after midnight does not fail. Winning input comes from `playTugBot(TUG_BOTS.react6, …)`.

## Approach
**Start** (`startPlay(pool, scope, caller, input, deps, available = TUG_AVAILABLE)`, inside `withBattleTx`). A D86 account gets `not_allowed` before the transaction.
1. Own member row `for no key update` by the token's sub; missing or `notActive`: `not_allowed`.
2. Play with this `requestId`: return it (200), whatever the rest of the body says.
3. `findVisibleRoom`, else 404.
4. `readTugGate`: `points_off`, then `tug_off` (`!available` or switch off), then `event_running`.
5. `rulesVersion !== TUG_RULES_VERSION`: `tug_rules_changed`.
6. The machine at (x, y) from `listRoomMachines`; none, or room disabled: `no_machine`.
7. `checkKioskReach` for `not_checked_in`, `not_checked_in_here`, `too_far`.
8. `pg_advisory_xact_lock` with exactly the key text of the migration header; room id as `$n::uuid::text`.
9. `now = dbNow(...)`, read **after both locks** and used for everything below, so the week, the ladder and the stored times agree.
10. In later statements: own running play with `match_ends_at > now`: `already_playing`; `tugLadder` over this week's `reward_paid` rows: `opponent_locked`; `spend < TUG_FEE`: `not_enough_points`; another running play on this tile with `match_ends_at > now`: `machine_busy`.
11. First write: close the own overdue play (`unfinished`, `ended_at = now`). Insert the play (`seed = randomInt(2 ** 32)`), then the fee (actor = sub; throw if not inserted), then `notifyRoom(…, "tug")`.

**Result** (`sendResult`, same wrapper). A D86 account gets `not_allowed`. No check of the switch, `TUG_AVAILABLE`, points, event, check-in or distance.
1. Own member row, same lock; no row: 404. Then the play by org, id and own member id, else 404.
2. `won` or `lost`: return the stored answer; the new body is ignored. `unfinished`: `play_closed`.
3. `now = dbNow(...)`; `now > result_until`: `play_closed`, no write.
4. `tugReplay` with the stored version, opponent and `Number(seed)`: `unknown_rules` is 503, `invalid_timeline` is 422. `sentTooEarly`: 422. None of these writes anything.
5. The single `update … where status = 'running' returning reward, reward_paid, room_id` of the database consult, `ended_at = now`; `reward_paid` only if no paid row exists for this member, the **play's** week and opponent. No row returned: throw.
6. Only if the returned row has `reward_paid`: insert `tug_reward` from that row (`ref` = play id, actor `system`; throw if not inserted). Then `notifyRoom`.

**Lock order:** own member row, then machine key, then own play row. The holder of a machine key already has its member row and waits for no other member, so there is no cycle with gifts, the event hold, xì dách or the member sync. Write this as the header comment of `plays.ts`.

**Backstops:** 23505 on `tug_plays_request_key`, `…_member_live_key` or `…_week_paid_key` reruns the transaction once, as `placeBet` does. The member lock should make all three unreachable.

**Order of work:** lib and validators, codes and signal, store, start, result, reads, routes; then the Checks and `pnpm test:db`.

**Rules:** R1 (routes only call `src/server/tug`), R3 (never log input or a pg error's detail; `with-auth.ts:129` logs the code only), R6 (`orgQuery` everywhere, member id from the token), R7 (domain refusals are 404/409/422/429/503 only).

## Where the consults differ, checked against the spec
| Point | Choice | Why |
|---|---|---|
| Order of refusals | Points, game, event (API); ladder and balance before busy (database); all after both locks | The spec lists codes but no order. Points first is the order of `roundGate` (`xidach/store.ts:74`). A locked opponent or too few cookies stays true when the machine is free, so say it first. One clock after the locks avoids a ladder of last week with a play of this week |
| Unknown rules version | 503, no write, play stays running (API) | Only possible after a rollback. 422 would blame the player and stop the browser's re-sends. With 503 it keeps trying for its 2 minutes |
| Start re-sent with a different body | Return the first play (API) | GAM-20: a re-send "returns the first answer". Refusing would hide a match that was already paid. The database consult's `not_allowed` is rejected |
| Grace on `match_ends_at` | None: exactly 18 s, result until 138 s (database) | GAM-20 frees the machine "when the match time is over". Nobody loses cookies if a slow browser ends a moment later, because the result still has 2 minutes |
| Event-hold lock | Not taken (both lean this way) | GAM-22: "A hold may start during a play". Xì dách takes it only because a hold must not start during a round (OQ-376). The member lock already puts each fee before or after the hold |

## Previous image and ledger labels
- **This release:** the older image has no such routes and answers 404. No play can exist, because the new image refuses every start. No `tug` signal is sent, and an unknown kind is dropped (`room-signal.ts:29`, `hub.ts:165`).
- **SIM-296 release:** during the rollout the previous image is this one. It refuses starts with `tug_off`, without a charge, but **accepts results**, because the result never checks `TUG_AVAILABLE`. This is why SIM-293 must be live one release earlier (D258).
- **Labels:** `tug_play` and `tug_reward` are already in the source list, the boards and the history text (`sources.ts:27`, `copy/points.ts:204`), so an older page shows "Tug-of-war play". The opponent's name comes in SIM-296.

## Specialist input used
- **Database consult adopted:** no migration, clock after the locks, lock order, the single update, rerun on 23505, counting waiters, seeded plays. **Rejected:** `not_allowed` for a different body (above); a signal for the closed play's room (that play had already ended on the map); stripping pg error detail (nothing logs or returns it).
- **API consult adopted:** routes, `no-store`, oversize body as 422, own 429 gate, 503, the rules version in the start. **Rejected:** 2 s of grace; `endTick` in the result answer (the browser has it, and a re-send can then answer from stored columns); the running play with its seed in `/me`.

## Assumptions
- An invalid or early result is not final: nothing is written and the browser may send again until the deadline.
- "Longer than the match" means a tick of 300 or more, or over 1,000 entries. Entries after an early win are ignored, as `tugReplay` does.
- A match the player leaves is stored as `unfinished` (or stays `running` until the next start), not `lost`. For the player it is the same: no reward, no refund.
- A disabled room is 404 for a User, who cannot see it, and `no_machine` for a Manager or Admin (as xì dách).
- Turning the game or points off at the same moment as a start may let that one play through; it then finishes and pays, as GAM-18 says for a running play.
- "Never below 0" covers starts against other spends and holds. An Admin reversal takes no member lock and can already lower a balance below 0 today.
- A script can compute a winning input from the seed (accepted, D257); the weekly limit is the protection.
- **For SIM-294:** re-send the same body on a network error, 429 and 5xx; stop on 404, 409 and 422. After a delayed start answer, play only if a full match still fits before `resultUntil`. Write own refusal texts, as `pet-battle.ts` does (`too_far` still speaks of the kiosk).
- **For SIM-295:** nothing is sent when a match time simply runs out; use `until` and `at`.
- **For SIM-296:** pass `false` explicitly in › not available.
- **Hotspots:** `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `signal.ts` are also likely to be edited by SIM-284 to SIM-288. All are in BACKLOG; no other ticket is running.

## Blocking questions
None. The five decisions at the top have defaults and are settled by the plan approval.

## Split proposal
Not split, although it is above the 400-line guide (about 600 production and 800 test lines, estimated). Start and result must be reviewed together, because the money rules span both, and SIM-283 had a similar shape. If Ming wants it smaller, the room read (`GET /api/tug`, used only by SIM-295) can become its own ticket; SIM-294 needs everything else.
