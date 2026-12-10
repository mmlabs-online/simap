# Consult — api-platform-engineer — SIM-196 (2026-12-10)

## SIM-196 consult: member skip route contract (API platform view, read-only)

Code state: SIM-194 and SIM-195 are not in the tree yet. `addToLounge` (`src/server/music/lounge.ts:253`) takes no `requestId` and charges nothing, and I found no `music_skip` or `music_refund` code. The contract below follows the spec and the SIM-195 shape the ticket assumes. Please confirm that shape after SIM-195 lands, especially the queue item's `id` and `paid` and the item's request id.

### Findings

- **Existing patterns to copy**
  - Jukebox skip is `src/app/api/rooms/[id]/music/skip/route.ts:6`, through `controlRoute` (`.../music/control.ts:14-36`). It is Admin-only, 422 `not_allowed` before anything else, and sends `trackId` in the body. It is not reusable for members: wrong tier gate and wrong identity (`trackId`, not the item id). Do not touch it.
  - Lounge add is `.../music/queue/route.ts:15-38`. It uses `withAuth({tier:"user"})`, the uuid check (404), `readJson` (400 `invalid_request`), the pool (503), then the service. It passes `ctx.scope`, `ctx.sub`, `ctx.access` and `ctx.tier`, and returns the `MusicStateDto` with `Cache-Control: no-store`.
  - Admin remove is `.../music/queue/[itemId]/route.ts:15-34`. A DELETE on the item that answers 200 with the current state when the item is gone. It already uses the `/queue/[itemId]` path, so `/queue/[itemId]/skip` fits.
  - `checkInLocked` (`lounge.ts:202-245`) already gives the full refusal order for skip, with the member row `for share`:
    - 404 `not_found` (room)
    - 409 `not_a_lounge`
    - 422 `not_allowed` (no member row, the D86 super-admin)
    - 409 `not_checked_in`
    - 422 `not_checked_in_here`
  - Request-id idempotency exists for unlock, in `src/server/points/unlock.ts:71` (`findLedgerRowByKey`). The body validator (`src/lib/validate/points.ts:135-142`, `hasExactKeys`, canonical uuid) is the template.
  - `expectedPrice` / `price_changed` is only specced (SIM-193, OQ-200). It is not implemented anywhere. OQ-200 says the add, upload and skip requests all carry the price the member saw, with a mismatch answered 409 `price_changed` and nothing charged.
  - `dtoOf` (`lounge.ts:55-86`) returns each queue item as `{id, track, addedBy:{memberId,name}, uploadedBy?, uploadedAt?}`. Nothing in it can name a skipper, because the in-memory item has no such field. `addedBy` is the owner, and PRE-15 shows it to everyone.

### Recommendations

1. **Path and method.** `POST /api/rooms/:id/music/queue/:itemId/skip`, wrapped in `withAuth({tier:"user"})` and placed next to the existing `[itemId]/route.ts`. Both ids go through `isCanonicalUuid`; a bad id is 404 `not_found`, as the sibling does.

2. **Body.** Strict `hasExactKeys`, like unlock:
   - `{ requestId: uuid, expectedPrice?: int 0..1000 }`.
   - `requestId` is required (D168). It is the ledger ref? No. Per OQ-199 the `music_skip` ref is the item id, so the request id is not a ledger key here. Under the spec the item id and the skip key already make a re-send harmless, and the stale 200 covers it. The cost is a validator field that nothing reads.
   - So make the body `{ expectedPrice?: int }` only, and drop `requestId`. Reason: with ref = item id, the (member, `music_skip`, item id) key and the "is it still playing" check already give at-most-once. A `requestId` would need a second lookup and one more ref space.
   - An empty body `{}` should be valid, so `readJson` must tolerate it. Unknown keys are 400.
   - `expectedPrice` is the price the member saw: the skip price for another's item, 0 for their own. It is optional (older clients work), as in SIM-193. If it is absent, charge the current price.

3. **Order inside the route and service (R7).**
   - Wrapper (401/403), then the id checks (404), the body (400) and the pool (503).
   - Then one `deps.queue.run(keyOf(org, room))` task, as in `removeFromLounge` (`lounge.ts:456`). Inside it:
     1. `normalizeLocked`. This also writes day-end refunds first (OQ-196).
     2. Check-in refusals (`checkInLocked`).
     3. If `itemId` is not the head: return 200 with the current state, with no charge, no row and no lock.
     4. If the head is the caller's own item: skip it and write no row.
     5. If it is another's item: points off gives 422 `not_allowed` (OQ-203). Otherwise run the points transaction.
   - The stale check (step 3) runs after the check-in refusals but before `price_changed` and `not_enough_points`. Otherwise a stale re-send could return 409 or 422 instead of the 200 no-op the spec requires.
   - All refusals come before the commit. After the commit, change the queue with no await between (OQ-194 (a)).

4. **Points transaction** (ticket scope). Lock the skipper `for no key update`, then:
   - Re-read the settings to get `skipPrice`.
   - Compare `expectedPrice` with it: mismatch is 409 `price_changed`, before any write.
   - Check the balance: 422 `not_enough_points`.
   - Insert `music_skip` (−price, ref = item id, skipper as actor), skipped if the price is 0.
   - Insert the owner's `music_refund` (ceil(paid/2), actor `system`, ref = item id), skipped if 0.
   - Treat a conflict on the unique key as "already skipped": return the stale 200 and write nothing.

5. **Code order.**
   - 409 `price_changed` runs before `not_enough_points`.
   - Both run after every domain refusal and after the stale no-op.
   - `price_changed` needs a copy string and a registry entry for error codes. Check where codes are listed, as SIM-193 does for unlock. SIM-193 is not built, so decide whether SIM-196 adds the code or waits for it.

6. **Response.**
   - Always 200 with the `MusicStateDto` of the room, `no-store`, the same shape as add and remove.
   - Do not add a body field that tells "skipped" from "no-op". The client sees the difference through the new state (the head changed or not).
   - For a real skip, return the state after the queue advances (`dtoOf` after `removeItem`/`settle`).
   - Add the skipper's new `spend` balance only if SIM-195 already does so for add. Copy whatever SIM-195 returns for the balance, for consistency. Unlock returns `{unlock, spend}`.
   - Never put the refund amount or the owner's id in the response.
   - If the room is not a lounge, answer 409 `not_a_lounge` as above. The remove route's "null value, answer with current state" path is only for Admin and must not be copied for members.

7. **Anonymity.**
   - The skipper must not appear in the response, the room state GET (`readMusic`, same `dtoOf`), the signal payload (`signalRoomLocal(org, room, "music")` carries no data, keep it so), logs or audit.
   - Keep skipper data out of the in-memory item. Do not add a `skippedBy` or "last skip" field to `LoungeState`.
   - The owner's history row has actor `system`. `src/server/points/history.ts` should label it "Your track was skipped" plus the title and drop the actor lookup for this source (PTS-10 says never who skipped). The skipper's own row shows their spend.
   - Never put the owner id and the skipper id together in any log line (PRE-15 forbids a member plus track pair). Timing and the refund write are the only side-channel; do not add a timestamp-matching field.

8. **R6.** Every query is scoped by `ctx.scope` (`orgQuery`). Another org's room is 404 through `visibleRoomSql`, and the lounge store is keyed by org. The refund row's `member_id` comes from the item's `memberId`, which was written under the same org. Add a DB test that a foreign org's room id gives 404 and writes no row.

9. **R7.** No 401/403 from the service. Domain refusals are 409/422 (`not_checked_in`, `not_checked_in_here`, `not_a_lounge`, `not_allowed`, `price_changed`, `not_enough_points`). The only 401/403 come from `withAuth`, before any write.

10. **Points off.**
    - Own item: skip works, free, no row.
    - Another's item: 422 `not_allowed`, before the balance check and before any DB write.
    - Check `settings.enabled` inside the transaction, as unlock does at `unlock.ts:69`. An org with no settings row counts as points off.
    - `expectedPrice` with points off is ignored for the own-item path (price 0).

11. **Keep `normalizeLocked` honest.** The skip service must call it first. Note that the ticket also makes `normalizeLocked`, `syncLounges` and `clearLoungeLocked` async DB writers (refunds). Do the day-end refund write before `trim` or `set` drops the items, exactly once, using the (owner, `music_refund`, item id) key.

### Risks

- A partial failure: the ledger commit succeeds, then the process crashes before the queue advances. The skipper is charged and the owner refunded, but the item stays. A re-send then finds the same head and hits the unique key, so it must return 200 and advance the queue anyway, not just no-op. Rather than treat the key conflict as "stale", treat it as "already paid" and still advance. This is OQ-194 (a)'s accepted risk; say so in the plan.
- The `price_changed` guard on skip is only worth doing if SIM-195 adds it on add. Check the SIM-195 plan: a different shape (a separate field name) would make the add and skip contracts inconsistent.
- A stale item id gives a 200 no-op. A client that gets 200 but sees no head change must not show "skipped". Define in the UI ticket (SIM-198) that it refreshes from the state.
- Hold the per-room lock across a DB transaction: other room reads wait during it. This already happens for add (see the comment at `lounge.ts:39-45`), so it is acceptable, but keep the transaction short and take locks in the documented order (track, member, room). Add the skipper-then-owner order if two rows are locked, or lock only the skipper and insert the refund with no lock on the owner.
- `noFacts` / read-time trim can drop an item whose owner is deactivated before the skip. Then the refund is skipped (nothing for a deactivated member) but the skipper's charge must also not be written. Decide: if the head disappears in `normalizeLocked`, the request is stale and charges nothing.
- Doc debt: the spec lists `price_changed` only in OQ-200. SIM-196 should add it to the PRE-15 or PTS-12 error lists in the plan, as SIM-193 does for PTS-09.

### Open questions

1. Is `requestId` wanted in the skip body? The spec (PTS-12 *Charge on add*) names it only for add and upload; the skip is keyed by item id (OQ-199). I recommend no `requestId`. Ming or the planner to confirm.
2. Should the 200 response carry the skipper's new balance, as unlock does? Depends on what SIM-195 returns for add.
3. SIM-193 and `price_changed`: does SIM-196 introduce the code, or depend on SIM-193? SIM-193 is not built.
4. A skipper whose own `expectedPrice` is 0 because the item looked like their own, while the head changed to another's item between their view and the request: this is the stale case (item id differs), so it is 200 no-op. Fine, but confirm that the stale check uses the item id and not the owner.

Files read: `/home/user/simap/work/tickets/SIM-196/ticket.md`, `/home/user/simap/docs/spec-v1.md` (PRE-15 at 1939-2004, PTS-12 at 2385-2457, OQ-194 to OQ-201 at 3282-3337), `/home/user/simap/src/app/api/rooms/[id]/music/control.ts`, `.../music/skip/route.ts`, `.../music/queue/route.ts`, `.../music/queue/[itemId]/route.ts`, `/home/user/simap/src/server/music/lounge.ts`, `/home/user/simap/src/server/points/unlock.ts`, `/home/user/simap/src/lib/validate/points.ts`.
