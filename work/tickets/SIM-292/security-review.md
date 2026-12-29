# Security review — SIM-292

## Attempt 1, branch claude/bold-cannon-pun4q7

**SIM-292 security review: no 🔴 or 🟡 findings, two 💭 notes. Nothing here blocks PASS.**

This was a static read of the current files. I had no shell, so I ran no tests and did not see the git diff. Test results are quoted from the impl log, not confirmed by me.

## Findings

**💭 1. `TUG_AVAILABLE` guards only the off → on change (no impact today)**
- **Where:** `/home/user/simap/src/server/tug/settings.ts:89-91`, and `readTugEnabled` at line 14
- **Risk:** if a row is already on, for example after a rollback from SIM-296, `readTugEnabled` returns true although the constant is false, and a PUT of `true` returns 200 without writing. No play route exists yet, so nothing can be exploited. A later image with the SIM-293 routes and the flag still false would accept paid plays for that org if it trusted this read alone.
- **Fix:** none here. SIM-293 must also require `TUG_AVAILABLE` when starting a play, or record the rollback case as accepted. The plan's Assumptions already say this.

**💭 2. Turning points off at the same moment can leave the game stored "on" (CWE-362, no impact today)**
- **Where:** `/home/user/simap/src/server/tug/settings.ts:92`
- **Risk:** the points row is read without a row lock, and the advisory lock covers only tug saves. An Admin can turn points off between this check and the commit, leaving `enabled = true` with points off. Turning points off after the game is on gives the same state, so this adds nothing new. SIM-282 note 1 is the same case.
- **Fix:** none here. SIM-293 must check points and the event ranking inside its own start transaction, as the plan says.

## Checked, no problem found

- **Who may read and write:** GET is `{ tier: "user" }` and PUT is `{ tier: "admin" }`, both through `withAuth`. A Manager or User gets 403 before the body is read or a service is called, and there is a test for it. Super-admin writes also get the access audit row.
- **R7:** 401/403 come only from the wrapper, before the handler runs. Domain refusals are 409, or 422 for the layout. The view is read again after the commit; if that read fails the answer is 500, never 401/403, and repeating the PUT is a no-op.
- **R6, org scope:**
  - Every query goes through `orgQuery` with the token's scope.
  - The room names and machine counts filter `f.org_id = $1` and join rooms on both `org_id` and `room_id`. Rows are grouped by the room's primary key, so counts cannot mix rooms or orgs.
  - The advisory lock key includes the org, and the upsert takes `org_id` only from the scope.
  - A DB test covers another org's row, machines and audit.
- **409 while `TUG_AVAILABLE` is false:** I found no way for a client to get around it.
  - The constant is a literal, not read from env or the request.
  - The validator accepts exactly `{ enabled: boolean }`, so an extra `available` key gives 400.
  - The route passes four arguments, and a test asserts that. The doc comment marks `available` as tests only.
  - `saveTugSettings` is the only production code that writes `tug_settings`.
  - Switching off skips both refusals, so it always works. This is tested with the default flag.
- **Audit:** one row in the same transaction, with the old and new value and the actor's sub. Refused or unchanged saves write none. The lock is its own statement before the read, so two parallel saves give one row; this is tested.
- **What members see:** the switch, two flags, and room code, name, disabled flag and machine count, sent with `no-store`. `updated_by` is not returned. Users never get disabled rooms, and both GET and the PUT response pass `ctx.tier`.
- **Limit of 10 machines:**
  - The check at `/home/user/simap/src/lib/validate/layout.ts:185` runs in the route's early validation and again in `saveRoomLayout` under the room's row lock.
  - `/home/user/simap/src/server/layout/save.ts:228` is the only production insert into `layout_fixtures`. A save replaces the room's whole set of placed fixtures, so parallel saves cannot add up past 10.
  - The busy keys `machine.tug.on.*` are registry variants, which the registry lookup excludes from placeable items, so they do not offer a way around the count.
  - The layout PUT is still Admin only.
- **R1:** the route is the only entry to the server code, `settings.ts` starts with `import "server-only"`, and the lib and UI files in scope import no server code.
- **UI clients:** `xidach-api.ts`, `xidach-state.ts` and `tug-api.ts` use the shared `apiFetch` with fixed paths. They handle no tokens, and the response is type-checked before use.
- **Dev pages:** `/dev/gaming` and `/dev/arena-limit` load their content only when `NODE_ENV === "development"` and otherwise call `notFound()`. They hold fixture data only and make no API calls. Query values only pick a fixture or fill a draft field.
- **Secrets:** none in the reviewed files.

**Not checked:** the UI components for the section, beyond confirming that `GamingSettingsPage.tsx:50` renders it only when `TUG_AVAILABLE` is true.

## Follow-ups (out of scope)
- **SIM-293:** apply notes 1 and 2 in the start transaction.
- **SIM-296:** when the constant becomes `true`, the "not available" DB tests must pass `false` explicitly; otherwise the refusal loses its coverage.
