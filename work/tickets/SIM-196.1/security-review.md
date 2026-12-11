# Security review — SIM-196.1

## Attempt 1

## Security review: SIM-196.1 (lounge refunds on drop paths and at day end)

I found nothing blocking (🔴) and nothing that should be fixed (🟡). I have three notes (💭) below. I could not run git, so I read the files named in the impl-log and the plan, not the diff.

### Findings
None at 🔴 or 🟡.

### What I checked
- **Cross-org refunds and the wrong member (R6): safe.**
  - Every refund goes through `writeMusicRefunds` (`src/server/points/music-charge.ts:122-147`).
  - That call uses `orgQuery`, which checks for `org_id = $1` and adds `scope.orgId` itself (`src/server/http/org-scope.ts:21-24`).
  - The insert joins `members m on m.org_id = $1 and m.id = x.member_id`, so a member id from another org writes nothing.
  - The member id and `paid` come only from the item in server memory. Memory is keyed by `(org, room)`. `syncLounges` only goes through `lounge.roomsOfOrg(org)` (`src/server/music/lounge.ts:750`).
- **Double refunds: safe.**
  - Every refund row uses `ref = item id`, `source = 'music_refund'` and `on conflict do nothing`. Item ids are `randomUUID()`, generated on the server.
  - In `normalizeLocked`, the day-end list and the trim list never cover the same item: a day roll leaves `state` undefined, so no trim runs (`lounge.ts:190-203`).
  - In `clearLoungeLocked` the two lists are also separate: a stale queue gives `sp.next` undefined (`lounge.ts:244-248`).
  - `writeDropRefunds` also removes duplicate item ids (`lounge.ts:157`).
  - Skip then hide, and any later path, hit the same ledger key, so the first writer wins.
- **Refunds minted by a client: no path found.**
  - A refund needs a live item in memory with `paid > 0`. `paid` comes only from `ch.paidQueue` after a committed charge (`lounge.ts:440`).
  - Every drop path removes the item from memory in the same room task, and nothing puts it back. Unhiding a track, marking the room again, re-enabling it or reading again cannot bring the item back.
  - A second read finds the queue empty or already settled, and `clearLoungeLocked` returns `false` when nothing is stored (`lounge.ts:243`).
- **Deactivated members: safe.** The single rule is the writer's `m.status = 'active'` join (`music-charge.ts:135`). It covers trim, clear and day end. An item dropped while its member is deactivated is removed from memory, so a later reactivation pays nothing.
- **Ids or PII in logs: none.** The only new log line is `{"event":"lounge_refund_failed"}` (`lounge.ts:170`). The caught error is not logged. `lounge_sync_failed` also carries no ids.
- **Errors after a commit and R7: safe.**
  - The post-commit callers are `disable.ts:213`, `rooms.ts:215`, `rooms.ts:345`, `library.ts:459` and `library.ts:543`.
  - They reach only `writeDropRefunds`, which catches every error, plus pure lib code and memory operations.
  - The only thing that can throw is `endOfWorkDate` on a malformed `workDate`, and `workDate` is always made by the server (`workDateUtc7`).
  - The `factsOf` read in `syncLounges` is inside its own try/catch (`lounge.ts:751-759`).
  - No 401/403 or domain code is added.
- **SQL injection: none.** All values are bound parameters (`unnest($2..$5)`). The only interpolated pieces are `${memberLock}` (two fixed strings set in code) and `visibleRoomSql(...)` (built in code). Both existed before this ticket and neither takes client input.

### Notes
1. 💭 **A GET now writes ledger rows.** `src/server/music/playback.ts:106-126` (through `readLoungeLocked` at `lounge.ts:220-224` and `clearLoungeLocked` at `playback.ts:123`) can write `music_refund` rows. Any member who can see the room can trigger it, and the refunds may go to other members. This is intended: OQ-196 says the first read of the new date writes them, and the plan's API contract states it. The risk is small:
   - The token travels as a bearer header, not a cookie, so another site cannot trigger the GET through the user's browser (no CSRF).
   - The writes are idempotent through the ledger key.
   - The reader cannot choose who is refunded or how much.

   No change needed. It should be stated in the PR so nobody later "fixes" the GET to be read-only and loses the day-end refunds.
2. 💭 **Plan A1: an uploader can get their queue price back by deleting their own track.** Path: `library.ts:543` → `syncLounges` → `normalizeLocked` trim (`lounge.ts:197-199`). The uploader gets back the full queue price of their own pending item, or half if it is already playing. In effect a member can cancel their own paid item this way, or hear most of it for half price. They cannot gain points overall: the upload price is never refunded, and the track is gone from the library. This is a spec decision for Ming, not a security issue.
3. 💭 **Refund timing differs from the existing Admin remove (plan A2).** `removeFromLounge` (`lounge.ts:714-731`, SIM-196) changes memory first and then writes the refund. The new paths write the refund first. Neither order can double-pay or mint a refund because of the ledger key. The follow-up to align them is already recorded in the impl-log.

### Follow-ups (out of scope)
- Align `removeFromLounge` with the write-first order and route it through `writeDropRefunds` (impl-log follow-up, plan A2).
- Ming to confirm or overrule A1 (the uploader is refunded when deleting their own track).
