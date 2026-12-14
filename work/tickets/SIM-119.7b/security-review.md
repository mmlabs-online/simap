# SIM-119.7b security review

## Security review: SIM-119.7b `POST /api/rooms/from-plan` (head 078a9481, read-only)

**Verdict: PASS (security).** I found no blockers. There is one should-fix, but it is a weakness that already exists in the shared ROO-01 room validator, not something this ticket introduced, so it belongs in follow-ups. The other items are notes. I could not run anything here: no git and no checks, only file reads. So the check results below come from impl-log.md, not from me.

### What I checked and found sound
- **Authorization:** the route uses `withAuth(..., { tier: "admin" })` (/home/user/wt-SIM-119.7b/src/app/api/rooms/from-plan/route.ts:62). The token, org, tier and member gate are all checked before the handler runs. Every query in /home/user/wt-SIM-119.7b/src/server/rooms/from-plan.ts, `insertRoomTx` and `putPlanImageTx` goes through `orgQuery`, which requires `org_id = $1` and binds `scope.orgId` from the verified token. The insert takes `org_id` from that scope too (rooms.ts:115-118). I found no cross-org read or write.
- **Run binding (from-plan.ts:71-86):** one joined statement requires all of these to match: the same org, `r.id = runId`, `r.room_id = roomId`, `r.actor_sub = ctx.sub`, `step='size'`, `outcome='ok'`, `created_at > now() - 60 min` (DB clock), and a suggest audit row `ai_layout.generated` for the same org and run with `meta.newRoom='true'` and `meta.roomId = roomId`. Only the server writes those meta fields (runs.ts:86-90), and `roomId` comes from the server's `randomUUID` (plan-suggest.ts:54). So a client cannot pick its own room id without a matching run, and I found no IDOR. Both ids must be lowercase canonical UUIDs (`isCanonicalUuid`, room-from-plan.ts:45-46). That matters because `meta->>'runId'` / `meta->>'roomId'` are compared as text, and an uppercase variant could otherwise slip past the used check.
- **Single use and race safety:** the transaction takes `pg_advisory_xact_lock` on org + runId first (from-plan.ts:37-43), then runs the used check. Under READ COMMITTED each statement after the lock sees the earlier twin's committed `room.create` audit row, so twins produce one room. The used check is scoped to the org (from-plan.ts:44-51). A repeat by another actor gets 422. A repeat by the same actor reads `rooms` and the image metadata in the token's org only, so another org's room cannot leak. A deleted room gets 422. If the code is taken, the whole transaction rolls back, the run is not marked used, and the Admin can retry.
- **Image:** the route strips metadata again with `validateStaticImage` (which strips, then re-parses), hashes the stripped bytes, and compares the hash with `ai_layout_runs.image_sha256` before any write (route.ts:35-56, from-plan.ts:86). Suggest hashed the same stripped bytes the same way (plan-suggest route.ts:40-56). Only the stripped buffer reaches `putPlanImageTx`, so I found no way around the stripping. The stored width/height come from the re-parsed image and are tied to the run by the hash.
- **Limits come first:** `readJsonBody` refuses an oversized declared length and caps the size again while streaming. Then the shape and field checks give 400, the image length is checked before the base64 regex and decode (422), and then the image is validated, all before `getPool()`. `ROOM_FROM_PLAN_BODY_MAX` (base64 max + 8 KiB) leaves room for the worst-case escaped text fields.
- **w/h:** integers only, `AI_MIN_GRID` up to `LAYOUT_LIMITS.grid` (room-from-plan.ts:52-53).
- **R7:** after the auth wrapper the route only returns 400, 422, 503, 409, 200 and 201. Errors not mapped are rethrown, and `withAuth` turns them into a generic 500 `internal` that logs only the pg error code.
- **R3:** the new files have no console calls. The audit meta holds `source`, `runId`, `w`, `h` and `kept`, with no bytes or prompt. The plan-image audit holds width, height and size only. Error bodies carry a code or field name, nothing more.
- **Refactor:** `createRoom` still calls `insertRoomTx` with no `extra`, so `id` is random, the grid is null, `layout_version` is 0 and the meta is `{ code }`. `setPlanImage` still runs the same room lock, upsert and audit through `putPlanImageTx` and returns 404 when the room is not found. The `POST /api/rooms` and `PUT plan-image` routes are unchanged and still Admin-only (rooms/route.ts:34, [id]/plan-image/route.ts:52). The audit label only reads `meta.source`, and React escapes it.

### Findings

🟡 **Room text fields accept control and format characters** (pre-existing ROO-01, inherited here). /home/user/wt-SIM-119.7b/src/lib/validate/room.ts:27-45 (`name`, `optionalText`)
- **Risk:** `name`, `floor` and `description` only go through NFC + trim.
  - `\u0000` gets through and Postgres rejects it (22021), so the request returns a 500. The transaction rolls back, so nothing is written.
  - C0/C1 controls and bidi overrides (for example U+202E) get stored. They can make room names, seat views and audit lines look different from what they are.
- **Context:** the other validators in this codebase already refuse these characters (device.ts:83, map-item.ts:14, missions.ts:22).
- **Fix (follow-up, outside this ticket's plan per R4):** in `name()` and `optionalText()`, return invalid when `/[\p{Cc}\p{Cf}]/u` matches. Do this after NFC and trim, and allow nothing (no newline) for name and floor. Add tests for `\u0000`, `\u0007` and `‮`. It also covers `POST /api/rooms`, `PATCH`, and this route.

🟢 **The lock is keyed on runId, but the room PK is roomId.** from-plan.ts:40
- **Risk:** today this is safe, because suggest makes one random `roomId` per run, so run to roomId is 1:1. If a later change let several `newRoom` runs share a reserved id (for example "re-suggest for the same draft"), two different runs could race on one id. The rooms PK would still stop a second room, but that error is not mapped in `roomConflict`, so the client would get a 500.
- **Suggestion:** key the lock on `org + roomId` (or both ids), or note the 1:1 rule in the docblock so whoever breaks it knows.

🟢 **A PK collision on `rooms.id` returns a generic 500.** from-plan.ts:108-110, pg-error.ts:3. This can't happen while the rule above holds. It leaks nothing.

🟢 **A run with no recorded sha returns 409 `plan_image_changed`, not 422 `ai_run_invalid`** (from-plan.ts:86). This matches D204 as described in the log. It fails closed, so it is not a security problem.

🟢 **A repeat does not compare the body or image with the first confirm** (from-plan.ts:52-70). By design (D204), a repeat returns only the actor's own room in the token's org, so nothing leaks.

### Follow-ups
- Refuse control and format characters in the ROO-01 room validator (the 🟡 above), as its own ticket.
- Optionally move the advisory lock key to org + roomId to protect against future changes.

Files reviewed:
- /home/user/wt-SIM-119.7b/src/app/api/rooms/from-plan/route.ts
- /home/user/wt-SIM-119.7b/src/server/rooms/from-plan.ts
- /home/user/wt-SIM-119.7b/src/server/rooms/rooms.ts
- /home/user/wt-SIM-119.7b/src/server/rooms/pg-error.ts
- /home/user/wt-SIM-119.7b/src/server/layout/plan-image.ts
- /home/user/wt-SIM-119.7b/src/lib/validate/room-from-plan.ts
- /home/user/wt-SIM-119.7b/src/lib/validate/plan-suggest.ts
- /home/user/wt-SIM-119.7b/src/lib/validate/room.ts
- /home/user/wt-SIM-119.7b/src/lib/rooms/from-plan.ts
- /home/user/wt-SIM-119.7b/src/server/request/read-json.ts
- /home/user/wt-SIM-119.7b/src/server/http/with-auth.ts
- /home/user/wt-SIM-119.7b/src/server/http/org-scope.ts
- /home/user/wt-SIM-119.7b/src/server/layout-ai/plan-suggest.ts
- /home/user/wt-SIM-119.7b/src/server/layout-ai/runs.ts (grep only)
- /home/user/wt-SIM-119.7b/src/app/api/rooms/plan-suggest/route.ts
- /home/user/wt-SIM-119.7b/src/ui/copy/audit.ts
