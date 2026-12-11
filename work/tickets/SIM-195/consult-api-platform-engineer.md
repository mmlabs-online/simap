# Consult — api-platform-engineer — SIM-195 (2026-12-10)

**API contract consult for SIM-195 (read-only).**

## Findings

1. **Add route** (`src/app/api/rooms/[id]/music/queue/route.ts:15-38`).
   - Order today: wrapper (`withAuth`, tier user) → room id 404 → `readJson` 400 → `validatePlaylistAddBody` 400 → pool 503 → `addToLounge`.
   - The body is `{trackId}` only. The validator is an alias of `validateSkipBody` (`src/lib/validate/music.ts:155-157`).
   - The response is `MusicStateDto` (`lounge.ts:336`), with no price or balance.

2. **`addToLounge` today** (`src/server/music/lounge.ts:253-338`).
   - The order is the opposite of what SIM-195 needs. The tx (`checkInLocked`, track 404, `track_hidden`) commits first. After the commit, `planAdd` checks `already_queued`, `queue_limit` and `queue_full` (lines 324-330). The memory write follows at line 331.
   - So the `already_queued` and limit refusals run after the commit. Every charge written inside the tx would need to move to after those checks.
   - The ticket scope already says to run them before the commit. Lines 322-330 must be hoisted above `withTx`. `normalizeLocked` takes `db`, not `c`, so it can run first.
   - `LoungeRefusal` (lines 27-36) has no `not_enough_points` or `price_changed`.

3. **Upload route** (`src/app/api/rooms/[id]/music/queue/upload/route.ts:28-74`).
   - It is **not multipart**. The body is raw MP3 bytes, read by `readBytes` against `MEMBER_UPLOAD_CONTENT_TYPES` (line 44). Metadata is in the query: `title`, `artist` and `licence` (`music.ts:23`).
   - `parseUploadQuery` (`music.ts:39-52`) rejects any other key and any duplicate key with 400. A new `requestId` or `expectedPrice` query key must be added to `KEYS`, or every request carrying it fails 400.
   - Reservation happens at line 36, before the licence, fields and body checks. That is where the cheap balance preflight must go, and it sits in the room task.
   - `uploadToLounge` (`lounge-upload.ts:29-47`) calls `uploadMemberTrack` and then `appendUploadedTrack`. The response is `{track, state}` with 201.

4. **Unlock pattern** (`src/server/points/unlock.ts:46-148`).
   - Order inside one tx: `NO_LINKED_MEMBER` (422) for a super-admin → lock the member row `for no key update` → `readPointsSettings().enabled`, else `POINTS_OFF` → `findLedgerRowByKey(member, source, ref)` replay (lines 71-91, returns **200** with the first result and the current balance) → status checks → domain checks → balance (422 `not_enough_points`) → `insertLedgerRow`.
   - The replay check comes before the refusals. The ledger key is `(member, source, ref)` (`ledger.ts:68-80`), and `insertLedgerRow` returns `inserted`.
   - The body is `{requestId}` via `validateUnlockBody` (`points.ts:135-141`): exact keys, canonical uuid, otherwise `{ok:false, field:"body"}`.
   - The response carries `spend` from `readMemberBalance(...).spend`.

5. **Spec**.
   - PTS-12 *Charge on add* (spec:2415-2423) and PRE-15 (spec:1946-1969): a short balance is 422 after every other refusal.
   - For an upload, the balance check runs before any Drive or DB write.
   - `price_changed` and `expectedPrice` come from OQ-200 and D183. They are not in the spec text I read.

## Recommendations

**Request**
- Add: `{trackId, requestId, expectedPrice?}` (exact keys, `requestId` a canonical uuid, `expectedPrice` an integer 0..2000, optional). Add a `validateLoungeAddBody` and keep `validatePlaylistAddBody` for the jukebox. A bad shape is 400 `invalid_request`.
- Upload: query keys `requestId` and `expectedPrice` (add both to `KEYS` in `music.ts:23`). Do not touch the body or content type. A header (`Idempotency-Key`) also works, but the query keeps the single validation point. Whichever you pick, the key must be read before `readBytes` and before the reservation.
- Whether `requestId` is required while points are off: the spec says "while a price applies the upload carries a request id". I recommend making it **always required** when the field exists, so the client contract is uniform, but accept its absence only if the old client must keep working. Decide this with Ming (see Open questions).
- `expectedPrice` semantics: the **total** the client saw. That is the queue price for an add, and upload plus queue for an upload. Compare it to the price read under the member lock. Document that it is the sum, not a per-row price.

**Response**
- Add: keep `MusicStateDto` and add `charge: {paid: number, spend: number} | null` (null when points are off). Alternatively `{state, paid, balance}`. Use one shape for add and upload, and name the field `spend` as unlock does. `paid` is the total debited, positive.
- Upload: `{track, state, paid, spend}`, status 201.
- Replay returns **200** with the first result (as unlock, lines 83-90). Reconstruct it as current state, the original `paid` summed from the ledger rows by ref, and the current `spend`. The item may have since left the queue. Say in the contract that a replay's `state` is the room's current state, not a snapshot.

**Error order (add)**
1. Wrapper: 401/403 only here (R7).
2. Room id 404, body 400.
3. In the room task, one tx:
   - `checkInLocked` refusals, then track 404 and `track_hidden`.
   - Lock the member `for no key update`. Verify that `checkInLocked` does not take `for share` first. A `for share` followed by a later upgrade to `for no key update` can deadlock between two parallel adds. Take `for no key update` from the start in `checkInLocked`, as the ticket's "lock upgrade" note says.
   - Read the points settings. If off, free, no rows, no `price_changed`.
   - **Replay lookup** `findLedgerRowByKey(member, "music_queue", requestId)` → 200 with the first result.
   - Queue refusals (`already_queued`, `queue_limit`, `queue_full`), computed before the commit.
   - `price_changed` 409 if `expectedPrice` is given and differs.
   - Balance, 422 `not_enough_points`.
   - Insert the `music_queue` row, with `ref = requestId`. Skip it when the price is 0.
4. Commit, then append to memory with no await in between.

The replay lookup must come before the queue refusals. Otherwise a re-send answers `already_queued` 409 instead of the first result. This overrides the spec's "already_queued makes a re-send harmless" only when points are on, which is the intended behaviour. Without a ledger row (price 0 or points off) `already_queued` stays the answer.

For the ordering of `price_changed` against `not_enough_points`: put `price_changed` first, so the client learns the price before the balance. Confirm this in the plan. The spec fixes only that the balance comes after every PRE-15 refusal.

**Upload order**
- Reservation preflight: refusals, then the settings read and the replay lookup. If the replay finds `music_upload` or `music_queue` rows by ref, return 200 with the existing track **before reserving and before the body**.
- Then `price_changed`, then the cheap balance preflight (read-only).
- Then the existing licence, fields, body, audio, `library_full` and `member_quota` checks, per PRE-15 order.
- Authoritative insert in the library tx, under the `simap.music` advisory lock (`library.ts:105`), with the member row locked after it. Both `music_upload` and `music_queue` rows use the same `ref` and differ by source, so the `(member, source, ref)` key stays unique.
- A race between two parallel re-sends passes the preflight twice. The authoritative `insertLedgerRow` then returns `inserted: false`. Handle it by rolling back (the Drive file is removed by the existing rollback) and returning the first result as a replay.
- The balance check in the authoritative tx can fail after the Drive write. Return 422 `not_enough_points`, roll back, and delete the Drive file.

**Post-commit append failure on upload**
- If the room is no longer a lounge (`appendUploadedTrack` returns `value: null`, `lounge.ts:408`), write a `music_refund` row for the queue price in a new tx (actor `system`, ref derived from the request id).
- That refund must itself be idempotent. Use a ref such as `requestId` with the `music_refund` source, and let the key make a repeat harmless.
- The response should then show `paid` as the upload price only.

**Items**
- Add `paid` and the item id to `LoungeItem` (OQ-200). `appendUploadedTrack` must take `paid`. `dtoOf` must **not** expose `paid` in `LoungeItemDto` (it would reveal what others paid). Keep it server-internal.

## Risks

- **Auth after side effect (R7).** The existing route is clean. Keep all new refusals as 409/422 domain codes and never return 401/403 from the service. The re-send path matters: `apiFetch` re-sends once on 401/403, and the replay lookup makes that safe.
- **Lock order.** `lounge.ts:39-44` documents track → member → room, all `for share`, with no advisory lock. Upgrading the member lock to `for no key update` conflicts with look-save `for update` and presence writes. This is accepted in the ticket, but check that no path takes the member row before the `simap.music` advisory lock (the ticket's own risk).
- **Upload tx.** The advisory lock then the member lock is the new order inside the library tx. Check that nothing else takes member → advisory.
- **Query key validation.** Unknown or duplicate keys give 400, so rolling out a client that sends `requestId` before the server accepts it breaks uploads. Ship the server first.
- **Stale replay state.** A replay returns current state. A client that treats the response as the first result must tolerate the item being gone.
- **Memory append after commit.** Between commit and append nothing may await, otherwise a crash or refusal leaves a charge with no item. The only compensation is the refund path above (restart is OQ-195/196).
- **Information leak.** `price_changed` can include the current price in the body (`details`). That is a public value (PTS-02), so it is fine. Do not include the balance.

## Open questions

1. Is `requestId` required while points are off or the price is 0? Required always, or only when a price applies?
2. Is `expectedPrice` the total (upload + queue) for an upload? Does `price_changed` return the current total, and does an absent `expectedPrice` skip the check?
3. Order of `price_changed` against `not_enough_points`: the recommendation above is `price_changed` first. Is that OK?
4. Does a replay of an upload whose track was since deleted still return 200 with the first track, or 409/404?
5. Response field name: `spend` (as unlock) or `balance`? The caller's wording was "balance".
6. Should the refund on a failed append reuse `requestId` as its ref, or use a separate derived ref?
7. Same request id reused for a different `trackId` on the add route: 409 `not_allowed`, as unlock does at `unlock.ts:81-82`?

Relevant files, all under `/home/user/simap`: `src/app/api/rooms/[id]/music/queue/route.ts`, `src/app/api/rooms/[id]/music/queue/upload/route.ts`, `src/server/music/lounge.ts`, `src/server/music/lounge-upload.ts`, `src/server/music/library.ts`, `src/server/points/unlock.ts`, `src/server/points/ledger.ts`, `src/lib/validate/music.ts`, `src/lib/validate/points.ts`, `docs/spec-v1.md`.
