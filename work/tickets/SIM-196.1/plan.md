Status: READY

# Plan — SIM-196.1: Lounge refunds on drop paths and day end

## Scope summary
Sources this ticket implements (quoted):

- **PTS-12 *Refund to the skipped owner*** (`docs/spec-v1.md:2450-2452`): "Refunds for paid items that leave the
  queue without a member skip (Admin remove, track hidden or deleted, deactivation, room disabled or unmarked, day end,
  restart) are OQ-195 and OQ-196." Admin remove shipped in SIM-196. This ticket covers the rest.
- **OQ-195** (`spec:3310-3318`, answered by D183 with its default): "an item that leaves the queue before it starts
  gets back the full queue price paid, as a refund row with actor `system`, for: Admin remove of a pending item, the
  track hidden or deleted (D177, including the uploader's own delete dropping other members' items, OQ-181), the room
  disabled or the lounge mark cleared, and the UTC+7 day-end clear (OQ-196). An item cut short while playing by an
  Admin remove, a hide or delete, a disable or an unmark gets 50% back, as a skip. A deactivated member's dropped items
  get nothing […]. The upload price is never refunded."
- **OQ-196** (`spec:3319-3322`, D183 default): "the day-end refunds are written by the first read or write of that
  lounge on a new work date, from the stale items still in memory, before they are dropped; a restart loses paid
  pending items with no refund".
- **OQ-197** (`spec:3327-3329`): "50% of the queue price paid for that item only […], rounded **up**".
- **OQ-194 (a)** (`spec:3302`, D183): "commit, then change the queue with no await in between; the per-member key of
  OQ-199 makes a re-sent or repeated refund harmless".
- **PRE-15** (`spec:1956`): "Unmarking stops playback and empties the queue." `spec:2014-2018`: "a deactivated
  member's pending items leave the queue; the queue empties at the UTC+7 day end (a queue of an earlier work date
  counts as empty when read, no job). […] Refunds for paid items that leave this way are OQ-195 (PTS-12)."
- **D183** (`work/decisions.md:190`): "full queue-price refund when a paid item leaves before it starts (Admin remove,
  track hidden or deleted, room disabled or unmarked, day end), 50% when cut short while playing, none for a
  deactivated member, upload price never refunded; day-end refunds on the first lounge read or write of the new work
  date; a server restart loses paid pending items with no refund".
- **SIM-196 batch answers** (`work/tickets/SIM-196/plan.md:333-336`, Ming "theo mặc định"): Question 11, room delete
  refunds like disable. Question 12, the item playing at midnight gets half. Question 7 (`:318-320`): refunds are
  written while points are off. Question 9 (`:326-327`): "playing" means `now > headStartedAtMs`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Hiding or deleting a track (the uploader's own delete included) refunds every pending paid item of it in full and the playing one by half | `lounge-drop.db.test.ts` › "hide: pending item full, playing head half, other tracks untouched" and "delete (uploader's own): other members' items and the uploader's own item refunded" |
| 2 | Disabling the room, clearing the lounge mark or deleting the room refunds pending paid items in full and the playing one by half | `lounge-drop.db.test.ts` › "disable", "unmark", "room delete" (each through `disableRoom` / `updateRoom` / `deleteRoom`), plus "not-a-lounge and disabled read backstops refund" |
| 3 | A deactivated member's dropped items get no refund, on every path | `lounge-drop.db.test.ts` › "deactivated owner: no row on hide, clear and day end" and "deactivated adder trimmed by the read backstop: no row" |
| 4 | On the first lounge read or write of a new UTC+7 work date the stale items are refunded once, before they are dropped: ended before midnight → nothing; playing at midnight → half; the rest → full `paid`. A second read writes nothing | `lounge.test.ts` › `settleSplit` cases; `lounge-drop.db.test.ts` › "day end via GET", "day end via add (F1)", "second read issues no ledger insert", "item already refunded hits day end: nothing written" |
| 5 | A refund write failure never blocks the read or the drop; it is logged as `{ event: "lounge_refund_failed" }` with no ids | `lounge-drop.db.test.ts` › "failing refund write: same result, queue cleared, one bare log line" (for GET day end, disable, unmark, room delete, hide) |
| 6 | Refunds are written while points are off; the upload price is never refunded; a restart refunds nothing | `lounge-drop.db.test.ts` › "points off: drop still refunds", "uploaded item: refund = queue price only", "fresh store (restart): read writes nothing" |

All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI.

## Ming verification after merge
None. Every criterion is covered by unit or DB tests.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/work-date.ts` | Add `endOfWorkDate(workDate: string): number`: the UTC ms of the next UTC+7 midnight after the work date (`Date.parse(wd+"T00:00:00Z") - 7h + 24h`). Throws `RangeError` on a malformed date, like its siblings | Day-end cutoff. The function does not exist yet (architect F8) | no |
| `src/lib/music/lounge.ts` | Add `LoungeRefund` type, `refundAmount`, `settleSplit`, `refundsOf`, `exitRefunds`. `settle` becomes a wrapper. `dropRefund` (`:109-118`) uses `refundAmount` with the same behaviour | All amount rules live in lib (R1); one amount function | no |
| `src/server/music/lounge.ts` | Private `writeDropRefunds`. Rework `normalizeLocked` (`:153-176`), `readLoungeLocked` disabled branch (`:187-190`), `clearLoungeLocked` / `clearLounge` (`:195-212`), the add path's post-commit settle (`:403-424`) and `syncLounges` (`:686-706`) | Drop and day-end refunds, F1, F3 | no |
| `src/server/music/playback.ts` | `readMusic` non-lounge clear (`:123`). New signatures for `stopRoomMusic` (`:179-186`), `dropJukebox` (`:189-200`) and `setLoungeMark` (`:236-254`) | Clear paths refund (F2, F3) | no |
| `src/server/music/library.ts` | `:459` and `:543` become `syncLounges(db, scope, id)` | New signature | no |
| `src/server/rooms/rooms.ts` | `:215` becomes `setLoungeMark(db, scope, id, markTo)`; `:345` becomes `dropJukebox(db, scope, id)` | New signature | no |
| `src/server/rooms/disable.ts` | `:213` becomes `stopRoomMusic(db, scope, id)` | New signature | no |
| `src/lib/music/lounge.test.ts` | New `settleSplit`, `refundsOf`, `exitRefunds`, `refundAmount` tests | R5 | no |
| `src/lib/presence/work-date.test.ts` | `endOfWorkDate` tests | R5 | no |
| `src/server/music/lounge.unit.test.ts` | Update `clears` (`:288-306`) and `syncLounges` (`:308-333`) to the new signatures. In the sync test, mark T2 `hidden: true` in the fake `tracks`, because sync now reads facts | Signature changes | no |
| `src/server/music/playback.unit.test.ts` | Update `dropJukebox` (`:101`) and `setLoungeMark` (`:110`, `:117`, `:128`) calls. Add a test that `setLoungeMark(false)` with a non-empty queue signals exactly once | Signature changes; F2 | no |
| `src/server/music/playback.db.test.ts` | `:176` becomes `dropJukebox(pool, f.scope, f.roomId, d)` (adapt to the fixture's names) | Signature change (F3) | no |
| `src/server/rooms/rooms.test.ts` | Mock at `:14-15`; assertions `:234`, `:248` become `(expect.anything(), scope, RID, bool)` | Signature change | no |
| `src/server/music/lounge-drop.db.test.ts` | **New.** DB tests for every drop path. Fixture copied from `lounge-skip.db.test.ts:20-160` | AC1-AC6 | no |

No High path is touched (`.claude/loop.config.md` → High paths). The Gate stays none.

## Data model / migration
None. The existing ledger key `points_ledger_org_member_source_ref_key (org_id, member_id, source, ref)` and source
`music_refund` (SIM-194/196) are reused.

## API contract
None. No route, request, response or status code changes. `GET /api/rooms/{id}/music` may now write `music_refund`
ledger rows on a work-date roll or a backstop clear. Its response is unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `work-date.test.ts` › "endOfWorkDate: 2026-12-08 → 2026-12-08T17:00:00Z; workDateUtc7(end-1) is the same date, workDateUtc7(end) the next; malformed throws" | cutoff (UTC vs UTC+7 domain focus) |
| `lounge.test.ts` › "settleSplit same date: identical to settle (same object when nothing ended), cut null, dropped []" | `settle` stays a thin wrapper; `state !== cur` identity relied on at server `:173` |
| `lounge.test.ts` › "settleSplit stale: item ending exactly at the cutoff is played; item starting exactly at the cutoff is dropped; item spanning it is cut" | AC4 edges (±1 ms around the cutoff) |
| `lounge.test.ts` › "settleSplit stale several days old: cutoff is the end of s.workDate, not now" | multi-day stale queue |
| `lounge.test.ts` › "settleSplit backwards clock (s.workDate after today): cutoff = now, nothing counted played that had not ended" | `min(cutoff, now)` |
| `lounge.test.ts` › "settleSplit stale with head started at or after the cutoff: head dropped (full), cut null" | Question 9 strictness |
| `lounge.test.ts` › "refundsOf: cut ceil(paid/2), dropped paid, paid 0 left out; paid 1 cut → 1; paid 3 cut → 2" | OQ-197 rounding |
| `lounge.test.ts` › "exitRefunds: playing head (now > start) half, head with now == start full, others full, unselected none, undefined state []" | same-day drop amounts |
| `lounge.test.ts` › "dropRefund, exitRefunds and refundsOf agree for the same head and pending item" | one amount rule (API consult rec. 6) |
| `playback.unit.test.ts` › "setLoungeMark(false) with a queued item clears it and signals exactly once" | F2 |
| `lounge-drop.db.test.ts` › "hide: pending item full, playing head half, other tracks untouched" | AC1 |
| `lounge-drop.db.test.ts` › "delete (uploader's own): other members' items and the uploader's own item refunded" | AC1, Assumption A1 |
| `lounge-drop.db.test.ts` › "disable via disableRoom: pending full, playing half; repeat disable writes nothing" | AC2 |
| `lounge-drop.db.test.ts` › "unmark via updateRoom: pending full, playing half, one music signal" | AC2, F2 |
| `lounge-drop.db.test.ts` › "room delete via deleteRoom: pending full, playing half" | AC2, Question 11 |
| `lounge-drop.db.test.ts` › "not-a-lounge and disabled read backstops refund (readMusic)" | F3 (`playback.ts:123`, `lounge.ts:188`) |
| `lounge-drop.db.test.ts` › "deactivated owner: no row on hide, clear and day end" | AC3 |
| `lounge-drop.db.test.ts` › "deactivated adder trimmed by the read backstop: no row, item gone" | AC3 (writer join, F6) |
| `lounge-drop.db.test.ts` › "day end via GET: ended-before-midnight nothing, playing-at-midnight half, rest full, one signal, key gone" | AC4 |
| `lounge-drop.db.test.ts` › "second read issues no ledger insert" (spy db counts `insert into points_ledger`) | AC4 memory guard (architect rec. 8) |
| `lounge-drop.db.test.ts` › "item already refunded hits day end: nothing written" (pre-write the item's `music_refund` with `writeMusicRefunds`) | AC4 key guard (F5) |
| `lounge-drop.db.test.ts` › "day end via add (F1): stale queue in store, add with the clock past midnight after the normalize, stale items refunded, new item queued" | F1 |
| `lounge-drop.db.test.ts` › "skip then hide of the same item: one music_refund row (the skip's half)" | first-writer-wins key (API rec. 9) |
| `lounge-drop.db.test.ts` › "failing refund write: same result, queue cleared, one bare log line" (db wrapper rejects `insert into points_ledger`; GET day end, `disableRoom`, `updateRoom` unmark, `deleteRoom`, `setTrackHidden`; console.error spy sees exactly `{"event":"lounge_refund_failed"}`) | AC5, R7 |
| `lounge-drop.db.test.ts` › "points off: drop still refunds" | AC6, Question 7 |
| `lounge-drop.db.test.ts` › "uploaded item: refund = queue price only" (item `paid` = queue price, upload row untouched) | AC6 |
| `lounge-drop.db.test.ts` › "fresh store (restart): read writes nothing" | AC6, OQ-196 |
| `lounge-drop.db.test.ts` › "other org's lounge untouched by hide in this org" | R6 |

## Approach
1. **`endOfWorkDate`** in `src/lib/presence/work-date.ts`. It reuses `OFFSET_MS` and `DAY_MS` and validates
   `^\d{4}-\d{2}-\d{2}$` and NaN.
2. **Lib amounts** (`src/lib/music/lounge.ts`, pure, R1):
   - `export type LoungeRefund = { item: LoungeItem; amount: number }`.
   - `refundAmount(item, playing) = item.paid <= 0 ? 0 : playing ? Math.ceil(item.paid / 2) : item.paid`. This is the
     only place with the amount rule. Rewrite `dropRefund` with it (behaviour and existing tests unchanged).
   - `settleSplit(s, now): { next; played: LoungeItem[]; cut: LoungeItem | null; dropped: LoungeItem[] }`:
     - undefined → all empty;
     - same work date → today's `settle` loop, `played` = ended items, `cut` null, `dropped` [], `next` the identical
       object when nothing ended;
     - other work date → `cutoff = Math.min(endOfWorkDate(s.workDate), now)`. Walk from `headStartedAtMs`:
       `start + dur <= cutoff` is played; then if `start < cutoff` that item is `cut`; every later item is `dropped`.
       `next` is undefined.
   - `settle(s, now)` returns `settleSplit(s, now).next`.
   - `refundsOf(cut, dropped)`: `refundAmount(cut, true)`, `refundAmount(d, false)`, zero amounts left out.
   - `exitRefunds(s, drop, now)`: for each item `drop` selects, `refundAmount(item, i === 0 && now > s.headStartedAtMs)`,
     zero amounts left out. `[]` for undefined.
3. **Server writer** (`src/server/music/lounge.ts`), private
   `async function writeDropRefunds(db: Query, scope, list: LoungeRefund[]): Promise<void>`:
   - return at once when the list is empty (no query);
   - de-duplicate by item id;
   - map to `MusicRefund` `{ memberId, itemId, trackId, amount }`;
   - `try { await writeMusicRefunds(...) } catch { console.error(JSON.stringify({ event: "lounge_refund_failed" })) }`.
     Never throws, logs no ids and no error object (pg text can carry values). It never checks `enabled` (Question 7),
     and the writer's `status = 'active'` join is the single deactivated-member rule (F6).
4. **Order rule: refund write → memory change → signal** on every new path inside a room task (`normalizeLocked`,
   `clearLoungeLocked`). This follows the spec's "before they are dropped" (OQ-196) and D183's "DB, then memory". The
   planned `next` is applied after the await without re-settling (the room task serialises every lounge write for the
   key). The one exception is the add path (step 6), where OQ-194 (a) forbids an await between the commit and the
   store write.
5. **`normalizeLocked`** (`:153-176`):
   - `const sp = settleSplit(cur, now)`, `rolled` as today, `let state = sp.next`,
     `const refunds = refundsOf(sp.cut, sp.dropped)`;
   - if `state`, run `factsOf`. The trim predicate stays one rule:
     `drop = (i) => !facts.tracks.has(i.trackId) || !facts.names.has(i.memberId)`. Run
     `refunds.push(...exitRefunds(state, drop, now))` on the pre-trim state (so the head's half is computed before
     `trim` resets `headStartedAtMs`), then `trim`;
   - `await writeDropRefunds(db, scope, refunds)`, then `lounge.set` when changed, then signal on `rolled || trimmed`
     as today.

   A roll leaves `state` undefined, so roll refunds and trim refunds never cover the same item. A `factsOf` failure
   still throws before any change, as today.
6. **F1, add path** (`:401-424`): replace `settle(lounge.get(org, roomId), now2)` with `settleSplit(...)` and use
   `.next` as `cur`. Only on the success branch, after `lounge.set(final.next)` and the signal, run
   `await writeDropRefunds(db, scope, refundsOf(sp.cut, sp.dropped))`, then build the response. The replay and
   `!final.ok` branches do not change memory, so the next read's `normalizeLocked` refunds the stale items there. The
   response is unchanged.
7. **`clearLoungeLocked(db, scope, room, now, lounge = getLounge(), opts = { signal: true }): Promise<boolean>`**:
   - `cur = lounge.get`; if none return false;
   - `sp = settleSplit(cur, now)`;
     `list = [...refundsOf(sp.cut, sp.dropped), ...exitRefunds(sp.next, () => true, now)]`. A stale date gets the
     day-end rules; the same date gets the playing head half and the rest full;
   - `await writeDropRefunds(db, scope, list)`, `lounge.delete`, `if (opts.signal) signalRoomLocal(...)`, return true.

   It never calls `deps.queue.run`, so nothing nests a run (architect F7).
   `clearLounge(db, scope, room, deps, lounge)` runs it inside the room task with `deps.now()`.
8. **Callers** (all post-commit or read-time; the auth wrapper has already answered, so R7 holds):
   - `readLoungeLocked` disabled branch (`:188`): `await clearLoungeLocked(db, scope, roomId, now, lounge)`;
   - `readMusic` (`playback.ts:123`): `await clearLoungeLocked(db, scope, roomId, now, lounge)`;
   - `stopRoomMusic(db, scope, room, deps, lounge)` → `stopJukebox(scope.orgId, …)` then
     `clearLounge(db, scope, room, deps, lounge)`;
   - `dropJukebox(db, scope, room, deps, lounge)`: the jukebox part as today, then
     `await clearLoungeLocked(db, scope, room, deps.now(), lounge)`. The existing double signal stays as it is;
   - `setLoungeMark(db, scope, room, to, deps, lounge)`: on `false`,
     `await clearLoungeLocked(db, scope, room, deps.now(), lounge, { signal: false })`. The single unconditional
     signal at `:252` stays, so there is exactly one `music` signal (F2);
   - `disable.ts:213`, `rooms.ts:215`, `rooms.ts:345`, `library.ts:459`, `library.ts:543` take the new signatures.
9. **`syncLounges(db, scope, trackId, deps, lounge)`**: per room of the org, inside the room task, skip the room
   unless its stored state holds `trackId`; otherwise `await normalizeLocked(db, scope, roomId, deps.now(), lounge)`.
   The committed hide or delete makes `factsOf` drop the track, so the trim refunds it. The per-room
   try/catch → `lounge_sync_failed` stays.
10. **R7 / never throw.** Every refund write goes through `writeDropRefunds`, which catches. `settleSplit`,
    `refundsOf` and `exitRefunds` are pure. The new post-commit code adds no DB read (only `syncLounges` reads, and it
    has its own catch), so a committed disable, unmark, delete or hide can never turn into a 500, and no 401/403 or
    domain code is added.
11. **R6.** Every write is `orgQuery` with `scope`; only keys of `scope.orgId` are touched.

    R1: lib holds the rules, server maps and writes (`pnpm check:layers`).

    No log carries ids (PRE-15 *Queue storage*).

## Specialist input used
- **Architect F1 (add-path midnight drop), adopted** (step 6). The refund comes after the store write because
  OQ-194 (a) forbids an await between commit and memory.
- **Architect F2 / API rec. 4 (one signal), adopted** with an `opts.signal` flag on `clearLoungeLocked` (step 8).
- **Architect F3 / API finding 1 (missing callers `lounge.ts:188`, `playback.ts:123`; `playback.db.test.ts:176`),
  adopted.** Both backstops refund with the same rules as disable or unmark: OQ-195 names "the room disabled or the
  lounge mark cleared" without limiting it to the write path. Also `playback.unit.test.ts:101`.
- **Architect F4 / rec. 3 (ordering), adopted as write-first.** CLAUDE.md says "If a ticket and the spec disagree,
  the spec wins; flag the conflict." OQ-196 says "before they are dropped" and D183 says commit, then memory. The
  ticket's "memory and signal → refund" is superseded (flagged here). A crash after the write and before the memory
  change loses nothing extra, because a restart empties the queue anyway.
- **Architect F5 / API finding 2 (two guards: memory, ledger key), adopted.** Both are tested separately.
- **Architect F6 / API finding 3 (deactivated rule already in the writer), adopted.** The ticket's split of the trim
  predicate into "refund" and "no refund" branches is dropped. AC3 is pinned by DB tests.
- **Architect F7 (no nested `queue.run`), adopted** as a constraint in step 7.
- **Architect F8 / API (`endOfWorkDate` missing, stale lines), adopted** (step 1; current lines used throughout).
- **Architect rec. 2 (`min(cutoff, now)`, strict `start < cutoff`), adopted.**
- **Shared amount helper (API rec. 6, architect rec. 1), adopted** as `refundAmount`, used by `dropRefund`,
  `refundsOf` and `exitRefunds`, with an agreement test. `removeFromLounge` itself is not changed (R4).
- **API rec. 3 (keep `syncLounges` independent of `factsOf`), rejected.** The architect's rec. 7 and the ticket route
  it through `normalizeLocked` instead. If `factsOf` fails, the track stays in memory, `dtoOf` already hides it, and
  the next read trims it and refunds it. The refund is delayed instead of lost, which a memory-only trim cannot do.
  The `trackId` pre-check keeps unrelated rooms from paying two queries.
- **API rec. 1, 2 (never throw, no new codes), adopted** (step 10). A paired "same result with failing write" test
  covers it.
- **API open question 2 (a count in the log), rejected.** AC5 names the exact line `{ event: "lounge_refund_failed" }`.
- **API open question 4 (`refundQueueCharge` folding), deferred.** SIM-196 plan A2 records it as a follow-up (R4).
- **Architect rec. 8 (test notes), adopted** (fake db `hidden`, rooms.test args, repeat-read insert spy,
  already-refunded item).

## Assumptions
- **A1. The uploader's own item is refunded when they delete their own track.** OQ-195's rule covers any item that
  "leaves the queue" because "the track [is] hidden or deleted". Its only exclusions are the deactivated member and the
  upload price. The parenthesis "(including the uploader's own delete dropping other members' items)" widens the
  trigger and does not exclude the uploader. OQ-198's "own item: no refund" is about skips only. AC1's "every other
  member's" therefore does not exclude the uploader, and the code has no exception for them. Ming can still overrule
  this in the report. If he wants an exclusion, that is a small follow-up.
- **A2. Ordering deviates from the ticket text, to match the spec** (see Specialist input, F4). The merged
  `removeFromLounge` (SIM-196) stays memory-first (R4). Aligning it is a possible follow-up.
- **A3. Multi-instance.** Two processes could each refund their own copy. The ledger key blocks a second row, and the
  first writer's amount wins. This is pre-existing in the SIM-196 design.
- **A4. Accepted risks** (AC5, OQ-196): a failed write is lost and logged. A refund insert waiting on a member-row lock
  stalls that room's music until it is released (architect risk).
- **A5. Hotspots.** No other open ticket (IN_PROGRESS, REVIEW or DONE) edits these files. BUG-023 (DONE) is UI-only.
  SIM-197 and SIM-198 (BACKLOG) may later edit `src/server/music/lounge.ts`, so whichever lands second rebases.
- **A6. Size.** Roughly 150 production lines and 450 test lines. That is still one implement and review cycle (Size M).
  Most of it is tests.

## Blocking questions
None. The spec and D183 answer every consult point. A1 and A2 are reported to Ming as non-blocking.

## Split proposal
None.
