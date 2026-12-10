Status: READY

# Plan — SIM-196: Lounge member skip and refunds (part 1: member skip, shared refund writer, Admin-remove refunds)

Batch 2026-12-10-6. This plan covers the **first slice** of the architect's split (see `## Split proposal`):

- the member skip route and `skipLoungeItem`;
- the shared refund writer `writeMusicRefunds`;
- refunds on Admin remove.

The other drop paths and day end go to the proposed **SIM-196.1** (sketched at the end). SIM-198 depends only on this
slice. The plan builds on the SIM-194 and SIM-195 plans, which are not merged yet (see Assumptions A1, A2).

## Scope summary
- PRE-15 *Member skip* (spec:1972-1980): "a member of any tier with an active check-in in the lounge room skips the
  playing item, which leaves the queue at once and the next starts. Skipping one's own item is free; skipping another
  member's item costs the org's skip price … and its owner gets 50% of what they paid back. Skips are anonymous: no
  screen names the skipper. The request names the item the member saw playing: if it is no longer playing the answer
  is 200 with nothing skipped and nothing charged, so a re-send or a second parallel skip never charges twice (R7).
  Refusals as *Add* (`not_checked_in`, `not_checked_in_here`, `not_allowed` for the D86 super-admin, `not_a_lounge`),
  then 422 `not_enough_points`. While points are off, skipping another member's item follows OQ-203."
- PRE-15 *Remove* (spec:1981-1984): "only an Admin … removes queue items, any item, including the one playing …, free
  and unchanged by PTS-12; whether the owner gets cookies back is OQ-195."
- PTS-12 *Skip* (spec:2424-2431): "Own item: free, no ledger row, no refund (OQ-198). Another member's item: spends the
  skip price (flat, any number of times) and writes the owner's refund (below) in the same transaction. … two parallel
  skips of one item charge only the first (the queue is checked and advanced under one per-room lock; the ledger key
  also allows one skip row per member per item, OQ-199)."
- PTS-12 *Refund to the skipped owner* (spec:2432-2437): "50% of what the owner paid for that item, as a positive
  refund row for the owner, written in the skip's transaction; … 50% of the queue price paid, rounded up … nothing when
  they paid 0. The refund row's actor is `system` and its history label says "Your track was skipped" with the track
  title, never the skipper (OQ-202)."
- OQ-195 (D183, spec:3295-3302): "an item that leaves the queue before it starts gets back the full queue price paid,
  as a refund row with actor `system`, for: Admin remove of a pending item … An item cut short while playing by an
  Admin remove … gets 50% back, as a skip. A deactivated member's dropped items get nothing … The upload price is never
  refunded."
- OQ-194 (a) (D183): "under the per-room queue lock run every queue refusal first, commit the ledger transaction
  (member row locked `for no key update`), then change the in-memory queue with no await in between."
- OQ-199: refs are "the queue item id … for `music_skip` (one paid skip per member per item) and for `music_refund`
  (one refund per item)". OQ-200: "the add, upload and skip requests carry the price the member saw and a mismatch is
  409 `price_changed` with nothing charged". OQ-202: the skipper's `music_skip` row has the skipper as actor; "the
  owner's refund row has actor `system`; no API returns the item ref of either row … no log line with a member id and
  track". OQ-203: "while points are off a member may still skip their own playing item …, but skipping another
  member's item is 422 `not_allowed`".
- Ticket ACs covered here: AC1, AC2, AC5, and the "Admin remove" part of AC3 (including "a deactivated member's
  items get nothing" for that path). The other drop paths in AC3, and all of AC4, go to SIM-196.1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Skipping another member's playing item charges the skip price once (`music_skip`, −price, actor = skipper sub, ref = item id). In the same transaction it refunds the owner ceil(paid / 2) (`music_refund`, actor `system`, ref = item id). The next item starts. | `pnpm test:db` › `lounge-skip.db.test.ts › another's item: one music_skip of -2 and one music_refund of +1 (paid 1), actor system, ref = item id, next item plays at now` and `› paid 3 refunds 2 (rounded up); paid 0 writes no refund row`. `pnpm test` › `music-charge.test.ts › planSkip …`. |
| 2 | Skipping one's own item is free and writes no row. A stale skip, or a parallel second skip, is 200 with nothing charged. | `pnpm test:db` › `lounge-skip.db.test.ts › own item: skipped, no ledger row, points on or off`, `› a stale item id (not the head, ended, removed, unknown) is 200 skipped false, queue and ledger unchanged` and `› two parallel skips of one item by two members: one charged, the other 200 skipped false, one refund`. |
| 3 | Admin remove refunds a pending paid item in full and a playing one (started before now) by half. A deactivated member's item gets nothing. A repeat remove writes nothing more. | `pnpm test:db` › `lounge-skip.db.test.ts › Admin remove: pending paid item refunded in full, playing head by half, second remove 200 with no second row` and `› writeMusicRefunds skips an inactive member and a 0 amount; a repeat key writes nothing`. `pnpm test` › `lounge.unit.test.ts › remove: a failing refund write still removes the item and logs lounge_refund_failed with no ids`. |
| 4 | Points off: an own-item skip works; another's item is 422 `not_allowed` with nothing written. A stale `expectedPrice` is 409 `price_changed`. A short balance is 422 `not_enough_points`. Every refusal leaves the queue unchanged. | `pnpm test:db` › `lounge-skip.db.test.ts › refusals: not_found, not_a_lounge, not_allowed (D86), not_checked_in, not_checked_in_here, not_allowed (points off), price_changed, not_enough_points — no row, queue unchanged, no signal`. |
| 5 | No API response or history row names the skipper to the owner. R6: another org gives 404 and writes no row. R7 holds. | `pnpm test:db` › `lounge-skip.db.test.ts › anonymity: the skip response and the room GET carry no skipper id, sub or name; the owner's history row has actor null, reason = title and no ref` and `› another org's scope: 404 not_found, no ledger row, queue unchanged`. `pnpm test` › `queue-routes.test.ts › POST skip …` (401 only from the wrapper, with no service call; service refusals pass through). The reviewer greps the diff: no new `401`/`403` outside `withAuth`, and no log line carrying ids. |

## Ming verification after merge
- Release with SIM-194/195 (and SIM-198 for the UI). In an org with points on, member A queues a track. Member B,
  checked in to the same lounge, skips it through the panel (SIM-198) or the API. Check that A's history shows +1 with
  the track title and no name, and B's shows −2 "Skipped a track". Then queue another track and let an Admin remove it
  while pending: A gets +1.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/music-charge.ts` (from SIM-195) | Add pure `planSkip({ own, enabled, skipPrice, expectedPrice, spend, paid })` → `{ ok: true; charge: number; refund: number }` or `{ ok: false; code: "not_allowed" \| "price_changed" \| "not_enough_points" }`. Order: own → `{ charge 0, refund 0 }` (`expectedPrice` ignored); `!enabled` → `not_allowed` (OQ-203); `expectedPrice !== null && expectedPrice !== skipPrice` → `price_changed`; `skipPrice > 0 && spend < skipPrice` → `not_enough_points`; otherwise `{ charge: skipPrice, refund: Math.ceil(paid / 2) }`. Export `EXPECTED_PRICE_MAX_SKIP = 1000`. | Pure logic first (rule 6); AC1, AC2, AC4 | No |
| `src/lib/points/music-charge.test.ts` | `planSkip` cases (see Tests). | R5 | No |
| `src/lib/music/lounge.ts` | Add pure `dropRefund(s: LoungeState \| undefined, itemId, now)` → `{ item: LoungeItem; amount: number } \| null`. It returns null when the item is not in `s` or `paid === 0`. The amount is `ceil(paid / 2)` when the item is `items[0]` and `now > s.headStartedAtMs` (cut short while playing), else `paid` (not started). | Pure refund rule for Admin remove; reused by SIM-196.1 | No |
| `src/lib/music/lounge.test.ts` | `dropRefund` cases (see Tests). | R5 | No |
| `src/lib/validate/music.ts` | New `validateLoungeSkipBody(body)`: a plain object, keys ⊆ {`expectedPrice`}, `expectedPrice` optional integer 0..`EXPECTED_PRICE_MAX_SKIP` → `{ expectedPrice: number \| null }`, else 400. `{}` is valid. The existing jukebox `validateSkipBody` (134-139) is unchanged. | API contract | No |
| `src/lib/validate/music.test.ts` | Validator cases (see Tests). | R5 | No |
| `src/server/points/music-charge.ts` (from SIM-195) | (1) `readMusicPrices` also selects `music_skip_price` and returns `skip`. (2) New `writeMusicRefunds(db, scope, list: { memberId; itemId; trackId; amount }[])`. It returns `{ written: number }`. An empty list (after dropping `amount <= 0`) runs no query. Otherwise it is one statement: `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor) select $1, x.member_id, x.amount, 'music_refund', x.item_id::text, t.title, 'system' from unnest($2::uuid[], $3::int[], $4::uuid[], $5::uuid[]) x(member_id, amount, item_id, track_id) join members m on m.org_id = $1 and m.id = x.member_id and m.status = 'active' left join music_tracks t on t.org_id = $1 and t.id = x.track_id on conflict do nothing returning id`. It goes through `orgQuery`; the title is set on tombstones too; `reason` is null when the track row is gone. The function never logs; callers decide. SIM-195's `refundQueueCharge` is left as is (A2). | Shared refund writer (architect R-b): AC1, AC3, AC5; SIM-196.1 reuses it | No |
| `src/server/music/lounge.ts` | (1) New exported `skipLoungeItem(db, scope, sub, access, tier, roomId, itemId, opts: { expectedPrice: number \| null }, deps, lounge)` → `LoungeResult<MusicStateDto & { skipped: boolean }>` (see Approach step 3). (2) `removeFromLounge` (447-479): after `removeItem` changed the queue (and after the `lounge.set` and the signal), `await writeMusicRefunds(db, scope, [r])` for `r = dropRefund(n.state, itemId, now)` when non-null. Wrapped in try/catch; on failure log `{ event: "lounge_refund_failed" }` (no ids) and still return the DTO. (3) Update the lock-order comment (39-45) with the skip order: room task → skipper `for no key update` → room `for share` → ledger inserts (owner FK `for key share`). | AC1–AC5 | No |
| `src/app/api/rooms/[id]/music/queue/[itemId]/skip/route.ts` (new) | `POST`, `withAuth({ tier: "user" })`. Steps: both ids `isCanonicalUuid` (404); `readJson` (400); `validateLoungeSkipBody` (400); pool (503); `skipLoungeItem(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, itemId, { expectedPrice })`. A refusal gives `apiError(status, code)`; success gives 200 `Response.json(value, no-store)`. Doc comment: the codes and that 401/403 come only from the wrapper. | New endpoint (ticket scope) | No |
| `src/app/api/rooms/[id]/music/queue/queue-routes.test.ts` | Mock `skipLoungeItem` in the `@/server/music/lounge` factory (8-11); new `describe("POST skip")` (see Tests). | R5 | No |
| `src/server/music/lounge.unit.test.ts` | Import `skipLoungeItem`. `removeFromLounge` cases for the refund call and the failing write (the fake `db` at 41-48 records the `points_ledger` insert; a throwing variant). Skip stale/own cases with the fake DB are optional; the DB test is the authority. | R5 | No |
| `src/server/music/lounge-skip.db.test.ts` (new) | DB tests for skip and Admin-remove refunds (see Tests). Fixture as `lounge.db.test.ts:38-91` plus points on, a grant, and a controllable `now`. | AC1–AC5 | No |

No file matches a High path: no migration, nothing under `src/server/http/**`, `src/server/identity/**` or
`**/auth*`. `src/server/points/history.ts` needs **no code change**, although the ticket's technical notes list it:
`HISTORY_COLUMNS` never selects `ref` (`history.ts:30-35`) and `actor = 'system'` maps to `actor: null`
(`src/lib/points/history.ts:60`). The DB test asserts both. The "Your track was skipped" label is SIM-198 copy
(Question 5).

## Data model / migration
None. SIM-196 uses SIM-194's sources `music_skip` (negative) and `music_refund` (positive), the column
`music_skip_price`, and the existing key `points_ledger_org_member_source_ref_key (org_id, member_id, source, ref)`.
That key makes (skipper, `music_skip`, item id) and (owner, `music_refund`, item id) at most once. `reason` (1–200,
trimmed) holds the track title (≤ 100, trimmed, `20261208170000_music.sql:34`). The in-memory `LoungeItem` already
has `paid` (SIM-195).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/music/queue/[itemId]/skip` | JSON `{ expectedPrice?: int 0..1000 }`, exact keys; `{}` is valid; no `requestId` (Question 1). `expectedPrice` is the skip price the member saw for another's item; it is ignored for one's own item and for a stale id. | 200 `MusicStateDto & { skipped: boolean }`, `Cache-Control: no-store`. `skipped: true` means this request skipped the item; the state is after the queue advanced. `skipped: false` means the item was no longer the playing head; the state is current and nothing was charged (Question 3). Never the skipper, the refund amount or the owner's balance. | 404 `not_found` (bad uuid, room not visible or in another org), 400 `invalid_request`, 503 `unavailable`; 409 `not_a_lounge`, 422 `not_allowed` (no member row / D86 super-admin), 409 `not_checked_in`, 422 `not_checked_in_here`; then, for another's playing item only: 422 `not_allowed` (points off, OQ-203), 409 `price_changed`, 422 `not_enough_points`. 401/403 come only from `withAuth`. | Any tier (`tier: "user"`), member with an active check-in in this lounge |

`DELETE /api/rooms/[id]/music/queue/[itemId]` (Admin remove) keeps its contract unchanged. The refund is a side
effect after the queue change and does not show in the response.

Doc debt: PRE-15 *Member skip* lists its refusals without `price_changed` (it is only in OQ-200). This is flagged for
the spec, not edited here (the planner writes only this plan).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/music-charge.test.ts › planSkip: own item is free with no refund, points on or off, any expectedPrice` | AC2 |
| `music-charge.test.ts › planSkip: another's item with points off is not_allowed before any price or balance check` | AC4 (OQ-203) |
| `music-charge.test.ts › planSkip: expectedPrice mismatch is price_changed, checked before not_enough_points; null skips the check` | AC4 (OQ-200) |
| `music-charge.test.ts › planSkip: spend == price passes, spend < price is not_enough_points; price 0 needs no balance (spend -5 passes) and still refunds` | AC1, Question 6 |
| `music-charge.test.ts › planSkip: refund = ceil(paid / 2): 0→0, 1→1, 2→1, 3→2, 1000→500` | AC1 (OQ-197) |
| `src/lib/music/lounge.test.ts › dropRefund: pending item → paid; head with now > start → ceil(paid/2); head with now == start → paid; unknown id or paid 0 → null` | AC3 |
| `src/lib/validate/music.test.ts › validateLoungeSkipBody: {} and { expectedPrice: 0 / 1000 } pass; -1, 1001, 1.5, "2", null, an extra key, an array, null body → 400` | Boundary |
| `queue-routes.test.ts › POST skip: no auth is 401 from the wrapper with no service call` | AC5 / R7 |
| `queue-routes.test.ts › POST skip: a non-uuid room or item is 404, bad JSON or body is 400, no pool is 503, all with no service call` | Validation order |
| `queue-routes.test.ts › POST skip: every tier and the D86 super-admin reach the service with scope, sub, access, tier, room, item and { expectedPrice }; 200 is no-store` | Wiring |
| `queue-routes.test.ts › POST skip: service refusals pass through` (404, 409 `not_a_lounge`, 409 `not_checked_in`, 422 `not_checked_in_here`, 422 `not_allowed`, 409 `price_changed`, 422 `not_enough_points`) | AC4 |
| `src/server/music/lounge.unit.test.ts › removeFromLounge: a paid pending item writes one music_refund insert with amount paid; a paid 0 item runs no insert` | AC3 |
| `lounge.unit.test.ts › removeFromLounge: a failing refund write still removes the item, signals once and logs only { event: "lounge_refund_failed" }` | Ticket Risk, no ids in logs |
| `src/server/music/lounge-skip.db.test.ts › another's item: one music_skip of -2 and one music_refund of +1 (paid 1), actor system, ref = item id, next item plays at now` | AC1 |
| `lounge-skip.db.test.ts › paid 3 refunds 2 (rounded up); paid 0 (added while points off) writes only the music_skip row` | AC1 (OQ-197, OQ-200 paid not price) |
| `lounge-skip.db.test.ts › skip price 0: no music_skip row, owner still refunded ceil(paid/2)` | Question 6 default |
| `lounge-skip.db.test.ts › own item: skipped true, no ledger row, points on or off` | AC2 (OQ-198, OQ-203) |
| `lounge-skip.db.test.ts › a stale item id (not the head, already ended by the clock, removed, unknown) is 200 skipped false, queue and ledger unchanged, no signal` | AC2 |
| `lounge-skip.db.test.ts › two parallel skips of one item by two members: one charged, the other 200 skipped false, one refund` | AC2 (room task + key) |
| `lounge-skip.db.test.ts › the same member re-sends the skip: second is 200 skipped false, one music_skip row` | AC2 |
| `lounge-skip.db.test.ts › refusals: not_found, not_a_lounge, not_allowed (D86), not_checked_in, not_checked_in_here, not_allowed (points off), price_changed, not_enough_points — no row, queue unchanged, no signal` | AC4, R7 |
| `lounge-skip.db.test.ts › anonymity: the skip response and the room GET carry no skipper id, sub or name; the owner's history row has actor null, reason = title and no ref` | AC5 (uses `listOwnHistory` and `readMusic`; `JSON.stringify` of each does not contain the skipper's id, sub or display name) |
| `lounge-skip.db.test.ts › another org's scope: 404 not_found, no ledger row, queue unchanged` | AC5 / R6 |
| `lounge-skip.db.test.ts › Admin remove: pending paid item refunded in full, playing head by half, second remove 200 with no second row` | AC3 |
| `lounge-skip.db.test.ts › Admin remove while points are off refunds an item paid earlier` | Question 7 default |
| `lounge-skip.db.test.ts › writeMusicRefunds skips an inactive member and a 0 amount; a repeat key writes nothing; reason is the title (also for a tombstoned track)` | AC3 (deactivated gets nothing), refund-once key |
| `lounge-skip.db.test.ts › spend balance after skip: skipper -2, owner +1; earned totals unchanged` | PTS-12 *Not earnings* (SIM-194 filter), through `readMemberBalance` |

DB fixture notes:
- Points on: `insert into points_settings (org_id, enabled) values ($1, true)`, with the price columns updated per
  test.
- Balance: one `grant` row.
- Paid items: add them through `addToLounge` with points on (SIM-195), so `paid` is real.
- Time: a `deps` whose `now` is a mutable clock. "Playing" needs `now > headStartedAtMs`, and "ended" needs the clock
  moved past the track's 10 s.

## Approach
1. **Pure first.** Write `planSkip` (lib `music-charge.ts`), `dropRefund` (lib `music/lounge.ts`) and
   `validateLoungeSkipBody`, with their unit tests.
2. **`writeMusicRefunds`** in `src/server/points/music-charge.ts`. It is one `insert … select … from unnest(…)`
   statement, so it is atomic without a transaction. It works on the pool or on a transaction client. The
   active-member join gives "deactivated gets nothing" when the row is written. `on conflict do nothing` gives at most
   one refund per item. It never touches `@/server/music/*` (SIM-195 rule: library.ts imports lounge.ts).
3. **`skipLoungeItem`**: all inside `deps.queue.run(keyOf(org, roomId))`.
   1. `now = deps.now()`; `today = workDateUtc7(new Date(now))`.
   2. `n = await normalizeLocked(db, scope, roomId, now, lounge)` **before** the transaction. This is SIM-195's rule.
      SIM-196.1 will make `normalizeLocked` write refunds, and they must not sit in, or roll back with, the charge
      transaction. A head trimmed here (track hidden, adder deactivated) is then stale, so it is never charged.
   3. `head = n.state?.items[0]`.
   4. `withTx(db, async (c) => …)`:
      - `checkInLocked(c, scope, sub, access, tier, roomId, today, "no key update")`. This locks the skipper's row
        `for no key update` first and the room `for share`. It refuses 404, `not_a_lounge`, `not_allowed`,
        `not_checked_in` and `not_checked_in_here`, in that order.
      - `head?.id !== itemId` → `{ kind: "stale" }`. Nothing more is read or locked.
      - `head.memberId === member.id` → `{ kind: "own" }`.
      - Read the prices with `readMusicPrices(c, scope)`. When points are on and `skip > 0`, read the balance with
        `readMemberBalance(c, scope, member.id).spend` under the lock (the `unlock.ts` pattern).
      - Run `planSkip`. A refusal returns a value; the empty transaction commits, and nothing is written.
      - If `charge > 0`: `insertLedgerRow(c, scope, { memberId: member.id, amount: -charge, source: "music_skip",
        ref: itemId, reason: title, actor: sub })`. `title` comes from `n.facts.tracks.get(head.trackId)`.
        `inserted: false` means this skipper already paid for this item. That cannot happen in practice, because
        item ids are UUIDs that never return to the head. In that case write no refund and return `{ kind: "paid" }`,
        so the queue still advances (API consult risk).
      - Otherwise run `writeMusicRefunds(c, scope, [{ memberId: head.memberId, itemId, trackId: head.trackId,
        amount: refund }])` and return `{ kind: "paid" }`.
   5. After `await withTx`, with **no await** (OQ-194 a):
      - A refusal is returned as is.
      - `stale` → `{ ...dtoOf(roomId, n.state, n.facts, now), skipped: false }`.
      - `own` and `paid` → `e = removeItem(n.state, itemId, now)`, then `lounge.set(org, roomId, e.next)` and
        `signalRoomLocal(org, roomId, "music")` (data-free). Return
        `{ ...dtoOf(roomId, e.next, n.facts, now), skipped: true }`.

      Use the same `now` from step 1 for the head check and `removeItem` (architect R-e). Time passing during the
      transaction then cannot charge for an item that ended on its own. Nothing writes the store outside the room
      task, so `n.state` is still the stored state.
   6. Logs: none on success. A throw in the transaction rolls back, and the route's 500 path applies with nothing
      written and the queue unchanged.
4. **Admin remove refunds** (`removeFromLounge`):
   1. Compute `r = dropRefund(n.state, itemId, now)` before `removeItem`.
   2. Change memory and signal as today.
   3. Then `await writeMusicRefunds(db, scope, [r])` in try/catch (architect R-c: memory first, so a failed write can
      never wedge a read). A failure logs `{ event: "lounge_refund_failed" }` and the refund is lost (ticket Risk).
   4. Items of a deactivated adder are already trimmed by `normalizeLocked`. The writer's active join is the backstop.
   5. The upload price is never refunded: `paid` is the queue price only (SIM-195 A5).
5. **Route** as in Files.
6. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and
   `pnpm test:db` against the local compose DB with SIM-194's migration applied.

Rules:
- **R1**: `planSkip`, `dropRefund` and the validator are pure lib. The new route is the only entry into
  `skipLoungeItem`. Server files keep `import "server-only"`.
- **R6**:
  - Every query goes through `orgQuery` with `scope`.
  - The charged member id comes from the verified sub (`checkInLocked`), never from the body.
  - The refunded member id comes from the in-memory item, which was written under the same org key.
  - The writer's joins are org-scoped.
  - Another org's room is 404 through `visibleRoomSql` and the org-keyed store.
- **R7**:
  - Every service refusal is 409/422/404 and comes before any write. The stale case is 200.
  - Inside the transaction, nothing is inserted before the last refusal.
  - No 401/403 comes from the service.
- **R3**: no new env. Logs carry event names only. The PRE-15 rule "no member id plus track pair in logs" holds.
- **R4**: the other drop paths and day end are out of this slice. Admin remove keeps its response.
- **R5**: unit and DB tests as listed.
- **Anonymity**:
  - There is no `skippedBy` field in `LoungeState` or `LoungeItemDto`.
  - The signal carries no data.
  - The refund row has actor `system`. History never selects `ref`.

## Specialist input used
- Architect R-b (one set-based refund writer, active join, title from `music_tracks`, ref = item id, actor `system`):
  **adopted**. It lives in SIM-195's `src/server/points/music-charge.ts`, not in `ledger.ts`, so the points layer
  keeps one music module.
- Architect R-c (drop path: plan → memory and signal → awaited refund with catch): **adopted** for Admin remove.
- Architect R-e (skip flow, same `now`, normalize before the transaction, no await after commit): **adopted**.
- Architect R-f (lock order skipper → room → ledger, owner FK `for key share`, no advisory lock): **adopted** and
  written into the lounge.ts comment.
- Architect R-g / caller (split): **adopted**. This plan is part 1; part 2 is the proposed SIM-196.1.
- Architect R-a and R-d (`settleSplit`, `normalizeLocked` trim split, async `syncLounges` / `clearLoungeLocked` /
  `setLoungeMark`, signature churn): **moved to SIM-196.1**.
- Architect "playing edge" (`now > headStartedAtMs`): **adopted** for drop refunds (`dropRefund`). A skip always
  refunds half (OQ-198 "whatever the position"). Question 9.
- Architect finding 3 (history.ts needs no code change): **adopted**. Only tests are added. This deviates from the
  ticket's technical note, as justified in Files.
- API consult rec. 1 (path, `withAuth` tier user, uuid 404): **adopted**.
- API consult rec. 2 (no `requestId`, optional `expectedPrice`, `{}` valid, exact keys): **adopted** (Questions 1, 2).
- API consult rec. 3 and 5 (order: check-in refusals → stale 200 → own → points off → `price_changed` →
  `not_enough_points`): **adopted**.
- API consult rec. 6 "no flag in the response": **not adopted by default**. The frontend asks for one, and
  `skipped` is about the caller's own request, so it leaks nothing (Question 3).
- API consult rec. 6 "balance in the response only if SIM-195 does": SIM-195's default returns none, so **none here**.
- API consult rec. 7–9 (anonymity, R6 404 test, R7): **adopted** as AC5 tests.
- API consult risk "key conflict = already paid, still advance": **adopted** as the defensive branch (step 3.4).
- API consult risk "head disappears in `normalizeLocked` → stale, no charge": **adopted** (step 3.2).
- API consult open question 3 (`price_changed` owner): SIM-195 adds it to `API_ERROR_CODES` and the copy. SIM-196
  adds no code.

## Assumptions
- **A1. From SIM-194** (plan `/tmp/claude-0/s/530852725506/scratchpad/SIM-194-plan.md`, not merged):
  - the ledger sources `music_skip` (negative) and `music_refund` (positive) are allowed by
    `points_ledger_source_check` / `points_ledger_sign_check`;
  - the column `points_settings.music_skip_price` exists (integer, default 2, 0–1000);
  - `src/lib/points/sources.ts` exports `NOT_EARNED_SOURCES` (spend sources plus `music_refund`), and `balance.ts`
    uses it through `NOT_EARNED_SQL`, so the skip and refund rows change the spend balance only;
  - music rows are not reversible (`isNotReversible`).

  SIM-196 adds no migration and relies on those names exactly.
- **A2. From SIM-195** (plan `/tmp/claude-0/s/530852725506/scratchpad/SIM-195-plan.md`, not merged):
  - `LoungeItem.paid: number` holds the queue price paid (0 when free or points off), kept whole by `settle`, `trim`
    and `removeItem`. Item ids are `randomUUID()`.
  - `src/lib/points/music-charge.ts` exists (it gains `planSkip`).
  - `src/server/points/music-charge.ts` exists with `readMusicPrices(db, scope)` → `{ enabled, upload, queue }`
    (it gains `skip`). No row means `enabled: false`.
  - `refundQueueCharge` stays as SIM-195 wrote it. Folding it into `writeMusicRefunds` is a possible follow-up, not
    done here (R4).
  - `checkInLocked` takes a `memberLock: "share" | "no key update"` argument (skip passes `"no key update"`) and an
    optional `afterRoom` hook (skip passes none).
  - `normalizeLocked` is called **before** the charge transaction in add, and skip does the same.
  - `price_changed` is in `API_ERROR_CODES` and `src/ui/copy/api.ts`. `LoungeRefusal` includes `price_changed` 409 and
    `not_enough_points` 422.
  - The SIM-195 response shapes stay unchanged (no balance in the response).

  If SIM-195 lands with different names, the implementer adapts and records the change in impl-log. The
  implementer starts after SIM-194 and SIM-195 are merged (rebase `ticket/SIM-196` on them); this worktree has
  neither.
- **A3.** The D86 super-admin is refused `not_allowed` (no member row). An Admin or Manager who is a member checked in
  to the lounge **may** call skip (PRE-15: "a member of any tier"). PTS-12's "An Admin removes instead of skipping" is
  read as UI guidance (SIM-198 shows Remove to Admins), not as an API refusal.
- **A4.** Rows written by a skip:
  - the `music_skip` row: `reason` = track title (OQ-202 "Skipped a track", title), actor = skipper sub;
  - the `music_refund` row: `reason` = track title, actor `system`.

  The history label text is SIM-194's static `music_refund` label ("Track refund") plus `reason` (Question 5).
- **A5.** "Playing" for drop refunds means `items[0]` with `now > headStartedAtMs`. A head promoted in the same
  millisecond counts as not started (full refund).
- **A6.** Admin remove of the playing item is "cut short": half back. This holds whatever the position in the track,
  just as a skip does.
- **A7. Accepted risks** (D183, ticket):
  - A crash between the skip commit and the store write leaves the skipper charged, the owner refunded and the item
    in memory. A restart loses the queue anyway, so no item is ever "double skipped".
  - A failed refund write on Admin remove is logged without ids and lost.
- **A8. Hotspots.** No ticket on the board is IN_PROGRESS, REVIEW or DONE. In this batch:
  - SIM-195 edits `src/server/music/lounge.ts`, `src/lib/music/lounge.ts`, both `music-charge.ts` files,
    `queue-routes.test.ts` and `lounge.unit.test.ts` before this ticket (a rebase is expected);
  - SIM-197 may switch `readMusicPrices` to `readPointsSettings`; whichever lands second keeps the `skip` field;
  - SIM-196.1 edits `lounge.ts` after this ticket.

## Blocking questions
None block the plan (Status READY, Gate none). These are questions for the batch approval round. The plan follows each
default if Ming approves without comment.

1. **`requestId` in the skip body.** (a) None: the item id, the (skipper, `music_skip`, item id) key and the stale 200
   already make a re-send harmless (OQ-199). (b) A required `requestId` like add/upload (D168), unused as a key.
   **Default: (a).**
2. **`expectedPrice` on skip.** OQ-200 says the skip carries the price the member saw. (a) Optional integer 0–1000;
   when present and different from the current skip price → 409 `price_changed`; ignored for one's own item, for a
   stale id and when points are off. (b) Required whenever points are on. **Default: (a)**, which matches SIM-195's
   add.
3. **Response: `skipped` flag vs state diff.** (a) `MusicStateDto & { skipped: boolean }`, requested by the frontend
   for SIM-198's "skipped" vs "already moved on" message. It names nobody. (b) The plain `MusicStateDto`; the client
   compares heads (API consult). **Default: (a).**
4. **Own-item detection in the panel.** (a) No new field: SIM-198 compares `addedBy.memberId` (already in
   `LoungeItemDto`, `src/lib/music/types.ts:73-80`) with the caller's member id, which the check-in view already
   loads (`ChatMe.memberId`, `src/ui/checkin/chat-api.ts:16`). (b) Add `mine: boolean` to `LoungeItemDto`. This needs
   the caller's member id in every room music read: one more query per `readMusic`, and `dtoOf` stops being
   caller-independent. **Default: (a).**
5. **Refund label.** One `music_refund` source covers skip refunds (half) and drop refunds (full). PTS-12 wants "Your
   track was skipped" + title. (a) A generic label, "Track refund: <title>" (SIM-194 label + `reason` = title). (b)
   Prefix `reason` (e.g. `Skipped: <title>`). This is fragile, and the title may be cut at the 200-character limit
   (the title is at most 100 characters, so it fits). (c) A fifth source `music_skip_refund`, which needs a new
   migration (High path). **Default: (a).** This changes the OQ-201/OQ-202 wording, so Ming confirms.
6. **Skip price 0.** Another member's item is skipped for free: no `music_skip` row, but the owner still gets
   ceil(paid / 2). **Default: yes, refund.** Decision 4 is about the owner, and the paid queue item was cut short.
7. **Refunds while points are off.** An item paid while points were on and later removed after points were turned off.
   **Default: refund anyway.** It returns a real earlier charge. The skip of another's item is refused while off
   (OQ-203).
8. **Deadlock exposure with identity sync.** `src/server/identity/sync.ts:124` locks every member row of the org
   `for update` in an unspecified order. A skip holds the skipper's row and takes the owner's FK `for key share`, so
   Postgres may abort one side. The skip transaction is atomic: the result is a 500 with nothing written and the
   queue unchanged, and a retry charges once. Grants and kudos have the same exposure. **Default: accept.**
   Alternative: order sync's locks by id in a separate ticket.
9. **"Playing" edge on drop refunds.** A head promoted in the same millisecond as an Admin remove counts as not
   started (full refund), not cut short. **Default: `now > headStartedAtMs` is playing.**
10. **Admin pairing of skip and refund rows.** An Admin viewing two members' histories (PTS-05, one member at a time)
    sees "Skipped a track: X" and "Track refund: X" with the same title and second-level timestamps, and could pair
    them. OQ-202 accepted a DB-level join, not this. (a) Accept (OQ-202 default as written). (b) Leave `reason` null
    on the `music_skip` row (the skipper loses the title in their history). (c) Hide `music_skip` rows from the Admin
    member view (OQ-202's alternative; a SIM-198 / history change). **Default: (a).**
11. **(SIM-196.1) Room delete.** It is not in the OQ-195 list. **Default: refund like disable** (pending full, playing
    half).
12. **(SIM-196.1) The item playing at midnight on day end.** OQ-195 lists day end under "before it starts → full".
    **Default: half** (it was cut short). Items that ended before midnight count as played (ticket).
13. **The split itself.** (a) SIM-196 as planned here, plus a new SIM-196.1 for the rest. (b) One ticket (about 2×
    the diff, one review cycle at risk). **Default: (a).**

## Split proposal
The ticket is larger than one implement/review cycle. The architect's estimate is one new route, seven call-site
signature changes across four files, a lib split, a refund writer, and DB tests for every drop path. The total is
well over 400 changed lines.

- **SIM-196 (this plan): Lounge member skip, refund writer and Admin-remove refunds.**
  - About 240 production lines: lounge.ts ~110, the server music-charge additions ~45, lib ~45, the route ~35, the
    validator ~15.
  - About 500 test lines.
  - Covers ticket AC1, AC2, AC5 and the Admin-remove part of AC3.
  - SIM-198 depends only on this part.

### Proposed SIM-196.1: Lounge refunds on drop paths and day end
| Field | Value |
|---|---|
| Priority / Size | P3 / M |
| Areas | api, architecture |
| Depends on | SIM-196 |
| Gate | none (no migration, no High path) |

**Goal.** Paid queue items that leave the lounge without a member skip or an Admin remove are refunded per OQ-195 /
OQ-196: in full when they had not started, by half when cut short, and nothing for a deactivated member.

**Scope.**
- `src/lib/music/lounge.ts`:
  - add `settleSplit(s, now) → { next, played[], cut: LoungeItem | null, dropped[] }`, and keep `settle()` as a thin
    wrapper around it;
  - on an earlier work date, use the cutoff `endOfWorkDate(s.workDate)` (UTC+7 midnight): items with
    `start + duration ≤ cutoff` are played, the item playing at the cutoff is `cut`, the rest are `dropped`;
  - add `refundsOf(cut, dropped)`: `ceil(paid/2)` for the cut item, `paid` for the dropped ones, amounts of 0 left
    out.
- `normalizeLocked` (`src/server/music/lounge.ts:136-159`):
  - use `settleSplit`; on a date roll, refund the cut and dropped items;
  - split the trim predicate (:152) in two:
    - track gone and adder active → refund, using `dropRefund` (half for the playing head, else full);
    - adder inactive → no refund;
  - order: plan → memory and signal → `await writeMusicRefunds` in try/catch, logging
    `{ event: "lounge_refund_failed" }`.
- `syncLounges(db, scope, trackId)` (:485-505): the body becomes `normalizeLocked` (the hidden or deleted track is
  already committed, so the backstop trims and refunds it). Callers: `library.ts:358`, `:442`.
- `clearLoungeLocked(db, scope, room, now, lounge): Promise<void>`:
  - `settleSplit` first: a stale date uses the day-end rules; otherwise the head gets half and the rest full;
  - then delete, signal and refund;
  - `clearLounge`, `stopRoomMusic`, `dropJukebox` and `setLoungeMark` take `(db, scope, …)`;
  - `setLoungeMark(false)` (`playback.ts:250`) calls `clearLoungeLocked` instead of `lounge.delete`;
  - callers to update: `lounge.ts:171`, `playback.ts:123/185/198/250`, `rooms.ts:215/345` and `disable.ts:213`.
- Update the tests the signature changes break: `lounge.unit.test.ts:252-294`, `playback.unit.test.ts:106-128` and
  the `rooms.test.ts` mock (:15).

**Acceptance criteria.**
- [ ] Hiding or deleting a track (the uploader's own delete included) refunds every other member's pending paid item
      of it in full and the playing one by half.
- [ ] Disabling the room, clearing the lounge mark or deleting the room (Question 11) refunds pending paid items in full
      and the playing one by half.
- [ ] A deactivated member's dropped items get no refund, on every path.
- [ ] On the first lounge read or write of a new UTC+7 work date, the stale items are refunded once, before they are
      dropped:
      - items that ended before midnight count as played (no refund);
      - the item playing at midnight gets half (Question 12);
      - the rest get their full `paid`.

      A second read writes nothing.
- [ ] A refund write failure never blocks the read or the drop. It is logged as `{ event: "lounge_refund_failed" }`
      with no ids.
- [ ] Refunds are written while points are off too (Question 7). The upload price is never refunded. A restart refunds
      nothing (OQ-196).

**Tests.**
- Unit: `settleSplit` midnight edges (an item ending exactly at the cutoff counts as played; an item starting exactly at
  it is dropped) and `refundsOf`.
- DB: each drop path (hide, delete, disable, unmark, room delete, deactivation, day end), refund-once on a repeat read,
  and a failing write that is logged and the queue still cleared.

**Risks.**
- `syncLounges` and `clearLoungeLocked` become async DB writers inside room tasks. All callers already run after their
  commit, and no room task holds a DB transaction while it awaits another task (architect R-d).
- Day-end refunds depend on the lounge being read before a restart (accepted, OQ-196).
