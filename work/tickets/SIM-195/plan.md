Status: READY

# Plan — SIM-195: Lounge charge on add and upload

Batch 2026-12-10-6. This plan builds on the SIM-194 plan (schema, sources, earned filters; see Assumptions A1). Skip
and refunds for items that leave the queue (SIM-196), the price settings DTO/API/page (SIM-197) and the panel UI
(SIM-198) are out of scope (R4).

## Scope summary
- PTS-12 *Charge on add* (spec:2415-2423): "While points are on, a lounge add (PRE-15 *Add*) spends the queue price; a
  lounge upload (PRE-15 *Member upload*) spends the upload price and the queue price. A price of 0 writes no row (the
  ledger refuses `amount = 0`, PTS-01). The balance check comes after every other PRE-15 refusal and, for an upload,
  before any Drive or DB write; a short balance is 422 `not_enough_points` (as PTS-09). The spend row is written in
  one DB transaction that locks the member's row (PTS-01), with the library row for an upload; … The request carries
  a browser request id (D168): a re-send with the same id charges once and returns the first result; for an upload
  the id is looked up before the Drive write, so a re-send creates no second track. Each item remembers what was paid
  for its queue price, so refunds use the amount paid, not today's price (OQ-200)."
- PTS-12 *Points off* (spec:2442): "adding and uploading are free and write no row".
- PRE-15 *Add* (spec:1948-1955): refusals `not_checked_in` 409, `not_checked_in_here` 422, `not_allowed` 422 (D86),
  `not_a_lounge` 409, `queue_limit` / `queue_full` 409, `already_queued` 409 "which also makes a re-sent add
  harmless" … "a short balance is 422 `not_enough_points` after every refusal above".
- PRE-15 *Member upload* (spec:1961-1968): "Every check runs before any DB or Drive call, in this order: the add
  refusals above …, then `licence_not_confirmed`, the `audio_*` checks, 409 `library_full`, the member quota … and,
  while points are on and a price applies, the balance (422 `not_enough_points`, PTS-12). If the DB write fails after
  the Drive write, the Drive file is removed. While a price applies the upload carries a browser request id (D168) and
  a re-send with the same id charges once and creates one track (PTS-12); otherwise a network retry may create a
  second track (an idempotency key is a plan choice)".
- D183 / OQ-194 (a): "under the per-room queue lock run every queue refusal first, commit the ledger transaction
  (member row locked `for no key update`), then change the in-memory queue with no await in between."
- D183 / OQ-199: refs "the browser request id for `music_upload` and `music_queue` (one upload writes both rows with
  the same ref …), … the queue item id … for `music_refund` (one refund per item)".
- D183 / OQ-200: "the add, upload and skip requests carry the price the member saw and a mismatch is 409
  `price_changed` with nothing charged". OQ-195: "The upload price is never refunded". OQ-202: refund rows have actor
  `system`.
- D168: request id (UUID) stored as the ledger `ref`; a re-send "writes nothing new and returns the first result".
- Ticket: "If the append fails after commit (room no longer a lounge), refund the queue price as `music_refund`
  (actor `system`)."

Conflict flagged (spec wins, CLAUDE.md): the ticket says the upload's cheap balance preflight runs "before the body
or Drive". PRE-15 *Member upload* puts the balance after the `audio_*`, `library_full` and `member_quota` checks, which
need the body. The preflight therefore runs in `storeTrack`'s early phase (after `library_full` / `member_quota`,
before the Drive call). It is still before any Drive or DB write, which is what PTS-12 requires.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Points on: an add writes one `music_queue` row of −queue price and queues the item; a refused add writes nothing. | `pnpm test:db`: `lounge.db.test.ts › add: charge › points on: one music_queue row of -price (ref = requestId, actor sub, reason = title), item queued with paid` and `› every refusal with points on writes no ledger row and leaves the queue unchanged` (already_queued, queue_limit, queue_full, not_checked_in, track_hidden, not_enough_points, price_changed). |
| 2 | Points on: an upload writes −upload price and −queue price with the track; a short balance is 422 `not_enough_points` before any Drive write. | `pnpm test:db`: `lounge-upload.db.test.ts › upload: charge › points on: music_upload and music_queue rows with one ref, track row, item paid` and `› short balance: 422 not_enough_points, Drive never called, nothing written, reservation released`. |
| 3 | A re-send with the same request id charges once and returns the first result; two parallel adds by one member cannot overspend. | `pnpm test:db`: `lounge.db.test.ts › add: charge › re-send with the same requestId: 200, one row, one item (also after checkout)`, `› two parallel adds by one member in two lounges with balance 1: one ok, one not_enough_points` and `› two parallel adds with enough balance both pass (no deadlock)`. `lounge-upload.db.test.ts › re-send with the same requestId: 200 replay, one track, Drive called once, no reservation` and `› two parallel re-sends: one track, the loser's Drive file deleted, charged once`. |
| 4 | A price of 0 writes no row; points off writes no row and behaves exactly as today. | `pnpm test`: `src/lib/points/music-charge.test.ts` (price 0, points off). `pnpm test:db`: `lounge.db.test.ts › price 0 and points off: no row, paid 0, expectedPrice ignored when off` and `lounge-upload.db.test.ts › upload price 0 writes only music_queue; points off writes nothing`. The existing `lounge.db.test.ts`, `lounge-upload.db.test.ts`, `lounge.unit.test.ts` and both route tests stay green with only the call-site edits listed. |
| 5 | A stale `expectedPrice` answers 409 `price_changed` with nothing written; auth codes come only from the wrapper (R7). | `pnpm test:db`: `lounge.db.test.ts › stale expectedPrice: 409 price_changed, no row, queue unchanged` and `lounge-upload.db.test.ts › stale expectedPrice: 409 before Drive`. `pnpm test`: route tests `service refusals pass through` extended with `price_changed` 409 and `not_enough_points` 422; no new 401/403 anywhere outside `withAuth` (reviewer greps the diff). |
| 6 | (ticket scope) Upload rollback removes the Drive file; a failed append after commit refunds the queue price. | `pnpm test:db`: `lounge-upload.db.test.ts › balance drops between preflight and commit: 422, Drive file deleted, no track, no rows` and `› room unmarked during the upload: track and music_upload kept, music_queue refunded by one music_refund (ref = item id, actor system), state null`. |

## Ming verification after merge
- Release sequencing: release SIM-195 only on or after the release that carries the SIM-194 migration, and (default
  of Q7) not to an org with points on before SIM-198, because until then the panel charges without showing a price.
- After the release, in an org with points on: add a library track from the lounge panel and check the history shows
  one "Track queued" row of −1; upload an MP3 and check −1 "Track upload" and −1 "Track queued".

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/music-charge.ts` (new) | Pure `musicChargePlan({ enabled, prices: { upload?: number; queue: number }, expectedPrice, spend })` → `{ ok: true; rows: { source: "music_upload" \| "music_queue"; amount: number }[]; paidUpload; paidQueue; total }` or `{ ok: false; code: "price_changed" \| "not_enough_points" }`. Off → no rows, no checks. Price 0 parts are skipped. `price_changed` (exact compare with the total, only when on and `expectedPrice !== null`) before `not_enough_points` (only when `total > 0`). Also exports the bounds `EXPECTED_PRICE_MAX_ADD = 1000`, `EXPECTED_PRICE_MAX_UPLOAD = 2000`. | Pure logic first (planner rule 6), AC4/AC5 | No |
| `src/lib/points/music-charge.test.ts` (new) | Unit tests (see Tests). | R5 | No |
| `src/server/points/music-charge.ts` (new) | `import "server-only"`. `readMusicPrices(db, scope)`: `select enabled, music_upload_price, music_queue_price from points_settings where org_id = $1` (no row → `enabled: false`). `lockMemberForCharge(c, scope, memberId)` (`for no key update`, by id). `chargeMusic(c, scope, { memberId, actorSub, ref, reason, parts, expectedPrice })`: caller holds the member lock; reads prices, `readMemberBalance(...).spend`, runs `musicChargePlan`, inserts each row with `insertLedgerRow` (`inserted: false` → throw). `preflightMusicCharge(db, …)`: the same plan, read-only, no lock. `refundQueueCharge(db, scope, { memberId, itemId, amount, reason })`: one `music_refund` row, `ref = itemId`, actor `system`; on error logs `{ event: "music_refund_failed" }` with no ids and returns. Imports only `@/server/points/*`, `@/server/http/org-scope`, `@/lib/*`; never `@/server/music/*` (`library.ts` already imports `lounge.ts`; architect R-c). | AC1–AC6; reads the price columns directly so SIM-195 does not depend on SIM-197 (A3) | No |
| `src/server/music/upload-id.ts` (new) | `import "server-only"`. `uploadTrackId(orgId, sub, requestId)`: sha256 of `"simap.music.upload:" + org + ":" + sub + ":" + requestId`, first 16 bytes, version nibble 8, variant `10`, lowercase canonical form. | Upload re-send idempotency without a migration (Q1 default, architect R-d) | No |
| `src/server/music/upload-id.test.ts` (new) | Unit tests (see Tests). | R5 | No |
| `src/lib/music/lounge.ts` | `LoungeItem` gains `paid: number` (line 7; queue price paid, 0 when free; OQ-200). `planAdd`, `trim`, `removeItem` keep item objects whole (no logic change). | Ticket scope "Each queue item stores `paid`" | No |
| `src/lib/music/lounge.test.ts` | `item()` helper (line 15) sets `paid: 0`. New test: `planAdd` keeps `paid` and `id` on the appended item; `trim` / `removeItem` keep `paid` on the survivors. | R5, type change | No |
| `src/lib/validate/music.ts` | New `validateLoungeAddBody(body)`: keys ⊆ {`trackId`, `requestId`, `expectedPrice`}, `trackId` required canonical uuid, `requestId` optional canonical uuid, `expectedPrice` optional integer 0..1000 → `{ trackId, requestId: string \| null, expectedPrice: number \| null }`, else 400. New `parseLoungeUploadQuery(params)`: as `parseUploadQuery` (lines 39-52) with the extra optional keys `requestId` (canonical uuid) and `expectedPrice` (`^(0\|[1-9][0-9]{0,3})$`, ≤ 2000), each once, else 400. `parseUploadQuery` / `validateUploadQuery` keep `KEYS` unchanged, so the Admin route `POST /api/music/tracks` stays strict. `validatePlaylistAddBody` (155-157) unchanged (jukebox). | API engineer rec. "Request", architect R-f | No |
| `src/lib/validate/music.test.ts` | New tests (see Tests). | R5 | No |
| `src/lib/api/error.ts` | Add `"price_changed"` to `API_ERROR_CODES` (after `"not_enough_points"`, line 146). | AC5 (OQ-200) | No |
| `src/ui/copy/api.ts` | `price_changed: "The price changed. Check the new price and try again."` (typecheck forces it, line 4). | D36; `auth.test.ts:78` requires a message for every code | No |
| `src/server/music/lounge.ts` | (1) `LoungeRefusal` (27-36) gains `not_enough_points` 422 and `price_changed` 409. (2) `checkInLocked` (202-245) takes `memberLock: "share" \| "no key update"` and an optional `afterRoom(memberId)` hook run after `not_a_lounge` and before `not_allowed` (only when a member row exists); the add passes `"no key update"`, `reserveLoungeUpload` (366) keeps `"share"`. (3) `addToLounge` (253-338) reordered as in Approach step 3, with a new `opts: { requestId: string \| null; expectedPrice: number \| null }` parameter after `trackId`. (4) `appendUploadedTrack` (385-440) takes `itemId` and `paid` from the caller instead of minting (414) and returns `{ queued: boolean; state: MusicStateDto \| null }` so every not-queued branch (404 at 407, not a lounge/disabled at 408, plan refused at 422-426) is distinct. (5) Lock-order comment (39-44) updated. | AC1, AC3–AC6 | No |
| `src/server/music/library.ts` | `LibraryRefusal` (30-37) gains `not_enough_points` 422 and `price_changed` 409. `storeTrack` (121-200): optional `o.id` (deterministic id instead of `randomUUID()` at 142) and optional `o.charge: { memberId; ref; expectedPrice; reason }`. Early phase after `refusal(db)` (139-140): `preflightMusicCharge` → refusal before Drive. In the tx after `LOCK` (162): if `o.id` is set, `select … from music_tracks where org_id = $1 and id = $2` (tombstones included) → replay (discard own Drive file, return the stored row with `replay: true`); then the late refusal (163-164); then `lockMemberForCharge` + `chargeMusic(parts ["upload","queue"])`, refusal returns through the existing `discardFile` path (197-198); then the track insert and audit as today. `uploadMemberTrack` (242-257) passes them through and returns `{ dto, replay, paidQueue }`. `uploadTrack` (Admin, 228-236) passes neither. New `findUploadReplay(db, scope, sub, id)`: the row by id and `uploaded_by = sub` with uploader name, including tombstones. Comment at 311 updated. | AC2, AC3, AC6 | No |
| `src/server/music/lounge-upload.ts` | `uploadToLounge` (18-60) takes `{ requestId, expectedPrice }`: mints `requestId` when null (ref only, random track id), else `id = uploadTrackId(...)`. Mints `itemId = randomUUID()` before `storeTrack` (architect R-e). On `replay` returns `{ replay: true }` with no append. Otherwise `appendUploadedTrack(..., itemId, paidQueue)` in `try`; when not queued (any branch or a throw) and `paidQueue > 0`, `refundQueueCharge(..., amount: paidQueue, itemId)`; a throw is rethrown after the refund. New exported `replayLoungeUpload(db, scope, sub, requestId)` for the route (uses `findUploadReplay`). | AC3, AC6 | No |
| `src/app/api/rooms/[id]/music/queue/route.ts` | `validatePlaylistAddBody` → `validateLoungeAddBody` (line 21); pass `{ requestId, expectedPrice }` to `addToLounge`. Doc comment: the new codes. | AC1, AC5 | No |
| `src/app/api/rooms/[id]/music/queue/upload/route.ts` | `parseUploadQuery` → `parseLoungeUploadQuery` (32). After the pool check (34-35) and before `reserveLoungeUpload` (36): when `requestId` is present, `replayLoungeUpload` → found and not deleted: 200 `{ track, state }` (state from `readMusic`), no reservation, no body read; found and deleted: 404 `not_found`. Pass `{ requestId, expectedPrice }` to `uploadToLounge`; an in-tx replay answers the same 200. Doc comment (21-27) updated with the balance position. | AC2, AC3, AC5 | No |
| `src/app/api/rooms/[id]/music/queue/queue-routes.test.ts` | Call-shape assertion (line 110) gains the opts argument; new cases (see Tests). | R5 | No |
| `src/app/api/rooms/[id]/music/queue/upload/upload-route.test.ts` | Mock `replayLoungeUpload`; call-shape assertion (155) gains the opts; new cases (see Tests). | R5 | No |
| `src/server/music/lounge.db.test.ts` | `add` helper (73-89) passes opts; new `describe("add: charge (PTS-12)")` with points/settings/grant fixtures. | AC1, AC3–AC5 | No |
| `src/server/music/lounge-upload.db.test.ts` | `up` helper (88-106) passes opts; new `describe("upload: charge (PTS-12)")`. | AC2–AC6 | No |
| `src/server/music/lounge.unit.test.ts` | `it1`/`it2` and `mk` (61-62, 342) get `paid: 0`; append calls pass `itemId` and `paid` and read `{ queued, state }`; one new case (see Tests). | Type and signature change | No |

No file matches a High path (`.claude/loop.config.md` → High paths): no migration, nothing under `src/server/http/**`.

## Data model / migration
None. SIM-195 uses SIM-194's sources (`music_upload`, `music_queue`, `music_refund`) and price columns
(`music_upload_price`, `music_queue_price`) as they are. Upload idempotency uses a deterministic track id (Q1 default),
so no `request_id` column is added. The in-memory `LoungeItem` gains `paid` (no persistence, OQ-160 / D174).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/music/queue` | JSON `{ trackId: uuid, requestId?: uuid, expectedPrice?: int 0..1000 }` (exact keys). Old body `{ trackId }` still valid (backward compatible until SIM-198). | 200 `MusicStateDto` (unchanged shape, Q6). A replay is 200 with the room's **current** state (the item may have left). | 404 room/track, 400 `invalid_request`, 503 `unavailable`; 409 `not_a_lounge`, 422 `not_allowed`, 409 `not_checked_in`, 422 `not_checked_in_here`, 422 `track_hidden`, 409 `already_queued` / `queue_limit` / `queue_full`, **409 `price_changed`**, **422 `not_enough_points`**. 401/403 only from `withAuth`. | Any tier (`tier: "user"`), member row required |
| POST | `/api/rooms/[id]/music/queue/upload` | Raw MP3 body (unchanged). Query `title`, `artist?`, `licence`, **`requestId?`** (uuid), **`expectedPrice?`** (int 0..2000, total upload + queue). Unknown or repeated key → 400. | 201 `{ track, state }` (unchanged). Replay: **200** `{ track, state }` (current state, no new item). | As today plus **409 `price_changed`**, **422 `not_enough_points`** (after `member_quota`, before Drive); replay of a deleted upload → 404 `not_found`. 401/403 only from `withAuth`. | Any tier, member checked in to the lounge |

`price_changed` and `not_enough_points` bodies are the standard `{ error: { code } }` (no price, no balance in the
body; the client re-reads the prices, SIM-197/SIM-198).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/music-charge.test.ts › points off: no rows, no checks, expectedPrice and balance ignored` | AC4 |
| `music-charge.test.ts › add at queue price 1: one music_queue row of -1, paidQueue 1` | AC1 |
| `music-charge.test.ts › upload 1 + 1: music_upload -1 and music_queue -1, total 2` | AC2 |
| `music-charge.test.ts › a price of 0 writes no row for that part; total 0 needs no balance (spend -5 passes)` | AC4 |
| `music-charge.test.ts › expectedPrice equal passes; different is price_changed, checked before not_enough_points` | AC5, order |
| `music-charge.test.ts › spend == total passes; spend < total is not_enough_points` | AC1/AC2 bound |
| `src/lib/music/lounge.test.ts › planAdd keeps paid and id on the appended item; trim and removeItem keep paid` | `paid` on the item (ticket test plan) |
| `src/lib/validate/music.test.ts › validateLoungeAddBody: { trackId } alone, with requestId and expectedPrice; refuses extra key, non-canonical or uppercase requestId, expectedPrice -1, 1001, 1.5, "1", null` | AC5 boundary |
| `music.test.ts › parseLoungeUploadQuery: accepts requestId and expectedPrice 0..2000; refuses 2001, "01", "-1", a repeated key, a bad uuid` | Boundary |
| `music.test.ts › parseUploadQuery and validateUploadQuery still refuse requestId and expectedPrice (Admin route strict)` | No widening of `POST /api/music/tracks` |
| `src/server/music/upload-id.test.ts › deterministic; differs by org, sub and requestId; isCanonicalUuid (version 8)` | Q1 default |
| `queue-routes.test.ts › passes { requestId, expectedPrice } to the service; both null when absent` | Backward compatibility |
| `queue-routes.test.ts › bad requestId or expectedPrice is 400 with no service call` | Validation |
| `queue-routes.test.ts › service refusals pass through` (extended) | `price_changed` 409, `not_enough_points` 422 |
| `upload-route.test.ts › a requestId replay answers 200 { track, state } before the reservation; the body is never read` | AC3 |
| `upload-route.test.ts › a replay of a deleted upload is 404 with no reservation` | Assumption A7 |
| `upload-route.test.ts › bad requestId or expectedPrice is 400 before the reservation` | Validation order |
| `upload-route.test.ts › price_changed and not_enough_points pass through; the reservation is released` | AC5, R7 |
| `lounge.unit.test.ts › append not queued (not a lounge, refused plan, 404) returns queued false with no store write` | Refund trigger |
| `src/server/music/lounge.db.test.ts › add: charge › points on: one music_queue row of -price (ref = requestId, actor sub, reason = title), item queued with paid` | AC1 |
| `lounge.db.test.ts › add: charge › every refusal with points on writes no ledger row and leaves the queue unchanged` | AC1 (already_queued, queue_limit, queue_full, not_checked_in, track_hidden) |
| `lounge.db.test.ts › add: charge › short balance: 422 not_enough_points, no row, queue unchanged` | AC1 |
| `lounge.db.test.ts › add: charge › stale expectedPrice: 409 price_changed, no row, queue unchanged; the right one passes` | AC5 |
| `lounge.db.test.ts › add: charge › re-send with the same requestId: 200, one row, one item (also after checkout)` | AC3, replay placement |
| `lounge.db.test.ts › add: charge › no requestId with points on: charged once under a minted uuid ref` | Q2 default |
| `lounge.db.test.ts › add: charge › two parallel adds by one member in two lounges with balance 1: one ok, one not_enough_points` | AC3 overspend |
| `lounge.db.test.ts › add: charge › two parallel adds with enough balance both pass (no deadlock)` | Architect finding 2 (no 40P01) |
| `lounge.db.test.ts › add: charge › price 0 and points off: no row, paid 0, expectedPrice ignored when off; no settings row is off` | AC4 |
| `src/server/music/lounge-upload.db.test.ts › upload: charge › points on: music_upload and music_queue rows with one ref, track row, item paid` | AC2 |
| `lounge-upload.db.test.ts › upload: charge › short balance: 422 not_enough_points, Drive never called, nothing written, reservation released` | AC2 |
| `lounge-upload.db.test.ts › upload: charge › stale expectedPrice: 409 before Drive` | AC5 |
| `lounge-upload.db.test.ts › upload: charge › re-send with the same requestId: 200 replay, one track, Drive called once, no reservation` | AC3 (call the route-level `replayLoungeUpload` then `uploadToLounge` as the route does) |
| `lounge-upload.db.test.ts › upload: charge › two parallel re-sends: one track, the loser's Drive file deleted, charged once` | AC3 (in-tx id re-check under `LOCK`) |
| `lounge-upload.db.test.ts › upload: charge › balance drops between preflight and commit: 422, Drive file deleted, no track, no rows` | AC6 (the Drive mock's `uploadOrgFile` inserts a `purchase` row for the member before returning) |
| `lounge-upload.db.test.ts › upload: charge › room unmarked during the upload: track and music_upload kept, music_queue refunded by one music_refund (ref = item id, actor system), state null` | AC6 (the Drive mock sets `music_lounge = false`) |
| `lounge-upload.db.test.ts › upload: charge › upload price 0 writes only music_queue; points off writes nothing; a requestId re-send with points off still makes one track` | AC4 |

DB fixtures: points on = `insert into points_settings (org_id, enabled) values ($1, true)` (column defaults give the
prices 1/1/2 after SIM-194); balance = one `grant` row (`reason` set, actor a sub). Counts read `points_ledger` by
`org_id`.

## Approach
1. **Pure plan** `src/lib/points/music-charge.ts` and its tests first (rule 6).
2. **Server charge module** `src/server/points/music-charge.ts` (see Files). The price read is a direct named-column
   select of SIM-194's columns, not `readPointsSettings`, so SIM-195 does not wait for SIM-197 (A3).
3. **Add** (`addToLounge`), inside the room task:
   1. `now = deps.now()`; `n = await normalizeLocked(db, scope, roomId, now, lounge)` **before** the charge tx
      (architect warning: SIM-196 makes `normalizeLocked` write refunds; they must not sit in, or be rolled back with,
      the charge tx, and its `lounge.set` must not happen inside it).
   2. `requestId = opts.requestId ?? randomUUID()`; `replayable = opts.requestId !== null`; `itemId = randomUUID()`.
   3. One `withTx`: track row `for share` (unchanged) → `checkInLocked(..., "no key update", afterRoom)`: member row
      `for no key update` taken first, never upgraded (D183; architect finding 2), room `for share`, 404,
      `not_a_lounge`, then `afterRoom`: if `replayable`, `findLedgerRowByKey(c, scope, member.id, "music_queue",
      requestId)` → found: return `{ replay }`, nothing written; then `not_allowed`, `not_checked_in`,
      `not_checked_in_here` → track 404 / `track_hidden` → `planAdd(n.state, { id: itemId, …, paid: 0 }, now,
      lounge.reserved(...))` → `already_queued` / `queue_limit` / `queue_full` → `chargeMusic(parts ["queue"],
      expectedPrice)` → `price_changed` / `not_enough_points` / rows inserted (ref = `requestId`, reason = track
      title, actor = sub). Refusals return a value (the empty tx commits); nothing is written.
   4. After `await withTx(...)`, synchronously with no await: replay → `dtoOf(roomId, lounge.get(...), n.facts, now)`.
      Otherwise `now2 = deps.now()`, `final = planAdd(settle(lounge.get(org, roomId), now2), { …, paid }, now2,
      lounge.reserved(...))`, `lounge.set`, `signalRoomLocal`, build the DTO. Re-planning at `now2` can only be more
      permissive than the in-tx plan (items ended, day rolled over; nothing else writes the store outside the room
      task, and `release` only shrinks `reserved`), and it fixes the architect's midnight risk (a `plan.next` carrying
      the old work date). Defensive branch: if `final` refuses, log `{ event: "lounge_add_not_queued" }` (no ids),
      `await refundQueueCharge(...)` when `paid > 0`, return the 409 code.
4. **Upload**:
   - Route: shape (400) → pool → `requestId` present: `replayLoungeUpload` (deterministic id, `uploaded_by = sub`;
     org and sub in the hash give no cross-org or cross-member oracle, R6) → 200 / 404 before reserving and before
     the body (PTS-12 "looked up before the Drive write"). Then the existing preflight, licence, fields, body, audio.
   - `storeTrack` early phase: `library_full`, `member_quota`, then `preflightMusicCharge` (`price_changed`, then
     `not_enough_points`), then Drive. Tx: `LOCK` (`simap.music`) → deterministic-id re-check (replay) → late
     refusal → member `for no key update` → `chargeMusic(parts ["upload","queue"])` → track insert → audit (no new
     audit fields; spends are not audited, PTS-12 *Not earnings*). Lock order: advisory → member, and no path takes
     the member row before the advisory lock (architect finding 3; the preflight's member `for share` tx commits
     before Drive). Any refusal after Drive goes through `discardFile`; a throw goes through
     `settleAfterInsertFailure` as today.
   - `uploadToLounge`: append with the pre-minted `itemId` and `paidQueue`; not queued → `refundQueueCharge` (upload
     price never refunded, OQ-195). Autocommit single insert, outside the room task; the `(member, music_refund,
     itemId)` key matches SIM-196's one-refund-per-item, so a repeat is harmless.
5. **Validators, error code, copy, routes** as in Files. `requestId` absent → the service mints one (Q2 default), so
   today's panel keeps working with points on until SIM-198 sends ids.
6. Update the lock-order comments (`lounge.ts:39-44`, `library.ts:311`).
7. Run the Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`) and
   `pnpm test:db` against the local compose DB (with SIM-194's migration applied).

Rules:
- R1: `src/lib/points/music-charge.ts` and validators are pure lib; `src/server/points/music-charge.ts` and
  `upload-id.ts` start with `import "server-only"`; routes import server only through `src/app/api/**`.
- R6: every query goes through `orgQuery`; the charged member id comes from the verified sub (add) or the reservation
  (upload), never from the body; ledger lookups are by the caller's own member id.
- R7: every new refusal is 409/422 from the service, before any write; replays are 200. No 401/403 after the wrapper.
- R3: no new env. Logs carry event names only (no member id, track id or price).
- R5: unit and DB tests as listed.

## Specialist input used
- Architect finding 2 / API engineer "Lock order": **adopted**. The add takes the member row `for no key update` from
  the start (no in-tx upgrade); the upload preflight keeps `for share`.
- Architect finding 3 (no path holds the member row then waits on `simap.music`): **adopted**, documented in the
  comments; upload tx order advisory → member.
- Architect R-a step 6 (`normalizeLocked(c, …)` inside the tx): **not adopted**. Per the architect's later warning
  (SIM-196 makes `normalizeLocked` write refunds), it runs before the charge tx on the pool, still inside the room
  task.
- Replay placement (consults disagree: architect right after the member lock, like `unlock.ts:71`; API engineer
  after the track checks, before the queue refusals): **merged**. The replay runs after room 404 and `not_a_lounge`
  (so a replay never returns a lounge-shaped state for an invisible or non-lounge room) and before the member and
  queue refusals (so a re-send after checkout or as `already_queued` gets the first result, as PTS-12 says). Q4.
- Upload idempotency (architect R-d deterministic id vs a `request_id` column, High path): **deterministic id by
  default** (no migration, Gate stays none, works with points off too). Q1.
- Upload preflight position (ticket "before the body" vs spec): **spec order** (architect R-c), see Scope summary.
- API engineer "always require `requestId`": **not adopted**; minted when absent (architect open question 1, caller's
  backward-compatibility instruction). Q2.
- `expectedPrice` = total, absent skips, `price_changed` before `not_enough_points` (both consults): **adopted**. Q3.
- API engineer "response gains `charge: { paid, spend }`": **not adopted by default** (R4; SIM-198 re-reads the
  balance). Q6.
- API engineer `validateLoungeAddBody` separate from `validatePlaylistAddBody`: **adopted**. Query keys on the upload
  (not a header): **adopted**, via a separate `parseLoungeUploadQuery` so the Admin upload route stays strict.
- Architect R-b (`paid` on `LoungeItem`, not in `LoungeItemDto`): **adopted** (no leak of what others paid).
- Architect R-c (`src/server/points/music-charge.ts`, no music imports; `storeTrack` hook): **adopted**.
- Architect R-e (item id minted before `storeTrack`, distinct not-queued outcome, refund ref = item id, actor
  `system`, log on failure): **adopted**.
- Architect "defensive `lounge.get === n.state` check": **replaced** by the post-commit re-plan at `now2` (step 3.4).
- API engineer "replay of an add re-sent for a different trackId → 409": **not adopted** (the ledger row has no track
  link). Q8.
- Architect open question 6 (settings `for share`): **not adopted**; `expectedPrice` guards the client and the member
  is charged the price read in the same tx.

## Assumptions
- A1. **Builds on SIM-194** (plan at the batch scratchpad, not yet merged): ledger sources `music_upload`,
  `music_queue`, `music_skip`, `music_refund` (sign: the first three negative, refund positive), price columns
  `music_upload_price`, `music_queue_price`, `music_skip_price` (defaults 1/1/2, 0–1000), and the shared lists in
  `src/lib/points/sources.ts` (`SPEND_SOURCES`, `NOT_EARNED_SOURCES`, `NEGATIVE_SOURCES`, `NOT_REVERSIBLE_SOURCES`)
  with `NOT_EARNED_SQL` in `balance.ts`. SIM-195 uses only the source names and the two price columns; the spend
  balance (`readMemberBalance(...).spend`) is the sum of all rows. The implementer starts after SIM-194 is merged
  (rebase `ticket/SIM-195` on it); this worktree does not have it yet.
- A2. Points-off detection: no `points_settings` row or `enabled = false` (PTS-02), as `readPointsSettings` does.
- A3. **SIM-197 independence**: SIM-195 reads `enabled, music_upload_price, music_queue_price` directly in
  `readMusicPrices` (server-side). SIM-197 adds the prices to `PointsSettings` / `POINTS_SETTINGS_COLUMNS`; it may
  then switch `readMusicPrices` to `readPointsSettings` (a follow-up, not needed). SIM-194's column-map test
  exclusion is unaffected.
- A4. Ledger rows: `reason` = the track title (≤ 100 chars, already trimmed; `points_ledger_reason_check` allows 1-200)
  for `music_queue`, `music_upload` and the upload refund; actor = the member's sub for spends, `system` for the
  refund (OQ-202).
- A5. `paid` on an item is the queue price paid (0 when points are off or the price is 0); the upload price is not
  stored on the item (never refunded, OQ-195). Points turned on later charge nothing for items already queued
  (`paid: 0`, PTS-12 *Points off*).
- A6. An add replay returns the room's current state (dtoOf of the normalised store), never re-appends (the item may
  have played; architect open question 5). An add replay in a room that is no longer a lounge answers
  `not_a_lounge` 409 (its item was dropped by the unmark; the refund is SIM-196's).
- A7. An upload replay whose track was since deleted answers 404 `not_found`; a hidden one replays 200 with the stored
  track (the read backstop keeps it out of the queue). A deleted row still blocks the id, so no primary-key 500.
- A8. Accepted risks (ticket, D183): the member lock now serialises an add with that member's presence, chat, look
  and push writes; a crash between commit and the store write loses a paid item without refund; an upload whose
  commit outcome is unknown keeps its rows (support grant, OQ-204).
- A9. Hotspots: no ticket is IN_PROGRESS, REVIEW or DONE on the board. In the batch, SIM-196 edits `lounge.ts`,
  `lib/music/lounge.ts` and `server/points/music-charge.ts` after this; SIM-197 edits `src/lib/points/settings.ts`;
  SIM-198 edits `src/ui/music/lounge-api.ts` to send `requestId` / `expectedPrice`. SIM-193 (BACKLOG) also adds
  `price_changed` to `src/lib/api/error.ts` and `src/ui/copy/api.ts`: whichever lands second keeps a single entry
  (rebase expected).
- A10. The existing `not_enough_points` copy ("…for this item.") is reused; music wording is SIM-198's.

## Blocking questions
None block the plan (Status READY, Gate none). Questions for the batch approval round; the plan follows each default
if Ming approves without comment:

1. **Upload re-send idempotency key.** (a) Deterministic track id from org + sub + request id (no migration).
   (b) A `request_id` column on `music_tracks` with a unique `(org_id, uploaded_by, request_id)` (a new expand
   migration: High path, plan approval). **Default: (a).**
2. **Missing `requestId`** (today's panel, until SIM-198). (a) The server mints one: charged once, no replay
   protection for that request. (b) 400 `invalid_request` while a price applies. **Default: (a).**
3. **`expectedPrice`.** One total (upload + queue for an upload); absent skips the check; ignored while points are
   off; `price_changed` before `not_enough_points`. **Default: as stated.**
4. **Replay position on add.** After room 404 and `not_a_lounge`, before the member and queue refusals (a re-send
   after checkout gets 200). **Default: as stated.** Alternative: before every refusal (as unlock).
5. **Upload balance position.** Spec order (after `member_quota`, before Drive) instead of the ticket's "before the
   body". **Default: spec order** (the spec wins; listed so Ming sees the ticket text changes meaning).
6. **Response shape.** (a) Unchanged (`MusicStateDto`, `{ track, state }`); SIM-198 re-reads the balance. (b) Add
   `charge: { paid, spend } | null`. **Default: (a).**
7. **Release sequencing.** Until SIM-198 the panel charges without showing a price. **Default: release SIM-195 to
   orgs with points on only together with SIM-198** (one release for SIM-194..198).
8. **Add re-sent with the same `requestId` but another `trackId`.** (a) Treated as a replay (200, nothing charged).
   (b) 409 `not_allowed` (needs the track id stored with the row). **Default: (a)**; the browser mints one id per
   action (D168).

## Split proposal
None. Estimate: about 330 production lines (lounge.ts ~110, library.ts ~60, lounge-upload.ts ~50, server
music-charge ~70, lib music-charge ~35, validators ~40, routes ~30, upload-id ~15) and about 550 test lines. If the
implementer passes ~450 production lines, the fallback split is SIM-195 = add charge + shared modules, SIM-195.1 =
upload charge and refund.
