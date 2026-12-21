# Consult — api-platform-engineer (SIM-258)

**SIM-258 consult: POST /api/points/gifts contract.** This is read-only, so nothing was edited.

## Findings
- The kudos route is `src/app/api/kudos/route.ts` and the service is `sendKudos` in `src/server/points/kudos.ts`. It is not under `/api/points/`.
  - Route shape: `withAuth(..., {tier:"user"})`, then `readJson` (400 `invalid_request`), a validator, `getPool` (503 `unavailable`), the service, and `Response.json(value, {status, headers: NO_STORE})`. Domain errors go through `apiError(status, code)`, which gives `{error:{code}}`. Kudos adds `cap` and `remaining` only for its budget errors.
  - Validator: `validateKudosBody` in `src/lib/validate/points.ts` uses `hasExactKeys` and `isCanonicalUuid`. It returns `field:"body"` for malformed input (400) and `field:"reason"` for a bad reason (422).
- Request id handling (D168): the browser request id is the kudos id and the ledger `ref`.
  - The replay lookup runs before the recipient checks, so a replay still works when the limits are used up or the recipient has since left.
  - A replay by the same sender returns 200 with the first result.
  - A replay by a different sender returns 409 `not_allowed`. The insert uses `on conflict (org_id, id) do nothing`, then a second replay lookup.
- Lock pattern: kudos takes `pg_advisory_xact_lock(hashtextextended('simap.kudos_send:'||org||':'||sub))` first. Then it reads settings, then the sender row with `for key share`.
  - That lock is on the sender sub, not the member id.
  - The gift balance check must serialize with every other spend (`music-charge.ts`, `unlock.ts`, lottery tickets). I did not read how those lock, so check that the gift service takes the same lock they use.
- Notifications: `kudosReceived(memberId, ledgerId, {amount, sender})` in `src/lib/notifications/build.ts` uses kind `kudos_received`, entityType `"points"` and entityId = the ledger id. The sender name is capped at `SENDER_MAX`.
  - Kinds live in the `as const` list in `src/lib/notifications/types.ts`. `payload.excerpt` already exists for a message excerpt.
  - Adding a kind touches `build.ts`, `types.ts`, `src/ui/copy/notifications.ts`, `notifications-state.ts`, the DB check or enum on notification kinds (if one exists) and their tests.
- Message validation: `pointsReason` (NFC, trim, one line, 1–200 code points, control-character check) is the model. A gift message is optional, so it needs a variant that returns null for empty.
- History: `HISTORY_COLUMNS` in `src/server/points/history.ts` selects `l.source`, `l.reason`, `l.actor` and the actor name, and never selects `ref`. For grants it deliberately hides the giver (D217).
  - A gift row needs the other member's name and the message, which `ref` alone cannot give.
  - The gift id equals the request id, which equals the ledger `ref`, so a join to `cookie_gifts` on `g.org_id = l.org_id and g.id = l.ref::uuid` works. Do this only for `source in ('gift_sent','gift_received')` so the `uuid` cast cannot fail on other refs.
- Spec PTS-16 (docs/spec-v1.md:3433–3460) already fixes the refusals, the writes and the message rule.

## Recommendations
1. Path and body. Use `POST /api/points/gifts`, as the ticket says. The kudos path has no `points/` prefix, but the other points routes (`grants`, `ranking`, `me`) do, so the ticket path is consistent with its siblings.
   - Request body `{ memberId, amount, message?, requestId }`. It is strict: `hasExactKeys` with `message` allowed only when present, the same way `validateUnlockBody` handles `expectedPrice`.
   - Use camelCase to match kudos.
   - Add `validateGiftBody` and `GiftInput` in `src/lib/validate/points.ts`.
   - A bad uuid or key set gives 400 `invalid_request`.
   - A bad amount gives 422 `invalid_amount`. Check the code that grants use for a non-positive amount and reuse it instead of inventing one.
   - A bad message gives 422 `invalid_message`. Check for an existing code before adding one.
   - The amount must be an integer from 1 up to the existing amount cap, so it stays inside int range.
2. Request id. `requestId` is a canonical UUID and is also the `cookie_gifts.id`, as with kudos.
   - Spec §4 says "unique (org, request id)". The simplest fit with D168 is to make the request id the primary key `(org_id, id)`, or else keep a separate `request_id` column with that unique constraint.
   - Ledger `ref` for both rows is the request id. The ledger probably has a unique (org, source, ref) or similar constraint, so the two rows get different sources and do not collide. Verify this against the ledger constraint before relying on it.
3. Response. Return `{ gift: { id, to: {id, displayName}, amount, message: string|null, createdAt }, balance }`.
   - Use 201 on first write.
   - Use 200 with the same body on a replay by the same sender, matching kudos.
   - Use 409 `not_allowed` if the id belongs to a gift from another sender.
   - Replay returns the first gift. For `balance`, either return the current balance (as kudos recomputes its budget on replay) or omit it. I suggest the current balance, computed the same way as the insert path, for consistency with kudos.
   - Send `Cache-Control: no-store`.
4. Refusal order. Follow the kudos order, and put the lock before everything.
   1. Auth wrapper (401/403 only here, before any side effect).
   2. 400 body and 422 field validation.
   3. 503 unavailable.
   4. In the transaction, take the sender lock, then read settings. Points off gives 409 `points_off`.
   5. Load the sender. A super_admin with no member row gives 422 `no_linked_member`, the same as kudos.
   6. Replay lookup: the same sender gets 200, a different sender gets 409 `not_allowed`.
   7. Load the recipient in the scope org with `for key share`. Not found, inactive, leaving, a pending removal, an invited member or another org all give 422 `not_found`. Do not reuse `member_not_assignable` for the recipient, because the spec says `not_found`.
   8. `to.id === sender.id` gives 422 `self_gift`. Spec lists `self_gift` first, so decide whether to check self before the recipient lookup: `self_gift` before `not_found` leaks nothing, since the sender knows their own id. I recommend self first, which is cheaper, and the unit test should pin it.
   9. Sender not active gives 422 `member_not_assignable` or similar. The spec says any active member gives, so pick an existing code and document it.
   10. Balance below the amount gives 422 `not_enough_points`, with `{balance}` or similar in the error body only if the UI needs it. SIM-259 may want it, so consider `{error:{code, balance}}` the way kudos adds `cap`.
   11. Writes: gift insert, two ledger rows, audit, notification, in that order, nothing refusable after the insert.
5. Notification. Add a new kind `gift_received` rather than reusing `kudos_received`, because the copy differs ("gave you N cookies") and the message must be shown.
   - Builder `giftReceived(memberId, ledgerId, {amount, sender, message})`. Put the message in `excerpt` (cap it) and the sender name in `sender`. Use entityType `"points"` and entityId = the recipient's `gift_received` ledger id, as kudos does.
   - Update the kind list, the UI copy and the tests that enumerate kinds.
6. History row shape. Keep the existing columns and add a `gift` member to the item, only for gift rows: `{ counterpart: { id, displayName }, message }`. The counterpart is the recipient for `gift_sent` and the giver for `gift_received`.
   - `l.reason` can hold the message (as kudos stores its reason), which keeps the old image working and lets history show the message without a join. Still join `cookie_gifts` and members for the other member's name, because the ledger has no counterpart column.
   - `HISTORY_COLUMNS` needs the join added to its callers, so check every query that uses it.
   - Reversal logic: a gift cannot be reversed (sender take-back is out of scope), so make sure the reverse and bulk-reverse paths refuse these sources. Check how `reverses` is validated.
7. Sources. Add `gift_sent` and `gift_received` to the ledger source check and the sign check, to `src/lib/points/sources.ts` and to every SQL source list. The ticket flags the earned view and the lottery schema (`src/server/lottery/schema.db.test.ts` matches `kudos_received` and probably lists sources) as places to keep in sync. Grep for `'kudos'` in `db/migrations` and `src/**` to find them all.

## Risks
- The lock mismatch above: if gifts lock differently from the other spends, two concurrent operations can take the balance below 0.
- Lock order: take the sender lock first, and never hold a pair lock while taking a sender lock, as `kudos.ts` documents. A gift needs only the sender lock. Do not take a recipient lock, so there is no cycle with kudos.
- The `l.ref::uuid` cast in a history join will throw if a non-gift ref is not a UUID. Guard it with the source condition inside a `case` or in the join condition.
- Gift recipients and amounts feed the boards. Top Hoa Hậu and Kẻ hủy diệt cookie must scope by org and by month the same way the existing sources do, and Admin leaves the ranking (D187), so confirm `gift_received` to an Admin does not make them appear.
- A gift loop (A gives to B, B gives back) inflates both boards and "earned". Ming chose "Tính cả", so this is accepted, but record it in the PR.
- Notification kind: if the DB has a check constraint or enum on kinds, the expand migration must add the new kind before the new image runs, so the previous image keeps working.
- apiFetch re-sends once on 401/403 (R7), so any late 401/403 after the insert would duplicate a gift. The request id idempotency covers a repeat, but keep all auth checks before the transaction.

## Open questions
- Does the ledger already have a unique key on (org, source, ref) or only on (org, ref)? This decides whether both gift rows can share the request id as `ref`.
- Which error codes exist for a bad amount and a bad message? Reuse them, or add `invalid_amount` and `invalid_message`?
- Should the `not_enough_points` error carry the balance?
- Should the response include `balance`, and should a replay return the balance at replay time or the first balance?
- What is the maximum amount per gift? The spec says only whole and positive.
- Where do the audit rows for grants get written (which action name)? Reuse that helper, with an action such as `points.gift`.
- Does a member with `members.tier` Admin still gift and receive, given D187 leaves Admins out of the cookie ranking?

Files read: work/tickets/SIM-258/ticket.md, src/app/api/kudos/route.ts, src/server/points/kudos.ts, src/lib/validate/points.ts, src/lib/notifications/build.ts, src/lib/notifications/types.ts, src/server/points/history.ts, docs/spec-v1.md (lines 3433–3460).
