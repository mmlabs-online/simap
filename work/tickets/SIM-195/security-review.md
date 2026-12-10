# Security review — SIM-195

## Attempt 1
## SIM-195 security review, attempt 1: PASS from a security standpoint (no blockers)

I found no blocker. One should-fix (🟡) for a client-triggerable 500 that is rare and only hurts the caller. Everything else you asked about checks out (🟢). I could only read code, so I did not run any checks or tests; the green check results come from impl-log.md.

### Findings

**🟡 1. Reusing an add's requestId on an upload gives a 500 after the Drive write**
- Where: `/home/user/wt-SIM-195/src/server/points/music-charge.ts:77` and `/home/user/wt-SIM-195/src/server/music/library.ts:173-174, 214-217, 247-250`.
- Both an add and an upload write a `music_queue` row with ref = requestId. Suppose a member sends an upload with a requestId they already used for an add. Nothing in the early path catches it:
  - the route's early replay does not match, because there is no track with that deterministic id;
  - `preflightMusicCharge` only checks price and balance.
- So the file is written to Drive. Then in the transaction `insertLedgerRow` returns `inserted: false` on `points_ledger_org_member_source_ref_key`, and `chargeMusic` throws "music charge: ledger insert conflict".
- What happens next is safe but wrong:
  - `inserted` is still false, so `discardFile` deletes the Drive file.
  - The transaction rolls back, so nothing is charged.
  - The `finally` releases the reservation.
  - The member gets a 500, where the rule says a refusal should be a 4xx (R7 spirit).
- No overspend and no leak, but a client can cause a pointless Drive round-trip plus a 500.
- Fix: in `storeTrack`'s early phase, when `o.charge` is set, call `findLedgerRowByKey(db, scope, memberId, "music_queue", ref)` (and `"music_upload"`). If a row exists and there is no track, return a 409/422 domain refusal before the Drive write. Re-check the same thing in the transaction after `lockMemberForCharge` instead of throwing. Add a DB test for "upload re-uses an add's requestId".
- The reverse case is harmless: an add that re-uses an upload's requestId finds the upload's `music_queue` row and answers 200 with the current state. Nothing is charged and nothing is queued (`lounge.ts:343-349`).

**💭 2. Rare double benefit if something throws after `lounge.set` in `appendUploadedTrack`**
- Where: `/home/user/wt-SIM-195/src/server/music/lounge-upload.ts:91-94` with `/home/user/wt-SIM-195/src/server/music/lounge.ts:510-520`.
- If `signalRoomLocal`, the facts writes or `dtoOf` throw after `lounge.set`, the caller refunds `paidQueue` even though the item is already queued. The member gets a free queue slot.
- These calls are in-memory and should not throw. Note only; a fix could be a `queued` flag set right after `lounge.set`.

**💭 3. A track hidden after its first upload stops a re-send at the not_enough_points check**
- Where: `/home/user/wt-SIM-195/src/server/music/library.ts:173-174`.
- The preflight runs before the in-transaction replay check. So a re-send that loses the race to the first request (both pass the route's early replay) can get 422 `not_enough_points` or 409 `price_changed` instead of the 200 replay.
- This is a correctness edge, not a security issue; the route's early replay covers the normal re-send.

### Confirmed safe (🟢)
- **Client cannot set price, amount or source.**
  - `musicChargePlan` (`/home/user/wt-SIM-195/src/lib/points/music-charge.ts:16-33`) takes prices from `readMusicPrices`, an org-scoped `points_settings` read (`/home/user/wt-SIM-195/src/server/points/music-charge.ts:23-34`).
  - `expectedPrice` is only compared exactly against the total, so it can trigger `price_changed` but never changes the amount.
  - Sources are fixed literals; amounts are server-side negatives.
  - The validators (`/home/user/wt-SIM-195/src/lib/validate/music.ts:59-97, 208-234`) use exact key sets, canonical uuids and integer bounds. The Admin `parseUploadQuery` stays strict.
- **No overspend.**
  - Add: the member row is locked `for no key update` from the start (`lounge.ts:230`, D183), then the balance is read and the row inserted in the same transaction (`lounge.ts:363`).
  - Upload: advisory lock, then `lockMemberForCharge`, then `chargeMusic` (`library.ts:196, 215-216`). The preflight only gives an early refusal; the authoritative check is inside the transaction.
  - This is the same lock as `unlock.ts:64`. Super-admins without a member row get `not_allowed` before any charge, so `memberId` always comes from the verified sub or the reservation, never from the body.
- **R6 scoping.**
  - Every new query goes through `orgQuery` with `org_id = $1`: prices, member lock, ledger insert and lookup, balance, `findUploadReplay`, the in-transaction id re-check.
  - The deterministic id (`/home/user/wt-SIM-195/src/server/music/upload-id.ts:9-18`) hashes org, sub and requestId with SHA-256. Even though `music_tracks` has a global primary key (`db/migrations/20261208170000_music.sql:31`), a caller can only produce ids under their own org and sub, so there is no cross-org or cross-member oracle.
  - `findUploadReplay` also filters `uploaded_by = sub` and `source = 'lounge'` (`library.ts:344`).
- **R7.**
  - No 401/403 in the changed routes; the new refusals are 409 `price_changed` and 422 `not_enough_points`, returned before any write.
  - The add refuses inside the transaction before the ledger insert. The upload refuses in the preflight before Drive, or in the transaction, where the rollback plus `discardFile` undo the Drive write.
  - `replayResponse` only passes through `readMusic`'s 404.
- **Replays leak nothing.**
  - Add replay looks up the ledger by the caller's own member id (`lounge.ts:346`). It runs only after the room 404 / `not_a_lounge` checks and only when a member row exists. It returns the room's public `dtoOf` state, the same as GET.
  - Upload replay returns only the caller's own track (`mine: true`; `toTrackDto` has no Drive id). A deleted upload answers 404.
  - `paid` stays server-side: `LoungeItem.paid` is not copied into `LoungeItemDto` (`lounge.ts:63-75`).
- **Drive cleanup on refusal.** Every exit after the Drive write cleans up: refusal, replay, or a throw before insert all call `discardFile`; a throw after insert goes through `settleAfterInsertFailure` (`library.ts:247-257`).
- **Refunds.** One `music_refund` per item (ref = itemId, actor `system`), using the amount paid rather than today's price. A failure is logged as an event only (`music-charge.ts:95-112`).
- **Logs and secrets.**
  - New logs carry event names only (`music_refund_failed`, `lounge_add_not_queued`, `lounge_upload_not_queued`).
  - The `music_drive_orphan` log with trackId is unchanged from main (`/home/user/simap/src/server/music/library.ts:101, 221, 223`).
  - No new env vars, no secrets in code. `requestId` in the upload query string is not secret.

### Follow-ups (out of scope)
- Lock order between Admin track edit/delete (`library.ts:398, 495`, `for update`) and the add's track `for share` → member row path: worth an architect check for deadlocks. It is not a security issue.
