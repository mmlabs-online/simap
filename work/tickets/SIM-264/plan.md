Status: READY

# Plan — SIM-264: Pet battle service and API: challenge, stakes, rounds, payout (GAM-09, GAM-10)

**In short**
- One PR. Challenge, acceptance and settlement ship together, so a stake can never be taken without the code that pays it back.
- No migration and no High path. Predicted tier: Medium (`.github/risk-tiers.yml` default). Plan approval stays, because this moves cookies.
- Concurrency uses **member and match row locks** in a fixed order, with a retry on deadlock. There is no per-org advisory lock (reasons in Approach 1).
- SIM-265 and SIM-266 build on the types in **API contract → Response types**.

## Scope summary
From `docs/spec-v1.md` §6:
- **GAM-08** *Changes and switching off*: "Turning battles or points off, lowering a limit, removing the arena, or disabling or deleting its room stops new challenges and acceptances at once. A match already running finishes under the stake it started with and pays normally, also while points are off."
- **GAM-09** *Accept*: "The first accepted request wins; a later one is 409 `challenge_gone`. The server rechecks the challenger too (check-in, distance, pet, balance, cap, active member); if the challenger no longer qualifies the challenge is cancelled, the accepter gets 409 `challenge_gone` and nobody pays."
- **GAM-09** *Escrow*: "writes one `battle_stake` ledger row (−stake, ref = match id) for each fighter in the same transaction, with both balances checked under both members' locks (PTS-01), taken in a fixed order so two acceptances cannot deadlock. Either both rows are written or none."
- **GAM-09** *Refusals*, *One at a time*, *Daily cap*, *No pet*, *Idempotent*.
- **GAM-10** *Pot*: "The result and its ledger rows are written in one transaction, once per match."
- **GAM-10** *No scheduler*: "An overdue round is resolved by the next request that sees it: any battle read or write in the org, or a fighter's own balance read."
- **GAM-11** *Spectators*: "The stake shows on the open challenge; during and after the match only the fighters see it." *Updates*: "Each change sends a data-free `battle` room signal (D93)".
- **GAM-12** *Secrecy*: "A choice is never in an API answer to anyone but its owner, in a signal, log or audit row before its round resolves." *Records*: "Matches are not audited one by one". There is no public match list.
- D236, D93, D168, R6, R7; OQ-344 to OQ-346, OQ-348 to OQ-351, OQ-353, OQ-356 (all accepted with their defaults).

## Acceptance criteria → verification
DB tests run with `pnpm test:db`, unit tests with `pnpm test`. Short names: `challenge.db` = `src/server/pet-battle/challenge.db.test.ts`, `play.db` = `play.db.test.ts`, `settle.db` = `settle.db.test.ts`, `read.db` = `read.db.test.ts` (same folder).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Opening and accepting are refused with the GAM-09 409/422 codes before any write (R7); the server checks check-in, distance, pet, balance, daily cap and active member, and rechecks the challenger at acceptance. | `challenge.db` *refusals*: every code, with ledger, match, round and fighter counts unchanged. *challenger recheck*: one case per reason. `gates.test.ts` for the order. "Before any write" means before the request's own writes. Two writes may still precede a 409: settling overdue rows, and the cancellation GAM-09 itself requires. Neither answers 401/403, so R7 holds. |
| 2 | Accepting writes both `battle_stake` rows or none; parallel acceptances start one match, a member is never in two, and no balance goes below 0 through a stake. | `challenge.db` *escrow* and *parallel*. |
| 3 | A finished match pays once: `battle_payout` of 2 × stake to the winner, or one `battle_refund` each for a draw or void match; its ledger rows sum to 0, also under parallel resolution. | `settle.db` *single payout*, `play.db` *results*. |
| 4 | A move not yet resolved is never in an answer to anyone but its owner, nor in a signal, log or audit row; tests cover the opponent and a spectator. The stake is hidden from spectators during and after the match. | `view.test.ts`, `play.db` *secrecy*, `read.db` *spectator*. |
| 5 | Overdue rounds resolve on any battle request in the org or a fighter's own balance read, so a restart or two closed tabs lose no stake. | `settle.db` *overdue*, `routes.test.ts` *every battle route settles first*, `points-routes.test.ts`. All state is in the database, so a settle by a fresh request is the restart case. |
| 6 | Turning battles or points off, or removing the arena, stops new challenges and acceptances; the running match finishes and pays. | `challenge.db` *switched off*, `play.db` *switched off during a match*. |
| 7 | Re-sent requests write nothing new and return the first result (D168); every endpoint is scoped by the token's org (R6). | `challenge.db` and `play.db` *replay*; `read.db` *org scope*; `routes.test.ts` (scope comes from the token only). |

## Ming verification after merge
None for this ticket: battles stay off in every org until SIM-265 to SIM-267 are live. SIM-260 is already in production (v0.6.7, `work/batches/2026-12-23-2.md`), so the "one release apart" rule is met.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/view.ts` | Create: response types and `battleViewFor(viewer, match, rounds)`, the only place a match becomes an answer | AC 4; shared by SIM-265 and SIM-266 | No |
| `src/lib/pet-battle/gates.ts` | Create: pure `stakeRefusal` (order `stake_limit`, `daily_stake_limit`, `not_enough_points`), `finishedMoveReply`, `payoutRows(stake, outcome, winner)` | AC 1, 3, 7 | No |
| `src/lib/validate/pet-battle.ts` | Create: body validators for open, accept and move (exact keys, `isCanonicalUuid`) | AC 1 | No |
| `src/server/pet-battle/arena.ts` | Create: `findArena(db, scope, roomId)`: rect and `roomDisabled`, modelled on `lottery/kiosk.ts:19-54`, `ARENA_KEY` | The reach check needs the tile, which `listArenas` does not return | No |
| `src/server/pet-battle/tx.ts` | Create: `withBattleTx` (whole `withTx` re-run on `40P01`, 3 attempts), `battleConflict(err)` mapping `23505` by constraint name, `logBattleFailure` (SQLSTATE only) | AC 2, 4 | No |
| `src/server/pet-battle/store.ts` | Create: explicit-column reads of match and rounds, `saveRounds`, `finishMatch`, `readMatchForView` | AC 3, 4: one writer for results | No |
| `src/server/pet-battle/settle.ts` | Create: `settleBattlesDue`, `settleOwnBattle`, and wrappers that log and never throw | AC 5 | No |
| `src/server/pet-battle/challenge.ts` | Create: `openChallenge`, `cancelChallenge`, `acceptChallenge` | AC 1, 2, 6, 7 | No |
| `src/server/pet-battle/play.ts` | Create: `chooseMove`, `giveUpMatch` | AC 3, 4, 7 | No |
| `src/server/pet-battle/read.ts` | Create: `readRoomBattle`, `readMyBattle`, `readOwnMatch` | AC 4, 7 | No |
| `src/app/api/pet-battles/route.ts` | Create: GET room state, POST open | Endpoints | No |
| `src/app/api/pet-battles/me/route.ts` | Create: GET own state | Endpoints | No |
| `src/app/api/pet-battles/[id]/route.ts` | Create: GET own match | Endpoints | No |
| `src/app/api/pet-battles/[id]/{cancel,accept,moves,give-up}/route.ts` | Create: four POST handlers | Endpoints | No |
| `src/app/api/pet-battles/settings/route.ts` | Settle before GET and PUT | AC 5 says "any battle request" | No |
| `src/app/api/points/me/route.ts` | Await `settleOwnBattleQuietly` before `readOwnBalance`; the lottery call stays detached | AC 5 | No |
| `src/lib/realtime/signal.ts` | Add `"battle"` to `ROOM_SIGNAL_KINDS` (`:4-11`) | D93; older clients ignore it (`useRoomEvents.ts:34-41`) | No |
| `src/lib/api/error.ts` | Add the 11 codes listed under API contract; extend the comments on `cap` and `remaining` | AC 1 | No |
| `src/ui/copy/api.ts` | One English message per new code (`satisfies Record<ApiErrorCode, string>`, `:206`, fails typecheck otherwise) | Compile only; no UI | No |
| `src/server/README.md` | One bullet with the lock order of Approach 1 | Keeps later code consistent | No |
| `src/test/db/pet-battle.ts` | Create DB fixtures: org with points and battles on, arena, fighter with check-in, tile, balance and pet; `backdateRound` | Shared by four DB test files | No |
| Test files under **Tests to write** | Create or extend | R5 | No |

Not touched: `db/migrations/**`, `src/server/identity/**`, `src/server/http/**`, `src/ui/**` other than the copy file.

## Data model / migration
None. SIM-260 already has what the queries need (`db/migrations/20261223120000_pet_battles.sql`): the live-match key by room (`:81`), the started indexes for the cap (`:84-87`), the fighters primary key (`:118`) and both request keys (`:60-61`).

The optional database guard on `stake`, pets and `room_id` stays a follow-up: it is a High path and no criterion needs it. In code, no UPDATE sets `stake` or `room_id`, and the pets are set only in the acceptance UPDATE.

## API contract
All handlers use `withAuth(..., { tier: "user" })`, the token's `ctx.scope`, and `Cache-Control: no-store`. A bad body or `roomId` query is 400 `invalid_request`; a malformed `[id]` is 404 `not_found`; no pool is 503 `unavailable`.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/pet-battles?roomId=` | — | 200 `RoomBattleState` | 404 `not_found` (room not visible to the tier) | any member, D86 included |
| GET | `/api/pet-battles/me` | — | 200 `MyBattleState` | — | any; D86 gets an empty state |
| GET | `/api/pet-battles/[id]` | — | 200 `BattleAnswer` | 404 `not_found` (also for every non-fighter) | the challenger or opponent |
| POST | `/api/pet-battles` | `{requestId, roomId, stake}`, stake integer 1–1000 | 201 `BattleAnswer`, replay 200 | see *Open* | member |
| POST | `/api/pet-battles/[id]/cancel` | no body | 200 `BattleAnswer`, also when already cancelled or expired | 404; 422 `not_allowed` (not the challenger); 409 `challenge_gone` (running or finished) | challenger |
| POST | `/api/pet-battles/[id]/accept` | `{requestId}` | 201 `BattleAnswer`, replay 200 | see *Accept* | member |
| POST | `/api/pet-battles/[id]/moves` | `{round: 1–10, move: "attack"\|"guard"\|"special"}` | 200 `BattleAnswer`, also for the same choice again | 404 (non-fighter); 409 `already_picked`, `round_closed` (also when not running) | fighter |
| POST | `/api/pet-battles/[id]/give-up` | no body | 200 `BattleAnswer`, also when already finished | 404 (non-fighter); 409 `challenge_gone` (never started) | fighter |

New codes: `battles_off`, `no_arena`, `arena_busy`, `already_in_battle`, `challenge_gone`, `no_pet`, `own_challenge`, `stake_limit` (with `cap`), `daily_stake_limit` (with `remaining`), `already_picked`, `round_closed`.

**Refusal order, Open**
1. 422 `not_allowed`: D86 account, no member row, or not active (`status`, `left_org_at`, `removal_requested_at`, as `gifts.ts:51-52`).
2. Replay by `(challenger, open_request_id)`: 200 with that challenge in its current state.
3. 409 `points_off`, `battles_off`, `no_arena` (no arena in that room of this org, or the room is disabled, for every tier).
4. 409 `not_checked_in`; 422 `not_checked_in_here`, `too_far`; 422 `no_pet`.
5. 409 `already_in_battle`, `arena_busy`.
6. 422 `stake_limit`, `daily_stake_limit`, `not_enough_points`.

**Refusal order, Accept**
1. 422 `not_allowed`.
2. Replay by `(opponent, accept_request_id)`: same match 200; the id used on another match is 422 `not_allowed`.
3. 404 `not_found`, 422 `own_challenge`, 409 `challenge_gone` (not open, or past 2 minutes).
4. Steps 3 to 6 of *Open* for the accepter, without `arena_busy`. This runs first, so an ineligible member cannot cancel someone's challenge.
5. The same personal checks for the challenger. On failure: set `cancelled`, signal, commit, answer 409 `challenge_gone`.

### Response types (`src/lib/pet-battle/view.ts`)
Instants are ISO strings with milliseconds. `Side`, `BySide`, `PetMove` and `Outcome` come from `rules.ts`.

```ts
export type BattleStatus = "open" | "cancelled" | "expired" | "running" | "finished";
export type BattlePet = { key: string; name: string };      // key = sprite prefix, "pet.shiba" or "pet.u-<id>-<v>"
export type BattleFighter = { memberId: string; name: string; pet: BattlePet; hp: number };
export type PastRound = {                                    // resolved rounds only, ascending
  no: number;
  moves: BySide<PetMove | null>;                             // null = no choice in time
  damage: BySide<number>;                                    // damage taken
  resolvedAt: string;
};
type BattleBase = {
  id: string;
  roomId: string;
  status: BattleStatus;
  challenger: BattleFighter;
  opponent: BattleFighter | null;                            // null until accepted
  expiresAt: string | null;                                  // open only
  round: { no: number; opensAt: string; deadlineAt: string } | null; // running only
  past: PastRound[];
  result: { outcome: Outcome; winner: Side | null; endedAt: string } | null; // finished only
};
export type SpectatorBattle = BattleBase & {
  you: "spectator";
  stake: number | null;                                      // a number only while status is "open"
};
export type FighterBattle = BattleBase & {
  you: Side;
  stake: number;
  pot: number;                                               // 2 x stake
  yourMove: PetMove | null;                                  // own choice in `round`; null unless running
  opponentReady: boolean;                                    // false unless running
  cookies: number | null;                                    // finished: +stake, -stake or 0; otherwise null
};
export type BattleView = SpectatorBattle | FighterBattle;

export type RoomBattleState = {
  serverNow: string;
  arena: boolean;                                            // placed in this room now
  enabled: boolean;                                          // points on, battles on, arena placed, room not disabled
  battle: BattleView | null;
};
export type MyBattleState = {
  serverNow: string;
  enabled: boolean;                                          // points on and battles on
  maxStake: number;
  dailyLeft: number;
  balance: number | null;                                    // null while points are off (PTS-05)
  pet: BattlePet | null;
  battle: FighterBattle | null;
};
export type BattleAnswer = { serverNow: string; battle: FighterBattle };
```

**Who sees what**

| Field | Challenger, opponent | Everyone else (D86 included) |
|---|---|---|
| Names, pets, HP, `round`, `past`, `result` | yes | yes |
| `stake` | always | only while open, otherwise `null` |
| `pot`, `cookies` | yes | key absent |
| `yourMove` | own choice only | key absent |
| `opponentReady` | yes, never the move | key absent |

**Notes for SIM-265 and SIM-266**
- `RoomBattleState.battle` is the open or running match, or one that finished at most `RESULT_LINGER_MS` = 10 s ago. It is null when `arena` is false (the pets return to their owners), and an open challenge is hidden when `enabled` is false. A fighter reading it gets `FighterBattle`.
- `MyBattleState.battle` follows the same live-or-10-s rule without any room or arena condition, so a fighter who reloads, walks away or loses the arena still has the match. After 10 s read `/[id]`, which also tells a waiting challenger `cancelled` or `expired`.
- "Get ready" and "show both moves" need no extra field: they last while `serverNow < round.opensAt`. The last round has no next one, so clients play `past.at(-1)` for `SHOW_MS` before the result.
- With no scheduler, silence sends no signal. Clients must also re-read just after `round.deadlineAt` and `expiresAt`, and fighters poll every 2 s when not subscribed to the arena's room. Reuse `src/lib/lottery/clock.ts` with `serverNow`.
- The first choice of a round signals too (it drives "Ready"). It carries no data; the spectator answer does not change.
- `too_far` and `not_checked_in_here` have kiosk and chat wording in `src/ui/copy/api.ts:97,170`; SIM-265 overrides them in `src/ui/copy/pet-battle.ts`.
- SIM-265 or SIM-266, whichever is first, adds `onBattle` to `useRoomEvents.ts`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/pet-battle/view.test.ts` › *challenger, opponent and spectator: exact keys per status* | AC 4; type table above |
| … › *a pending move is only in its owner's view* (each side, one and both viewers) | AC 4 |
| … › *a round left open by give-up is in nobody's view, not even as yourMove* | AC 4 |
| … › *spectator stake: number while open, null while running, finished, cancelled, expired* | AC 4 |
| … › *cookies: win, loss, draw, void*; *HP from resolved rounds* | AC 3 |
| `src/lib/pet-battle/gates.test.ts` › *stake refusal order and boundaries*; *payout rows sum with stakes to 0 for all four outcomes*; *finished move: same, different, none* | AC 1, 3, 7 |
| `src/lib/validate/pet-battle.test.ts` › *exact keys, stake 0, 1001, 1.5, "10"; round 0 and 11; unknown move; bad uuid* | AC 1 |
| `src/lib/realtime/signal.test.ts`, `src/lib/validate/room-signal.test.ts` › *battle: exactly {org, room, kind}* | AC 4 |
| `src/server/pet-battle/tx.test.ts` › *40P01 re-runs the whole transaction, at most 3 attempts; other errors do not*; *23505 maps by constraint*; *failure log holds the SQLSTATE only when `detail` contains a move* | Deadlock; AC 4 |
| `src/app/api/pet-battles/routes.test.ts` › *every handler goes through withAuth*; *every battle route settles first*; *scope, sub, access and tier come from the token*; *201 and 200*; *extras `cap`, `remaining`*; *no domain refusal is 401/403* | AC 1, 5, 7; R6, R7 |
| `src/app/api/pet-battles/settings/route.test.ts` › extend: *settles first, and still answers when that fails* | AC 5 |
| `src/app/api/points/points-routes.test.ts` › extend: *own battle settles before the balance, also while points are off; a failure does not fail the balance; D86 skips it* | AC 5 |
| `src/test/db/pet-battle.ts` fixtures, used by the four files below | — |
| `challenge.db` › *refusals*: each code writes nothing (counts before and after) | AC 1 |
| … › *challenger recheck*: checked out, too far, pet removed, balance spent, cap used, `left_org_at` set → `cancelled`, 409 `challenge_gone`, no ledger row | AC 1 |
| … › *an ineligible accepter leaves the challenge open* | AC 1 |
| … › *`members.tier` is not used*: accept works the same with the challenger's stored tier null, `user` or `admin`; a disabled arena room is `no_arena` for an Admin token too | R6, D127 |
| … › *escrow*: two −stake rows with ref = match id, round 1 stored, pets fixed; a pre-inserted conflicting stake row rolls everything back and the match stays open | AC 2 |
| … › *parallel*: two accepters on one challenge → one 201 and one `challenge_gone` | AC 2 |
| … › *parallel*: one member accepting on two arenas, and one opening while accepting → one match | AC 2 |
| … › *parallel*: accept against a gift or lottery-style spend of the same balance → never below 0 | AC 2 |
| … › *parallel*: two members open in one room → one 201, one `arena_busy`; accept against cancel → one wins | AC 2 |
| … › *deadlock*: another connection locks the higher-id member `for update`, waits until accept is blocked (`waitForLockWait`), then asks for the lower one, as `sync.ts:124` can → accept still ends in one match and two stake rows | Ticket risk |
| … › *no deadlock between battles*: A accepts C while B accepts D with crossed ids, and accept against settle of a member's previous match, in a loop | Lock order |
| … › *daily cap*: UTC+7 midnight boundary, either side counts, draw and void do not, exact cap allowed | AC 1 |
| … › *switched off*: battles, points, arena removed, room disabled, lower max stake → open and accept refused | AC 6 |
| … › *replay*: open and accept re-sent, also in parallel, after the match finished, and after battles are off; accept id on another match → `not_allowed` | AC 7 |
| … › *an expired challenge frees the arena and the member for the next open* | AC 5 |
| `play.db` › *results*: win, forfeit, draw, void, give-up → exact ledger rows, sum 0, match row and `ended_at` | AC 3 |
| … › *a refused move still commits overdue rounds and the payout* | AC 3, 5 |
| … › *both final moves in parallel, and a move against a give-up → one payout* | AC 3 |
| … › *replay*: same move twice, move and give-up on a finished match write nothing | AC 7 |
| … › *secrecy*: after one pick, serialised answers to the opponent (`me`, `[id]`, room, re-sent move) and to a spectator hold no move; a `listen` client gets only `{org, room, kind}`; no audit row; captured `console.error` holds no move | AC 4 |
| … › *switched off during a match*: battles off, points off, arena removed, room disabled → it finishes and pays; a deactivated winner is paid | AC 6 |
| `settle.db` › *overdue*: two closed tabs → void and two refunds from a third member's room read; several rounds in order, result independent of read time | AC 5 |
| … › *own balance read*: the answer includes the payout; works with points off; leaves other members' matches alone | AC 5 |
| … › *single payout*: 5 parallel settles, and settle against give-up → one payout or two refunds, sum 0 | AC 3 |
| … › *one failing match does not block the others* | AC 5 |
| `read.db` › *spectator*: stake while open only; finished shown for 10 s then null; arena removed → null for the room, still in `me` | AC 4, 6 |
| … › *disabled room*: 404 for a User token, also when `members.tier` is `admin`; visible to a Manager token; a fighter still reads `me` and `[id]` | AC 4; R6, D127 |
| … › *org scope*: another org's token gets 404 or `no_arena` on every endpoint and changes nothing; settling org A leaves org B's overdue match | AC 7 |

## Approach
**1. Locks: member and match rows, not an advisory lock.** The consults differ here.

- *Chosen:* the row-lock table from the database consult.
- *Why:*
  - The advisory lock adds no correctness. One match per arena and per member is already a database key, a single payout comes from the match row lock, and balances need member locks either way, because gifts, unlocks and lottery buys do not take a battle lock.
  - It would make unrelated matches wait on each other. The pool has 5 connections (`db/pool.ts:15`). If one battle waited on a member sync, every fighter's 2 s poll that settles would queue behind it and hold a connection.
  - It would not prevent the one real deadlock (`identity/sync.ts:124`), so the retry is needed in both designs.
- *Cost:* the order must be followed exactly, so it goes in `src/server/README.md`.

| Path | Order |
|---|---|
| open | own member `for no key update` → insert match |
| accept | both members `where id = any($2) order by id for no key update` → match `for update` → ledger, match, round 1 |
| cancel, expire | match only |
| move, give-up, settle | match `for update` → only when it ends: both members `order by id for key share` → ledger |

Settlement taking `key share` is what keeps this free of cycles: it is compatible with the `no key update` that accept, gifts (`gifts.ts:17-20`) and other spends hold. A transaction never holds two match locks and never takes a second pool connection.

**2. Transactions and errors.**
- `withBattleTx` re-runs the whole transaction on `40P01`, at most 3 attempts. Writes and `pg_notify` roll back with it, so this is safe.
- `23505` is mapped outside the transaction, as `lottery/buy.ts:111-121`: room live key → `arena_busy`; fighters key → `already_in_battle`; request keys → replay.
- A refusal returns normally, so it commits. Only an unexpected error throws.
- Logs carry the SQLSTATE only: a check error's `detail` can hold a whole round row. `with-auth.ts:115-117` already does this for unhandled errors.

**3. Settlement (`settle.ts`).**
1. One unlocked probe: `open` rows older than 2 minutes, and `running` rows with an unresolved round past its deadline. Nothing due opens no transaction.
2. One transaction per due match, errors caught per match. No limit is needed: an org has at most one live match per room.
3. Expire: status `expired`, `ended_at = opened_at + 2 minutes`.
4. Running: lock, check `status = 'running'`, read the clock **after** the lock, `advance`, `saveRounds(changed)`, and `finishMatch` when there is a result.
5. `finishMatch`: lock members, write ledger rows from `payoutRows` with the locked row's `stake`, `ref` = match id, actor `system`, throwing when `inserted` is false (as `gifts.ts:161`). Then set `finished` with `where status = 'running' returning id`, throwing on 0 rows.
6. Signal `battle` once per changed match.

Every handler under `/api/pet-battles` runs this first, in its own committed transactions, so a later refusal or retry cannot undo it. Mutations wait for a locked match; reads use `skip locked`. A failure is logged and never fails the request.

`GET /api/points/me` settles only the caller's own match, with `skip locked` and `set local lock_timeout = '1s'`. It is awaited, unlike the lottery call, so the returned balance includes the payout.

**4. Open and accept (`challenge.ts`).**
- The settings (`readPointsSettings`, `readPetBattleSettings`), `findArena` and the disabled-room check are all read **inside** the transaction (SIM-263 security review follow-up).
- The service does not use `listArenas`, which returns no room id or tile. Its one caller keeps passing the verified `ctx.tier`. Room visibility uses `findVisibleRoom` with `ctx.tier`.
- Reach: `checkKioskReach` (`lottery/near.ts:24`) works as is with the arena's rect. The caller's check gets `ctx.tier`. The challenger's gets their `sub` and the literal `"user"`: the room is already known to be enabled, and tier only affects disabled rooms, device types and the plan image there (`layout.ts:81,188,260`). `members.tier` is never selected.
- Pet: `parseStoredLookV2(pixel_look_v2)?.pet`, then a check that the row is in this org with `slot = 'pet'`. Never from the request. Acceptance re-reads both and stores them ("fixed for the match when it starts").
- Accept reads `challenger_id` unlocked first (it never changes, trigger `:129`), then locks and checks status and expiry again.
- Balance, cap and fighter slots are read in statements after the member locks (read committed, so they see the latest commit).
- Daily cap: stakes of matches on either side with `started_at` on the UTC+7 day of the start instant, except finished `draw` and `void`. Refuse when `used + stake > cap`.
- One clock per transaction: `date_trunc('milliseconds', clock_timestamp())` after the locks, used for `opened_at` or `started_at`, `firstRound`, the cap day and expiry.
- Stake rows use each fighter's own `sub` as actor, which `HISTORY_ACTOR_JOIN` can resolve.

**5. Moves and give-up (`play.ts`).**
- Lock the match. If it is `finished`, answer from the stored rows and never call `advance`, `pickMove` or `giveUp` (contract, `match.ts:5-8`): a give-up leaves an open round that a later `advance` would wrongly resolve.
- Persist `changed` and `result` before answering, also when `pickMove` refuses.
- If overdue rounds already decided the match, give-up returns that result with 200.

**6. Answers.** Rounds are read with explicit columns. `battleViewFor` builds each object field by field, never by spreading a row, and takes the viewer's member id (null for D86).

**Order of work:** lib (view, gates, validators, signal, codes and copy) → tx, store, settle → play → challenge → read → routes and `points/me` → DB tests alongside each server file. Acceptance is written after settlement works.

**Rules:** R1 (routes call `src/server`, types in `src/lib`), R6 (`orgQuery` everywhere, no `members.tier`), R7 (no late 401/403), R3 (no names, moves or stakes in logs), R5.

## Specialist input used
**Database consult**
- Adopted: lock table, retry on `40P01`, settle steps, clock after the lock, cap query, error mapping, no migration.
- Changed: the sweep has no limit or priority list, since live rows are bounded by the number of rooms.

**API consult**
- Adopted: routes, envelope, view whitelist, refusal order, linger window, finished-match replay, signals.
- Changed:
  - Per-org advisory lock rejected (Approach 1).
  - One retry → up to 3 attempts, as the database consult.
  - `expectedStake` dropped: a challenge's stake never changes and the match id names it.
  - The accepter's tier for the challenger's reach check → the fixed lowest tier, so nobody's role stands in for another's.
  - `[id]` is for the two fighters only; spectators have the room read. Fewer ways to look up past matches (GAM-12).
  - `petKey` → `pet: {key, name}`, because the map shows "Lan · Shiba" and "Lan's Shiba wins!".
  - An accept id reused on another match is 422 `not_allowed`, the status GAM-09 gives that code, not 409.

**Claims checked in the code**
- `sync.ts:124` locks all members with no order.
- `withTx` has no retry.
- `insertLedgerRow` swallows every conflict (`ledger.ts:38-39`).
- `useRoomEvents` ignores unknown kinds.
- `checkKioskReach` depends on nothing lottery-specific beyond the rect.

## Assumptions
Non-blocking, each with the default this plan uses. Ming can change any of them at plan approval.
1. **A limit lowered below an open challenge's stake:** the accepter gets `stake_limit` and the challenge expires by itself. GAM-08 only says acceptances stop.
2. **Battles off, arena removed or room disabled while a challenge is open:** it is hidden and cannot be accepted, then expires within 2 minutes. No cookies are held at that point.
3. **A member who left or is being removed** gets `not_allowed`. GAM-09 lists no other code for it.
4. **A result stays on the map for 10 s** for spectators. The spec gives no number.
5. **Sheet closed before the open answer arrives:** SIM-265 can find the challenge through `/me` and cancel it; otherwise the 2-minute expiry applies.
6. **After a server restart** positions fall back to the seat (PRE-09), so a challenger who had walked to the arena may fail the recheck and the challenge is cancelled. Nobody pays.
7. **Settings requests count as battle requests** for AC 5.

**Known limits**
- If Postgres picks the member sync as the deadlock victim, that sync run fails and can be started again. This risk already exists with bulk grants. Ordering the lock in `sync.ts` is a High path, so it is a follow-up.
- An Admin could turn battles on by calling the settings API directly before SIM-267 (accepted in SIM-263).

**Hotspots:** no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. SIM-265 and SIM-266 build on `view.ts` and `useRoomEvents.ts`; SIM-267 edits `src/server/points/history.ts`, which this plan does not touch.

**Follow-ups to record:** ordered member lock in `sync.ts`; the database guard on `stake`, pets and `room_id`.

## Blocking questions
None.

## Split proposal
**One PR.** It will exceed the 400-line guide: the service and routes alone are above it, and the DB tests add more. I still advise against splitting:
- The money rules cross any cut: lock order, settling before opening, and one writer for results have to be reviewed together.
- The only safe first slice is open, cancel, expire and the reads, with no acceptance. It moves no cookies, gives SIM-265 and SIM-266 nothing they can finish, and adds a second approval round.

If Ming or the reviewer wants smaller PRs, the safe cut is:
- **SIM-264:** lib, reads, open, cancel, expire.
- **SIM-264.1:** settlement, accept, moves, give-up and the balance read, all in one PR.

Acceptance must never be in a PR without settlement.
