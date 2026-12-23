## Attempt 1

# Security review: SIM-263, attempt 1

**Verdict: 1 blocker.** The settings GET shows disabled rooms to ordinary Users, which ROO-03 forbids. I found no other blocking problem in the areas you listed.

This was a static read of the code. I had no shell, so I did not run the tests, the build or a `git diff`. I read the current files, not a before/after comparison.

## Findings

### 🔴 1. Any member can read the code and name of disabled rooms (CWE-862 / CWE-200)
**Where:**
- `/home/user/simap/src/server/pet-battle/settings.ts:30-42` (`listArenas` has no visibility filter)
- `/home/user/simap/src/server/pet-battle/settings.ts:45-51` (`readPetBattleView` takes no tier)
- `/home/user/simap/src/app/api/pet-battles/settings/route.ts:18-20` (served at `tier: "user"`)

**Risk:**
- A signed-in User who calls `GET /api/pet-battles/settings` gets `{ roomCode, roomName, roomDisabled: true }` for every disabled room that has an arena.
- `docs/spec-v1.md:397-400` (ROO-03, D96) says Users never see a disabled room.
- `/home/user/simap/src/server/rooms/visibility.ts:7-13` calls `visibleRoomSql` "the one read rule for disabled rooms". This query skips it.
- Hiding the UI section in production does not help, because the API is live once merged.
- The impact is limited: same org only, and only code, name and disabled state. I still rate it a blocker because it breaks an explicit access rule.

**Why it was missed:**
- The plan assumes "members can already see room codes and names" (`plan.md:150`). That is false for disabled rooms.
- The query was modelled on `src/server/lottery/kiosk.ts`. There, the settings route is Admin-only, and the lottery state view returns `kiosk: null` plus a `kioskClosed` flag for a disabled room (`src/server/lottery/state.ts:263-275`).

**Fix:**
1. Give `listArenas` and `readPetBattleView` a `tier: Tier` parameter.
2. Add `and ${visibleRoomSql("r", tier)}` to the `where` clause in `listArenas`.
3. Pass `ctx.tier` from both GET and PUT in the route. Managers and Admins keep the flagged disabled rooms, so the Admin section does not change.
4. In `settings.db.test.ts` › arenas, assert that tier `user` gets only C401, and that `manager` and `admin` get both rooms. In `route.test.ts`, assert that the tier is passed through.

### 💭 2. Two Admins saving at once: the last save wins
**Where:** `/home/user/simap/src/server/pet-battle/settings.ts:64-97`

**Risk:** The advisory lock serialises saves, so the audit's old values are correct, including for the first save. The PUT replaces all three values and has no version check, so an Admin with a stale page can silently undo another Admin's change. The audit log shows it.

**Fix:** None needed here. If it matters later, send the loaded `updated_at` and answer 409 when it is stale.

### 💭 3. `enabled = true` can be stored while points are off
**Where:** `/home/user/simap/src/server/pet-battle/settings.ts:71-74`

**Risk:** Points can be turned off after battles were turned on, or while this save is in progress, because the save reads the points setting without locking it. The first case is intended and tested. It is harmless today because nothing acts on the setting yet.

**Fix:** None here. See the SIM-264 follow-up.

### 💭 4. The two dev pages have no production-guard test
**Where:** `/home/user/simap/src/app/dev/gaming/page.tsx:18-25`, `/home/user/simap/src/app/dev/arena-limit/page.tsx:5-15`

**Risk:** The guards are correct today, but nothing would catch their removal. Several sibling dev pages have a `page.test.tsx`; these two do not.

**Fix:** Add a small `page.test.tsx` for each that stubs `NODE_ENV` to `production` and expects `notFound()`.

## Checked, no problem found
- **Org scoping (R6):** every query uses `orgQuery` with `ctx.scope`. The arena join matches `org_id` on both tables, and no org id comes from the request.
- **Auth order (R7):** both handlers go through `withAuth`, which returns 401/403 before the handler runs. The handler's own refusals are 400, 409, 422 and 503. `points_off` is returned before any write to the settings or their audit row.
- **Admin-only writes:** PUT requires `tier: "admin"`. The settings are not used for authorization.
- **Input validation:** exact keys, strict types, integer ranges, and cap not below stake. The body is limited to 16 KiB. Database check constraints repeat both ranges and the cap rule. SQL values are bound parameters, and the only interpolated text is fixed column names.
- **Audit:** the row is written in the same transaction and holds the actor plus old and new values of the changed fields, with no secrets. A save that changes nothing writes no row, as the plan states.
- **`arena_limit`:** it is checked in the route and again under the room row lock, before any write (`src/server/layout/save.ts:74,175-181`). Each save replaces all sprite fixtures of the room and checks `layout_version`, so two concurrent saves cannot leave two arenas. In server code, `saveRoomLayout` is the only place I found that inserts fixtures directly.
- **Dev pages in production:** both return `notFound()` unless `NODE_ENV` is `development`, and they load their demo components only inside that branch. They use fixture or static data.
- **Secrets:** none in the files I read.

## Follow-ups (out of scope)
- **SIM-264:** check `pointsOn`, `enabled` and "room not disabled" inside the challenge and accept transactions. Do not rely on the stored `enabled` value alone. If it reuses `listArenas`, pass the tier.
- **SIM-267:** hiding the section is not a server lock. An Admin can already turn battles on through the API, and the plan accepts this. Before release, check for orgs that already have `enabled = true`.
- **AI room resize:** for a room that already has two arenas, `src/server/layout/resize.ts:72-86` answers 409 `layout_out_of_bounds`, not `arena_limit`. The write is safely refused, but the message is misleading.

## Attempt 2: security re-review of SIM-263

**Verdict: 🔴 1 is fixed, and the fix adds no new problem. No open blockers from this review.**

This was a static read again. I did not run any tests; `impl-log.md` reports all checks green after the fix.

### 🔴 1. Disabled rooms visible to Users: resolved
- **Query:** `listArenas` now requires a `tier` and applies the shared `visibleRoomSql("r", tier)` rule (`/home/user/simap/src/server/pet-battle/settings.ts:32-44`). `readPetBattleView` passes the tier on (`:47-57`).
- **Route:** GET and PUT both pass `ctx.tier`, which comes from the verified token (`/home/user/simap/src/app/api/pet-battles/settings/route.ts:18,38`).
- **DB test:** a User gets only the enabled room, from both `listArenas` and the full view. Manager and Admin still get the disabled room, flagged (`/home/user/simap/src/server/pet-battle/settings.db.test.ts:162-176`).
- **Route test:** checks that GET passes `user` and PUT passes `admin` (`/home/user/simap/src/app/api/pet-battles/settings/route.test.ts:67,144`).

### Checked for new problems
- The added SQL is one of two fixed strings with a fixed alias, so no request input reaches it.
- Org scoping, auth order, validation, the save lock and the audit row are unchanged.
- `tier` is a required parameter, and the route is the only non-test caller outside `settings.ts`. A later caller such as SIM-264 cannot leave it out without a type error.

### Still open, not blocking
- 💭 2 (last save wins) and 💭 3 (`enabled` can stay on while points are off) are unchanged and need nothing in this ticket.
- 💭 4: `/dev/gaming` and `/dev/arena-limit` still have no production-guard test. The guards were correct when I read them in attempt 1.
- The attempt 1 follow-ups for SIM-264, SIM-267 and the AI room resize still apply.
