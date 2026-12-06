# SIM-134 security review — security-ai-generated-code-auditor

## Attempt 1

**Security review of SIM-134, attempt 1 (branch ticket/SIM-134)**

**Verdict: no 🔴 blockers and no 🟡 should-fix findings.** Holder-only enforcement, SIM-051 non-disclosure, R6 scoping, R7 status discipline and the body caps all hold. There are four 💭 notes below. Two of them come from the shared single-action core and are worth a follow-up.

I could only use Read, Grep and Glob in this session. So I did not run `git diff` or the check commands, and I am not confirming that the checks are green. Please run `pnpm test` and `pnpm test:db` before giving a PASS (R5).

**What I checked, by focus area**

1. **Holder-only for every tier**
   - The three services take no tier argument. Each one calls the locked core with the hard-coded tier `"user"`: `/home/user/simap/src/server/devices/bulk.ts:144`, `:170` and `:211`.
   - With tier `"user"`, `hiddenFromActor` (`/home/user/simap/src/lib/devices/visibility.ts:10-14`) treats every device the caller does not own as not found. It runs under the device lock, before any write:
     - `/home/user/simap/src/server/devices/handoffs.ts:168` (transfer)
     - `/home/user/simap/src/server/devices/handoffs.ts:244` (return)
     - `/home/user/simap/src/server/devices/devices.ts:340` (placement)
   - The routes pass only `ctx.scope` and `ctx.sub`, never the caller's tier. A Manager or Admin therefore cannot act on anyone else's device.
   - Tests that prove it:
     - `/home/user/simap/src/server/devices/bulk.server.test.ts:237-249` asserts tier `"user"` for all three actions.
     - The DB tests at `/home/user/simap/src/server/devices/bulk.db.test.ts:309` (return) and `:465` (placement) use a Manager-role caller.

2. **SIM-051 non-disclosure (not_found for devices the caller does not hold)**
   - A device held by another member, an org-inventory device, a device in another org and an unknown id all fail with the same `Abort(notFound)`.
   - The decide functions never return 401 or 403. I grepped `src/lib/devices` for `40[13]` and `forbidden` and found nothing.
   - Only small, race-only leaks remain (notes 1 and 2).

3. **R6 org scoping**
   - Every new query goes through `orgQuery` with `org_id = $1`:
     - `bulk.ts:159-164` (recipient lookup)
     - `bulk.ts:191-198` (seat check; the join repeats `r.org_id = s.org_id`)
     - every query in the cores
   - Inserts use the existing select-from-subselect pattern that satisfies the org guard.
   - A seat in another org gives a whole-request 422 `not_found`. A device in another org is skipped as `not_found`.

4. **R7 (401/403 only from withAuth, never after a write)**
   - All three routes use `withAuth(..., { tier: "user" })`.
   - The handlers only return 503, 422 or 200. The service status is always 422 (`not_allowed`, `invalid_recipient`, `member_not_assignable`, `not_found`, `room_disabled`, `seat_not_yours`).
   - Every whole-request refusal is decided before the first device transaction:
     - `bulk.ts:141-142`, `:156-165` and `:188-202`
     - The return route: `/home/user/simap/src/app/api/devices/mine/bulk/return/route.ts:17-22` (transfer and placement routes are the same)
   - Refusals inside a device transaction become skip codes inside the 200 report, not HTTP statuses.
   - A real DB error is rethrown and becomes a 500, not a 401/403. So `apiFetch` will not repeat the request.

5. **Body caps**
   - All three routes read the body with `readJson(req, BULK_BODY_MAX_BYTES)`, which is 131,072 bytes (`/home/user/simap/src/lib/devices/bulk.ts:3`). That is enough for 1,000 UUIDs plus a note.
   - The id count is checked before dedupe: `/home/user/simap/src/lib/validate/device-bulk.ts:44-45`.

6. **Input validation**
   - Unknown keys are rejected by the existing validators:
     - `validateHandoffStart`: `/home/user/simap/src/lib/validate/device.ts:205-212`
     - `validatePlacementPut`: `device.ts:42`
   - A `kind` key from the client is rejected explicitly (`device-bulk.ts:79` and `:92`), as is an `expectedSeatId` key (`device-bulk.ts:105`). The client cannot switch a return into an extension or a transfer.
   - Ids must be canonical UUIDs. `toMemberId` must be a canonical UUID. The note is length-capped by `DEVICE_LIMITS.note`.
   - JSON `__proto__` keys are safe: object spread creates own properties, and those keys are rejected as extra keys anyway.
   - Logs carry no secrets and no note text (`bulk.ts:46` logs only the action).

**Notes (💭)**

1. **💭 `/home/user/simap/src/server/devices/devices.ts:312-314` (placement core, comes from the single path)**
   - Risk: the `room_disabled` refusal runs before the holder check at `:340`. If the caller's own room is disabled while a batch is running, a device held by someone else is skipped as `room_disabled` instead of `not_found`. That tells the caller the id exists.
   - It is race-only and mostly outside the attacker's control, and the bulk route's up-front check (`bulk.ts:200`) makes it unlikely.
   - Fix (follow-up): move the holder check before the room and seat lookups (see note 3), or map the core's `room_disabled` to `not_found` when the device is hidden from the actor.

2. **💭 `/home/user/simap/src/server/devices/bulk.ts:44` (`busy` on lock timeout)**
   - Risk: an id that exists and is locked by another transaction comes back as `busy`, while an unknown id comes back as `not_found`. This is a timing-dependent oracle for whether a device exists in the org. The impact is low, because device ids are random UUIDs that the caller cannot list.
   - Fix (optional): accept and document it, or report `busy` only for devices the caller held at an unlocked first read.

3. **💭 `/home/user/simap/src/server/devices/devices.ts:285-325` (lock amplification on devices the caller does not hold)**
   - Risk: before the holder check at `:340`, the placement core locks the device's current seat `FOR UPDATE` and its room `for share`. A User sending 1,000 ids of other members' placed devices takes sequential locks on other people's seats (up to the 5 s lock timeout each). That can briefly block their placement and occupancy writes.
   - The transfer and return cores also take `FOR UPDATE` on devices the caller does not hold (`handoffs.ts:164` and `:240`), though only briefly.
   - Fix (follow-up, opt-in so the single path is unchanged): in `placeDeviceLocked`, read `owner_id` in the unlocked first read at `:288`. When `opts.expectFirstRead` is set and `hiddenFromActor("user", owner_id, me)` is true, `throw new Abort(notFound)` before locking any seat. The locked recheck at `:340` stays as it is. An early negative answer is safe.

4. **💭 Test coverage gap: `/home/user/simap/src/server/devices/bulk.db.test.ts`**
   - There is a DB case with a Manager-role caller for return (`:309`) and placement (`:465`), but none for transfer.
   - There is an other-org device case only for return (`:319`).
   - The unit test at `bulk.server.test.ts:237-249` already guards the tier for all three actions, so this is defence in depth only.
   - Fix: add a transfer case with a Manager-role caller and an other-org device id, both expecting `not_found` and no handoff or audit row.

**Follow-ups (out of scope)**
- Holder check before any lock in `placeDeviceLocked` (notes 1 and 3), as its own ticket because it touches the single-action path.
- No rate limit on the bulk endpoints. Any member can start 1,000 sequential transactions per request. A return batch also fans out up to 1,000 times the number of Manager+ members in notifications (plan assumption A1). This is bounded by what the caller holds, but worth watching. A per-batch notification kind needs an R2 migration.

**Files reviewed**
- `/home/user/simap/src/server/devices/bulk.ts`
- `/home/user/simap/src/server/devices/handoffs.ts`
- `/home/user/simap/src/server/devices/devices.ts`
- `/home/user/simap/src/lib/validate/device-bulk.ts`
- `/home/user/simap/src/lib/validate/device.ts`
- `/home/user/simap/src/lib/devices/visibility.ts`
- `/home/user/simap/src/lib/devices/handoff-rules.ts`
- `/home/user/simap/src/app/api/devices/mine/bulk/return/route.ts`
- `/home/user/simap/src/app/api/devices/mine/bulk/transfer/route.ts`
- `/home/user/simap/src/app/api/devices/mine/bulk/placement/route.ts`
