# SIM-309 implementation log

## Attempt 1 — 2026-12-30

Slice 1 only (database, server, API, spec). Slices 2 (UI) and 3 (Admin ends a mute) are not started.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261230100000_chat_mute.sql` (new), `db/migrations/README.md` | the three tables of the plan, and their entry |
| `scripts/schema-check.mjs` | section 54: the new constraints on the real schema |
| `src/lib/chat/mute.ts` (new), `src/lib/chat/types.ts` | limits, `secondsLeft`, `ChatMuteState`, `mute` in the list answer |
| `src/lib/validate/chat.ts` | `parseMuteVoteStart` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | four codes and their texts |
| `src/server/chat/mute-state.ts`, `mute-vote.ts` (new) | `isMuted`, `readMuteState`, the start and agree transactions |
| `src/server/chat/chat.ts`, `images.ts` | authoritative mute check, refusal codes, mute state in the list |
| `src/server/realtime/notify.ts` | `notifyRooms` |
| `src/app/api/rooms/[id]/chat/route.ts`, `images/route.ts` | `isMuted` before the security check |
| `src/app/api/rooms/[id]/chat/mute-votes/route.ts`, `[voteId]/agree/route.ts` (new) | the two POST endpoints |
| `src/server/rooms/rooms.ts` | lock-order comment |
| `docs/spec-v1.md` | *Vote to mute*, the PRE-08 / SYS-03 / §4 amendments, change log (D275) |

### Tests added / changed
- `src/server/chat/mute-vote.db.test.ts` (new): the plan's cases, 20 tests.
- `src/app/api/rooms/[id]/chat/mute-votes/routes.test.ts` (new): guard, 400/404/503, 200, refusal mapping.
- `chat/route.test.ts`, `images/route.test.ts`: mock `mute-state`; muted case (no token used, no post).
- `src/lib/chat/mute.test.ts` (new), `src/lib/validate/chat.test.ts`.

### Parallel cases, checked by removing what protects them
| Removed | Failing tests |
|---|---|
| member lock in the vote transaction | parallel starts, parallel agreements, each person counts once, post racing the third agreement |
| member lock in `postMessage` | post racing the third agreement |
| `order by id` lock replaced by caller first, then target | opposite votes (deadlock detected) |
| in-transaction check in `postMessage` | post race, boundaries, posts while muted |
| in-transaction check in `postImageMessage` | posts while muted |

- Removing only the unique open-vote index leaves the tests green: the member lock already serialises. The index is a
  backstop, covered by schema check 54, as are the two primary keys.
- Removing only `order by id` also stays green (both transactions then scan in the same order).

### Checks (actual output summary)
Postgres 17 (`compose.dev.yml`).
- format:check: exit 0, all matched files use the correct format.
- typecheck + check:layers: exit 0; check-layers 3076 files, no violations.
- test: exit 0; 1211 files passed, 1 skipped; 13533 tests passed, 7 skipped.
- build: exit 0.
- test:db (full): exit 0; 120 files, 2140 tests passed.
- migrate: `20261230100000_chat_mute` applied. schema:check: exit 0, section 54 all pass.

### Deviations from the plan
- Agree also answers 409 `mute_vote_closed` when the target is already muted, so a late request cannot mute twice.
- A mute cancels only the other rooms' votes that are still running; a lapsed, unmarked one is left to be marked
  `lapsed` later.
- The post race test stalls the agreement on the `chat_mute` table (it then holds the target's row) instead of locking
  the target's row from the test, which fixes the order of the two requests.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- A start refused by the pause rolls back, so the lapsed row stays unmarked until a later start succeeds. No effect on
  behaviour.
- The list still shows a vote of a room disabled during its 60 seconds; Agree answers 422 `room_disabled`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +1520 / -4 lines, tests included (tracked +343 / -4; new files 1177).

## Attempt 2 — 2026-12-30

REWORK of `review.md` issue 1 and its nit, and `security-review.md` #2 to #4. #1 (who the 10-minute pause applies to) is
unchanged: Ming has not answered.

### Files touched
| File | Required because |
|---|---|
| `src/server/chat/mute-vote.ts` | review 1: `inVoteTx` retries both vote transactions through `withBattleTx`; `inTx` unchanged. #2: inactive caller refused 422 `not_allowed` |
| `src/server/rooms/rooms.ts` | review 1: the retry in the lock-order note |
| `src/server/chat/mute-limit.ts` (new), both `mute-votes` routes | #3: 30 requests a minute per org and member, shared by the two routes, own `createCheckLimiter` instance |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | #3: new code `too_many_mute_requests`; no existing code's text fits |
| `src/server/chat/mute-state.ts` | #4: the list leaves out votes of a disabled room |
| `mute-vote.db.test.ts`, `mute-votes/routes.test.ts` | tests |
| `docs/spec-v1.md` | #3: the limit is on requests, not votes; ending a mute early is worded as coming with SIM-309.2 (also in SYS-03) |

### Tests added / changed
- DB: the member sync's lock order aborts one attempt and the retry mutes once (1 mute, 1 `chat.mute` audit row, 3
  agreements); inactive caller; disabled room not listed; the `target_muted` branch.
- Route: 30 then 429 with `Retry-After`, shared by both routes, service not called, post-check budget untouched.
- The `target_muted` branch is reachable: a vote in another room that has ended by the time of the mute is not cancelled,
  and an agreement whose clock was read before that end still finds it open.
- Each of the four new DB tests fails with its fix removed (retry: `deadlock detected`). With the retry in place, "opposite
  votes" still fails when the caller is locked before the target (15 s timeout).

### Checks (actual output summary)
- format:check: exit 0.
- typecheck: exit 0 (first run failed on a type error in the new deadlock test; fixed, then everything re-run).
  check:layers: 3077 files, no violations.
- test: 1211 files passed, 1 skipped; 13534 passed, 7 skipped.
- build: exit 0.
- schema:check: exit 0. test:db (full): 120 files, 2144 passed.

### Out-of-plan files
`src/server/chat/mute-limit.ts` — the request limit of security finding #3, shared by two routes.

### Correction to Attempt 1
`mute-vote.db.test.ts` had 19 tests, not 20.

### Follow-ups (noticed, not done)
- `src/server/identity/sync.ts` locks members without `order by` (review).
- The two post transactions do not check that the caller is active (security review, older than this ticket).

### Scope self-check
- Could the diff be smaller? No.

## Attempt 3 (2026-12-30) — Ming's answer "B"
- `src/server/chat/mute-vote.ts`: the 10-minute pause refuses only a starter who agreed to the failed vote.
- `src/server/chat/mute-vote.db.test.ts`: `pause` cases for both sides of the rule. `docs/spec-v1.md`: PRE-08 and the D275 row.
