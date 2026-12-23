Status: READY

# Plan — SIM-274: Keep floods of pet battle requests from slowing the server

## Scope summary
- Ticket *Goal*: "One member who sends many pet battle requests at once cannot slow the app for everyone else or delay a
  match they are not in."
- Ticket *Scope*: "Battle writes (open, accept, cancel, move, give up): one member cannot hold several of the shared
  database connections at the same time by sending requests in parallel." / "Cancel, move and give up refuse a caller
  who is not part of the match before they lock it."
- `docs/spec-v1.md` §6 GAM-09 (lines 3925-3962), GAM-10 (3964-3993); D244. Source: findings 2 and 3 of
  `work/tickets/SIM-270/security-review.md`.

Two changes:
1. An in-process gate per `(org, sub)` on the five battle writes: **1 running, 4 waiting, 5000 ms maximum wait**.
   Beyond that, 429 `too_many_battle_requests` with `Retry-After: 1`. No `lock_timeout`.
2. Cancel, move and give up (and accept of a match that is no longer open, Q2) check on an unlocked read before they
   lock, then check again under the lock as today.

### Facts checked (by reading; nothing was run)
- Pool: `max: 5`, `connectionTimeoutMillis: 3000`, `statement_timeout: 5000`, one per process (`src/server/db/pool.ts:13-18,36`).
- Open locks the caller's own member row (`challenge.ts:202-207`); accept locks both member rows, then the match
  (`:322-342`). Cancel, move and give up do **not** queue on the own member row; they queue on the match row, and lock
  it before the caller check (`challenge.ts:268-270`, `play.ts:43-47`).
- Trigger (`db/migrations/20261223120000_pet_battles.sql:128-131`): ended rows never change, the challenger never
  changes, a **set** opponent never changes. An unset opponent can become set.
- Database work before the handler: `withAuth` runs the member gate, one plain `pool.query` with no row lock
  (`with-auth.ts:95`, `members/gate.ts:18-24`); super-admin writes also write the audit row (`:113-119`). These take a
  pool connection briefly **before** the new gate and are not capped by it.
- `settleBattlesQuietly` runs in every write route before the service, and uses the pool. The gate wraps it too.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | While one member sends many battle writes in parallel, requests of another member are still answered. | `flood.db.test.ts › one member's flood holds one connection; another member is answered` |
| 2 | A normal fight is never refused (double press, re-send, two tabs, both choosing at once). | `flood.db.test.ts › double press and re-send wait, none is refused`; `in-flight.test.ts`; existing `play.db.test.ts › both final moves at once pay once` stays green |
| 3 | A refused request writes nothing and sends no signal; clear code; the UI shows a message. | `routes.test.ts › over the in-flight cap is 429 before any work`; the match count assert in the flood test; `play-flow.test.ts` busy tests; copy in `src/ui/copy/api.ts` |
| 4 | A non-fighter cannot make a move wait with cancel, move or give up, and gets today's answer. | `play.db.test.ts › a spectator's move and give up do not wait for the match lock`; `challenge.db.test.ts › a stranger's cancel does not wait for the match lock` |
| 5 | The match is checked again after the lock. | `challenge.db.test.ts › the challenger's cancel waits and sees the change made while it waited` |
| 6 | The spec states the protection. | diff of `docs/spec-v1.md` |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/pet-battle/in-flight.ts` (new) | gate: `createBattleGate`, `asBattleWrite` | protection 1 | No |
| `src/server/pet-battle/in-flight.test.ts` (new) | unit tests | R5 | No |
| `src/app/api/pet-battles/route.ts` | wrap POST (`:37-38`); GET unchanged | open | No |
| `src/app/api/pet-battles/[id]/accept/route.ts` | wrap `:24-25` | accept | No |
| `src/app/api/pet-battles/[id]/cancel/route.ts` | wrap `:18-19` | cancel | No |
| `src/app/api/pet-battles/[id]/moves/route.ts` | wrap `:24-25` | move | No |
| `src/app/api/pet-battles/[id]/give-up/route.ts` | wrap `:18-19` | give up | No |
| `src/server/pet-battle/challenge.ts` | unlocked check in `cancelChallenge` (`:266-270`); one line in `accept` (after `:341`) | protection 2 | No |
| `src/server/pet-battle/play.ts` | unlocked check in `asFighter` (`:42-48`) | protection 2 | No |
| `src/lib/api/error.ts` | add `too_many_battle_requests` after `round_closed` (`:201`) | own code (`rate_limited` copy names Identity, `ui/copy/api.ts:97`) | No |
| `src/ui/copy/api.ts` | "Too many battle requests at once. Try again in a moment." | message | No |
| `src/ui/pet-battle/play-flow.ts` | treat that code as "send again" for move (`:95`) and give up (`:136`) | a refusal must not end the choice | No |
| `src/ui/pet-battle/play-flow.test.ts` | 2 tests | R5 | No |
| `src/app/api/pet-battles/routes.test.ts` | 429 test | criterion 3 | No |
| `src/app/api/pet-battles/flood.db.test.ts` (new) | route-level DB tests | criteria 1, 2 | No |
| `src/server/pet-battle/play.db.test.ts` | lock test | criterion 4 | No |
| `src/server/pet-battle/challenge.db.test.ts` | lock tests | criteria 4, 5 | No |
| `docs/spec-v1.md` | GAM-09 and GAM-10 text | criterion 6 | No |

No High path (`src/server/pet-battle/**` and `src/app/api/pet-battles/**` match no `high:` glob). The
`security-ai-generated-code-auditor` review trigger applies (`src/server/`).

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/pet-battles`, `/api/pet-battles/[id]/{accept,cancel,moves,give-up}` | unchanged | unchanged | adds 429 `too_many_battle_requests`, `Retry-After: 1` | unchanged (`user`) |

No new 409, no new 401/403. GET routes unchanged.

## Tests to write
"Fails today" says whether the test fails on the current code.

| Test (file › name) | Covers | Fails today |
|---|---|---|
| `flood.db.test.ts › one member's flood holds one connection; another member is answered` | criteria 1, 3 | Yes |
| `flood.db.test.ts › double press and re-send wait, none is refused` | criterion 2 | No, guard |
| `play.db.test.ts › a spectator's move and give up do not wait for the match lock` | criterion 4 | Yes |
| `challenge.db.test.ts › a stranger's cancel does not wait for the match lock` (spectator, and the opponent of a running match: `not_allowed`; unknown id: `not_found`) | criterion 4 | Yes |
| `challenge.db.test.ts › accepting a match that is no longer open does not wait for its lock` | Q2 | Yes |
| `challenge.db.test.ts › the challenger's cancel waits and sees the change made while it waited` | criterion 5 | No, guard (today's recheck is kept) |
| `in-flight.test.ts › runs one per key; other keys are not held up` | gate | New module |
| `in-flight.test.ts › four wait in order, the next is refused at once` | gate | New module |
| `in-flight.test.ts › a throw or rejection frees the slot and passes it on` | errors | New module |
| `in-flight.test.ts › a waiter gives up after 5 s, does not run, and leaves the queue` (fake timers) | timeouts | New module |
| `in-flight.test.ts › no entry stays when idle` | memory | New module |
| `routes.test.ts › over the in-flight cap is 429 before any work` (service hangs; 6th call: 429, `Retry-After: 1`, `no-store`, no extra settle or service call; then resolve all) | criterion 3 | Yes |
| `play-flow.test.ts › a busy refusal sends the same move again` | client | Yes |
| `play-flow.test.ts › a busy refusal retries the give up, then says it failed` | client | Yes |

### How the DB tests avoid timing
- The holder is a separate `new pg.Client(inject("simapTestDbUrl"))`, not a pool client, so the app keeps all 5.
- Count waiters with `pg_stat_activity ... wait_event_type = 'Lock' and pid <> pg_backend_pid()` in the current database
  (as `waitForLockWait`, `src/test/db/fixtures.ts:134`; `fileParallelism: false` in `vitest.db.config.ts:20`).
- **Flood:** drive the real route handlers. Set `globalThis.__simapPool` to `testPool()` with `DATABASE_URL` stubbed,
  `globalThis.__simapPositions = w.deps`, and `globalThis.__simapAuth` with a fake verifier (bearer token = sub,
  `org = w.orgId`) and `createMemberGate(() => pool)`, as `routes.test.ts:36-53`. Restore all of them after.
  Holder locks the flooder's member row `for update`. Send 8 opens with 8 request ids. Await until 3 have settled:
  all 3 are 429. Lock waiters = 1. Another member opens: 201, while the holder still holds. One match exists. Release;
  none of the other 5 is 429. Today: 5 waiters and the other member gets 503.
- **Double press:** holder on the member row, 3 opens with one request id, release: one 201, two 200, one match.
- **Lock tests:** holder does `select 1 from pet_battles where id = $1 for update`. A small local helper loops until the
  call settles (true) or a lock waiter appears (false), polling every 25 ms; assert true. Release in `finally`.
- **Recheck:** holder locks the match, the challenger's cancel is sent, `waitForLockWait` is true, the holder sets
  `status = 'cancelled', ended_at = now()` and commits; the answer shows `cancelled`.
- Reproduction before the fix (ticket): run the "Yes" DB tests on the unchanged code and record the failures in
  `impl-log.md`.

## Approach
1. **Gate** (`in-flight.ts`, starts with `import "server-only"`, R1):
   - `BATTLE_WRITES = { running: 1, waiting: 4, waitMs: 5000 }`; key `${ctx.scope.orgId}:${ctx.sub}` (both from the
     verified token, R6). One budget for all five writes, all tabs and devices.
   - `Map<key, { busy: boolean; queue: waiter[] }>`, held on `globalThis.__simapBattleGate` (the pattern of
     `__simapEmotes`, `src/server/realtime/emotes.ts:84-94`), so route bundles and dev reloads share one.
   - Free: run. Busy with fewer than 4 waiting: wait, FIFO; waiting holds no connection. Otherwise refuse at once.
   - `try/finally` around the whole work: the slot passes to the next waiter (clearing its timer) or is freed, and the
     entry is deleted. A waiter that reaches 5000 ms removes itself, answers the same 429 and never runs.
   - Aborted request: no abort listener. The handler goes on and `finally` frees the slot; an aborted waiter runs or
     times out as above. Late moves are already judged by the server clock.
   - Running work is bounded by the pool's 3 s connect timeout and 5 s statement timeout; `withTx` always releases
     (`db/tx.ts:24-26`).
   - Memory: only keys with a request in progress; at most 1 running and 4 waiting each.
   - Instances: the map is per process, so N instances allow N connections per member.
   - `asBattleWrite(ctx, fn: () => Promise<Response>)` returns `fn()` or
     `apiError(429, "too_many_battle_requests")` with `Retry-After: 1`.
2. **Routes:** wrap settle plus service, after the id, body and pool checks (a slow body or a 400/404 takes no slot).
   The `openChallenge` replay retry and deadlock retries are inside the wrapper.
3. **Cancel:** `memberId`; `readMatch`; no row: `NOT_FOUND`; `memberId !== challenger_id`: `NOT_ALLOWED`; then
   `lockMatch` and the existing lines `:269-284` unchanged. Same answers, same order (404, `not_allowed`, gone).
4. **Move / give up:** in `asFighter`, after the `memberId` check, `readMatch` and `sideOf`; not a fighter:
   `NOT_FOUND`. Then lock and `sideOf` again as today. Lock order is unchanged. A refused caller settled nothing inside
   these transactions before, so overdue-round settlement is unchanged; the route's sweep still runs.
5. **Accept (Q2):** after the `own_challenge` line (`:341`), `if (peek.status !== "open") return GONE;`. It stays after
   the replay lookup, so a re-send still gets its stored answer. Member locks and their order are unchanged.
6. **Client** (`play-flow.ts`): for `code === "too_many_battle_requests"`, a move takes the same path as a lost answer
   (send again after `RESEND_MS` while the round is open, then the existing "unsent" note); give up is retried up to
   `GIVE_UP_TRIES`, then the existing "Couldn't give up" message. `submitOutcome` itself is not changed. Open and accept
   need no change: `battleRefusalText` falls back to `apiErrorMessage`.
7. **Spec:**
   - GAM-09 *Refusals*: add 429 `too_many_battle_requests` (*Requests at once*).
   - GAM-09, new bullet after *Opening limit*: "**Requests at once**. One member's battle writes (open, accept, cancel,
     move, give up) in one org are handled one at a time by each app instance. Up to 4 more wait, at most 5 s; beyond
     that 429 `too_many_battle_requests` with `Retry-After`, nothing is written and no signal is sent. The fighter's
     page sends a refused move or give up again."
   - GAM-10, new bullet: "**Outsiders**. Cancel, move and give up refuse a member who is not part of the match without
     locking it; the answers are the same."
   - `flag` any clash with SIM-275, which edits GAM-11 in the same file.

### Why the cap and no `lock_timeout`
The cap bounds what one member can hold. A short `lock_timeout` does not (the requests still hold connections until it
fires) and would turn a normal wait into an error for a fighter.

### Real clients
| Case | Result |
|---|---|
| Double press | The UI already blocks most (`battle-flow.ts:55,83,116`; `play-flow.ts:161,177`); any second request waits. |
| Re-send after a lost or aborted answer (4 s, `play-flow.ts:8`) | Waits behind the first, then replays. |
| Two tabs | Share the budget; up to 5 in progress before any refusal. |
| Cancel, then open at once | Open waits for cancel, then succeeds (subject to GAM-09's 3 s rule). |
| Move and a read | Reads are not gated. |
| Both fighters choosing | Different keys. |
| 429 on move / give up | Sent again (step 6). |
| 429 on open / accept | Message on the sheet; nothing written by that request. An earlier lost write is found by the existing `already_in_battle` read. |
| 429 on cancel | Only with 5 requests already in progress: the waiting challenge shows again (as any refused cancel today) and can be cancelled again or expires. |
| 409s | Unchanged. |

## Specialist input used
None (fast lane). SIM-270 security review notes 2 and 3 are the source of both changes.

## Assumptions
- The cap protects against parallel requests of one account, not a general rate limit: a very large flood still shares
  the pool for the auth wrapper's short member-gate query, and 5 colluding accounts could each hold one connection.
  Both are outside this ticket ("A general rate limit for the whole API").
- A move or give up sent while the same member's accept is still uncommitted would now get 404 at once instead of
  waiting. The UI cannot send one before the accept answer or a read shows the match.
- Parallel tickets: SIM-275 (UI) shares only `docs/spec-v1.md` (its GAM-11, ours GAM-09/10); BUG-048
  (`src/ui/roomlayout/RoomMap.tsx`) shares no file. Expect at most a small rebase in the spec, and in
  `work/decisions.md` if a row is added (take the next free D number).

## Blocking questions
None. Non-blocking, for Ming, each with the default this plan uses:
1. Numbers: 1 running, 4 waiting, 5 s wait, then 429 with `Retry-After: 1`. Default: yes.
2. Also refuse an accept of a match that is no longer open before locking it (one line; without it an accept flood by a
   non-fighter can still delay a running match's moves). Default: yes.
3. No `lock_timeout` on these transactions. Default: yes.

## Split proposal
None.
