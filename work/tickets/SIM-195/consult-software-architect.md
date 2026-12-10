# Consult — software-architect — SIM-195 (2026-12-10)

## SIM-195 architect consult (read-only)

### Findings
1. **The add path today checks in the wrong order for D183.** `addToLounge` (`src/server/music/lounge.ts:253-338`) commits the check transaction first (267-319). Only after that does it normalise the queue and run the queue refusals (`planAdd`, 322-330). D183 needs the queue refusals to run before the charge commit.
2. **A naive lock upgrade would deadlock.** `checkInLocked` locks the member row `for share` (`lounge.ts:217`). If the add then also took `for no key update` in the same transaction, two parallel adds by one member (two rooms, so two room tasks) could both hold the share lock and both wait to upgrade. Postgres would abort one of them with a deadlock error (40P01), which surfaces as a 500. The ticket's "checkInLocked lock upgrade" must mean taking the stronger lock the first time, not upgrading inside the transaction.
3. **Lock order around `simap.music` is safe today.**
   - `pg_advisory_xact_lock('simap.music:'…)` is taken only by `storeTrack` (`library.ts:105`, `:162`), as the first statement of its own transaction.
   - The upload preflight's member lock (`lounge.ts:366`) is in a transaction that commits before Drive.
   - `uploadToLounge` calls `storeTrack` outside any transaction and outside any room task (`lounge-upload.ts:29`).
   - No other path takes `simap.music` (the jukebox uses a separate key, `playlist-sql.ts:13`). So no path holds the member row and then waits on `simap.music`.
4. **Other paths that lock the member row don't create a cycle.** These lock it `for no key update` or stronger: presence (`presence.ts:92,277,461`), chat (`chat.ts:115,427`), look (`look.ts:60,143`), push. None of them then takes a `music_tracks` row or `simap.music`. Room disable takes the member row `for key share` (`disable.ts:92`), which is compatible.
5. **Every other lounge queue write already runs under the room task.** That covers `normalizeLocked`, `syncLounges` (`:494`), `clearLounge` (`:194`) and `reserve`. `reservation.release()` runs outside the task (`route.ts:70`), but it only shrinks `reserved`, so a plan computed earlier stays valid.
6. **The upload has no request id or price field today.** `parseUploadQuery` takes exact keys (`src/lib/validate/music.ts:39-51`). The add route reuses `validatePlaylistAddBody` (`queue/route.ts:21`).
7. **The ledger can't point to a track.** Ledger rows have no link column (`ledger.ts:7-17`). So a `music_upload` row found by request id cannot lead back to its track, which an upload re-send needs.
8. **SIM-194 is not merged in this tree.** `music_*` sources are missing from `src/lib/points/sources.ts` and the price fields from `settings.ts`. SIM-195 must branch after SIM-194.

### Recommendations
**R-a: Lock order for the add, one transaction, no in-transaction upgrade (acceptance criteria 1, 3, 4, 5).**
- Split a `lockMember(c, scope, sub, access, mode)` out of `checkInLocked`. The add uses `"no key update"`; the upload preflight keeps `"share"`.
- Order inside the room task, in one `withTx`:
  1. Track row `for share` (unchanged, `:281-300`).
  2. Member row `for no key update`.
  3. **Replay check:** if there is a `requestId` and a member, call `findLedgerRowByKey(c, …, "music_queue", requestId)`. If a row exists, return `{replay}` with nothing written. This is the same placement as `unlock.ts:71`: before the status refusals, so a re-send after checkout still gets the first result.
  4. The rest of `checkInLocked`: room `for share` and the presence refusals.
  5. Track 404 / hidden.
  6. `normalizeLocked(c, …)`, passing `c` rather than the pool so the request uses one connection.
  7. `planAdd({id: randomUUID(), …, paid})`, which returns `already_queued`, `queue_limit` or `queue_full`.
  8. Read the settings. Points off or queue price 0 means `paid = 0` and no ledger row.
  9. `expectedPrice` given and different from the price: 409 `price_changed`.
  10. Balance short: 422 `not_enough_points`.
  11. `insertLedgerRow(-price, "music_queue", ref=requestId, reason=title, actor=sub)`. If it returns `inserted:false`, throw (the key was already checked under the member lock).
- After `await withTx` resolves, synchronously and with no await: `lounge.set(org, roomId, plan.next)`, signal, then build the response.
- Refusals return from inside the callback with no writes. A `withTx` commit with nothing written is fine.
- Optional defensive line: check `lounge.get(org, roomId) === n.state` before the set. It should always be true. If not, re-plan synchronously, and refund if that re-plan refuses.
- Resulting lock order: add is track → member → room. Upload is `simap.music` → member. Presence is member → seat/room. No cycles.

**R-b: Item shape (OQ-200).**
- `LoungeItem` gains `paid: number` (`src/lib/music/lounge.ts:7`). The existing `id` (a random UUID) is the item id used as the `music_refund` ref.
- `trim` and `removeItem` keep item objects whole, so `paid` survives. Don't add `paid` to `LoungeItemDto` here; that is SIM-198.

**R-c: Where the upload charge hooks in (acceptance criteria 2, 3).**
- Put the logic in a new `src/server/points/music-charge.ts`: settings and prices, `price_changed`, balance, ledger rows. Both `lounge.ts` and `library.ts` import it. It must not import music, to avoid a cycle (`library.ts` already imports `lounge.ts`).
- Extend `storeTrack`'s `o` with an optional `charge?: { preflight(db), inTx(c, trackId) }`. `uploadTrack` (Admin) passes none.
  - **Preflight:** in `storeTrack`'s early phase after `refusal(db)` (`library.ts:139-140`), with no lock. Returns `price_changed` or `not_enough_points` before Drive.
  - **Authoritative:** in the transaction after `LOCK` and the late refusal (`:162-164`), before the track insert: member `for no key update`, settings, `price_changed`, balance against upload price plus queue price. Then insert the track, `music_upload` (−upload price) and `music_queue` (−queue price), both with `ref = requestId`, skipping any price of 0, then the audit row.
  - A refusal here returns through the existing `discardFile` path (`:197-198`), so the Drive file is removed. A throw goes through `settleAfterInsertFailure` as today.
- Spec order conflict: the ticket says the balance preflight runs "before the body". Spec PRE-15 (`spec-v1.md:1961-1965`) puts the balance after the `audio_*`, `library_full` and `member_quota` checks, which need the body. **The spec wins.** The preflight goes in `storeTrack`'s early phase, still before any Drive call.

**R-d: Upload re-send idempotency (spec line 2421-2422: "looked up before the Drive write").**
- The ledger can't lead to the track (Finding 7), so I propose a deterministic track id: `trackId = uuidFromHash(sha256("simap.music.upload:" + org + ":" + sub + ":" + requestId))`.
  - Use version 8 with the variant bits set; `isCanonicalUuid` accepts `[1-8]` (`uuid.ts:1`).
  - Only when `requestId` is present; otherwise keep `randomUUID()` (`library.ts:142`).
  - Org and sub in the hash mean no cross-org primary-key collisions and no existence oracle (R6).
- **Route:** before `reserveLoungeUpload` (`route.ts:36`), look up `music_tracks where org_id and id = derived`. If found, answer with the first result (track DTO plus current state), with no body read, no reservation and no append.
- **Inside the transaction under `LOCK`:** re-check the derived id first. Two parallel re-sends then serialise. The second discards its own Drive file and returns the replay, with no primary-key-violation 500.
- `uploadToLounge` must not append on a replay. A replay of a track that has already finished playing would otherwise re-queue it for free.
- This works with points off and with price 0 too.
- Alternative (cleaner but High path): a `request_id` column on `music_tracks` with unique `(org_id, uploaded_by, request_id)`. That adds a migration (R2), so it belongs in SIM-194 or a new expand migration.

**R-e: Refund when the append fails after commit (D183, OQ-195).**
- Mint the upload's item id in `uploadToLounge` before `storeTrack` and pass it to `appendUploadedTrack`. That function currently mints its own (`lounge.ts:414`).
- Return a distinct outcome `{queued:false, reason}` from all three post-commit failure branches: 404 (`:407`), not a lounge or disabled (`:408`), and plan refused (`:422-426`).
- Also wrap the `appendUploadedTrack` call in a try/catch for throws.
- On any of these, if `paid > 0`, call `insertLedgerRow({memberId: reservation.member.id, amount: +queuePricePaid, source: "music_refund", ref: itemId, actor: "system"})`.
  - Use a single autocommit statement outside the room task. No member lock is needed for a positive row.
  - The `(member, music_refund, itemId)` key matches SIM-196's one-refund-per-item, so a double refund is impossible.
  - The upload price is never refunded.
- If the refund insert fails, log `{event: "music_refund_failed"}` with no ids. Support handles it with an Admin grant.
- The add path needs no refund branch: `lounge.set` is synchronous right after the commit. The only loss is a crash or an unknown commit outcome, which D183 accepts.

**R-f: Validators (acceptance criterion 5).**
- New `validateLoungeAddBody`: exact keys `trackId`, optional `requestId` (canonical UUID) and optional `expectedPrice` (integer 0-1000).
- `parseUploadQuery` gains the same two optional keys.
- All refusals stay 404/409/422 from the service. No 401/403 after the wrapper (R7).

### Risks
- The member row lock `for no key update` now serialises adds with presence, chat, push and look writes for that member. These are short transactions and the ticket accepts it. The add also holds the member lock during `normalizeLocked`'s reads (`lounge.ts:88-129`); keep those reads on `c`.
- `simap.music` is org-wide. While an upload waits for a member row held by that member's presence write or add, all of the org's uploads queue briefly.
- If a commit succeeds but the client sees an error, a re-send returns the state with no item and no refund (same class as the accepted crash loss).
- If the add commits across UTC+7 midnight, `plan.next` carries the old work date. It is dropped on the next read and refunded by SIM-196's day-end logic. Make sure SIM-196 handles that.
- A parallel upload re-send holds a second reservation during preflight and could get a false `queue_limit`. The derived-id check before `reserveLoungeUpload` keeps that window small.

### Open questions
1. If `requestId` is missing while a price applies (the current UI won't send one until SIM-198), should the server mint one (charge without replay protection) or refuse with 400 `invalid_request`? I recommend minting one, so "points on" doesn't break today's panel.
2. Is the upload's `expectedPrice` one total (upload + queue) or two fields? I recommend one total, since that is what the UI shows ("Upload and queue · 2 cookies").
3. Which order for `price_changed` vs `not_enough_points`? I recommend `price_changed` first, after every PRE-15 refusal.
4. Deterministic track id (no migration) or a `request_id` column (migration, High path)? I recommend the deterministic id. The orchestrator should check it with Ming if a schema change is preferred.
5. When an add re-send finds the prior row but the item is no longer in the queue, return 200 with the current state and no re-append? I recommend yes: it can't tell "played" from "lost".
6. Should the settings row be read `for share` in the charge transactions so an Admin price edit waits? It is not required: the member is charged the price they were checked against.

Files: `/home/user/simap/src/server/music/lounge.ts`, `/home/user/simap/src/server/music/library.ts`, `/home/user/simap/src/server/music/lounge-upload.ts`, `/home/user/simap/src/server/music/lounge-store.ts`, `/home/user/simap/src/lib/music/lounge.ts`, `/home/user/simap/src/app/api/rooms/[id]/music/queue/route.ts`, `/home/user/simap/src/app/api/rooms/[id]/music/queue/upload/route.ts`, `/home/user/simap/src/lib/validate/music.ts`, `/home/user/simap/src/server/points/unlock.ts`, `/home/user/simap/src/server/points/ledger.ts`, `/home/user/simap/docs/spec-v1.md` (lines 1946-1969, 2415-2423, 3321-3333).
