Status: READY

# Plan — SIM-166: Music lounge: Admin toggle in the room edit dialog

Gate: none. No file in this plan matches a High path in `.claude/loop.config.md` / `.github/risk-tiers.yml`: no
`db/migrations/**` or `**/*.sql` (`rooms.music_lounge` exists since SIM-153, `db/migrations/20261208170000_music.sql:80`),
no `src/server/http/**`, no `**/auth*`, no `**/config.*`. Risk tier: medium. The security reviewer runs (area `security`,
changes under `src/server/` and a permission change on a route): it must do the R7 check of the Manager 403 → 422 change
(follow-up in `work/tickets/SIM-160/security-review.md`, line 16; this plan does that analysis in `## Approach` step 5).

This is slice 2 of 2 of SIM-160 (`work/tickets/SIM-160/plan.md` `## Split proposal`, Assumption 1). Slice 1 is merged
(PR #371); `clearLounge`, `clearLoungeLocked` (`src/server/music/lounge.ts:149-165`), `stopJukebox` and `stopRoomMusic`
(`src/server/music/playback.ts:165-186`) already exist. Size: S, about 150 non-test lines.

## Scope summary
`docs/spec-v1.md` PRE-15 *Setting* (lines 1799-1802):
- "**Setting.** An Admin (including the D86 grant) marks a room as a music lounge, or unmarks it, in the room edit
  dialog (ROO-01); stored on the room by a forward-only expand migration (R2). A Manager cannot (422 `not_allowed`).
  Every change is audited. Unmarking stops playback and empties the queue. A disabled room keeps the mark but plays
  nothing and has no queue (ROO-03)."
- PRE-15 *One source per room* (line 1803): "in a lounge the room's jukebox, if placed, is silent ... (its playlist is
  kept)". Marking therefore stops a playing jukebox (SIM-160 slice 2 text: "mark → `stopJukebox`").

ROO-01 (room edit dialog), D173, D174, OQ-164; CLAUDE.md R6 (every query via `orgQuery`), R7 (401/403 only from the
wrapper, before any side effect), R2 (no schema change: not triggered), R4. Ticket scope and ACs are quoted in
`work/tickets/SIM-166/ticket.md`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | An Admin marks and unmarks a room as a lounge in the room edit dialog | `RoomFormDialog` is edit-mode only for the checkbox: `room-form.test.ts` › "toPatchBody sends musicLounge only when it differs"; `rooms.db.test.ts` › "mark then unmark sets rooms.music_lounge and returns musicLounge in the DTO"; local run with `pnpm dev`: Rooms page → Edit → tick "Music lounge" → Save → reopen shows it ticked. |
| 1b | A Manager is refused 422 `not_allowed` (SIM-160 Assumption 1; the spec says 422) | `route.test.ts` › "PATCH: User 403, Manager 422 not_allowed with no database access". |
| 1c | The change is audited | `rooms.db.test.ts` › "audit room.music_lounge {from, to} only on change"; `rooms.test.ts` › "flag change writes room.music_lounge with from/to". |
| 2a | Unmarking empties the queue and sends one `music` signal | `playback.unit.test.ts` › "setLoungeMark(false) clears the queue and signals once"; `rooms.db.test.ts` › "unmark empties a stored lounge queue". |
| 2b | Marking stops the jukebox and sends one `music` signal | `playback.unit.test.ts` › "setLoungeMark(true) stops a playing jukebox, keeps the resume entry, signals once". |
| 2c | An unchanged flag writes nothing | `rooms.test.ts` › "flag-only patch equal to the current value: no update, no audit, no signal call"; `rooms.db.test.ts` › "unchanged flag: updated_at and audit_log unchanged, 200". |
| 3 | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI. |

## Ming verification after merge
None beyond the local run above (no hosted service or device is involved). Audible lounge playback is SIM-161.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/room.ts` (lines 3-14, 44-87) | `RoomPatchValue` gets `musicLounge?: boolean`; `RoomCreateValue` stays unchanged; `PATCH_KEYS = [...KEYS, "musicLounge"]` used only by `validateRoomPatch`; `musicLounge` must be a boolean (field `"musicLounge"` on a bad type); `validateRoomCreate` keeps rejecting it | Scope: "`musicLounge` boolean on PATCH only" | No |
| `src/lib/validate/room.test.ts` (check it exists; else create next to the validator) | Cases below | R5 | No |
| `src/lib/rooms/types.ts` (lines 1-11) | `RoomDto.musicLounge: boolean` (doc comment: PRE-15) | Dialog needs the current value | No |
| `src/server/rooms/rooms.ts` (lines 46-71, 126-190) | `RoomRow.music_lounge`, `toDto`, `ROOM_SELECT` (`r.music_lounge`; add to the select list, `group by r.id` already covers it); `lockRoom` also reads `music_lounge`; `updateRoom`: flag handling, audit, post-commit effect | AC 1c, 2 | No |
| `src/server/music/playback.ts` (after line 186) | New `setLoungeMark(org, room, to, deps, lounge)`: one `deps.queue.run(keyOf(org, room))` task; `to` true: if the stored jukebox state is not stopped, set `{status:"stopped", resumeTrackId}` like `stopJukebox`; `to` false: `lounge.delete(org, room)`; then exactly one `signalRoomLocal(org, room, "music")` | Exactly one signal per flag change (see Assumption 3) | No |
| `src/app/api/rooms/[id]/route.ts` (lines 13-28) | PATCH wrapper `tier: "admin"` → `tier: "manager"`, first line `if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed")` (import `atLeast` from `@/lib/auth/tier`); DELETE stays `tier: "admin"` | SIM-160 Assumption 1; PRE-15 "A Manager cannot (422 `not_allowed`)" | No |
| `src/app/api/rooms/route.test.ts` (lines 59-74) | Split PATCH out of the 403 loop: User 403, Manager 422 `not_allowed` with `DATABASE_URL` unset | Existing test would fail | No |
| `src/ui/rooms/room-form.ts` | `RoomForm.musicLounge: boolean`; `emptyForm` false; `formFromRoom`; `toCreateBody` builds its input from the four text fields only (the validator rejects unknown keys); `toPatchBody` adds `musicLounge` only when `form.musicLounge !== room.musicLounge` | Dialog state | No |
| `src/ui/rooms/RoomFormDialog.tsx` (lines 60, 122-128) | `set` accepts a boolean for the flag; `DialogCheckbox` (from `../EntityFormDialog`) after the floor field, rendered only when `room` is set | Dialog | No |
| `src/ui/copy/rooms.ts` (line 10-15 block) | `musicLounge: "Music lounge"` in `fields`, plus `musicLoungeHint` (one line: "Members checked in here share one queue. The room's jukebox goes silent.") | D36 | No |
| `src/ui/copy/audit.ts` (line 28) | `"room.music_lounge": "Changed a room's music lounge setting"` | The audit view shows readable labels | No |
| `src/ui/rooms/room-form.test.ts` | Cases below | R5 | No |
| `src/server/rooms/rooms.test.ts` (lines 57-200) | Update the `select id, code from rooms` script prefix and the regex at line 148 for the widened lock select; new fake-db cases | R5 | No |
| `src/server/rooms/rooms.db.test.ts` | New DB cases | R5 | No |
| `src/server/music/playback.unit.test.ts` | `setLoungeMark` cases (style of the file's existing fakes) | R5 | No |
| `RoomDto` literals in tests/fixtures | Add `musicLounge: false` wherever `pnpm typecheck` reports a missing property (47 files mention `RoomDto`; expect about 10 literals, e.g. `rooms.test.ts` `roomRow`, `RoomsView.test.tsx`, `RoomSwitcher.test.tsx`, `dashboard` fixtures) | Required field | No |

No other file. Anything else goes to the impl-log with a reason (R4).

## Data model / migration
None. `rooms.music_lounge boolean not null default false` already exists (SIM-153).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PATCH | `/api/rooms/[id]` | existing keys plus optional `musicLounge: boolean`; at least one key; unknown key 400 | 200 `RoomDto` (now with `musicLounge`), `Cache-Control: no-store`; a patch whose only change is an equal flag returns 200 and writes nothing | 401/403 only from `withAuth` (User 403); first handler line: Manager 422 `not_allowed`; then 404 (non-uuid, other org, missing room), 400 `invalid_request`, 409 `room_code_taken`, 503 | `withAuth` `tier: "manager"` then in-handler `atLeast(ctx.tier, "admin")` (the D86 grant maps to Admin in `ctx.tier`, as for `rooms/[id]/disable/route.ts`) |
| GET | `/api/rooms`, other room reads | unchanged | `RoomDto` gains `musicLounge` | unchanged | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/app/api/rooms/route.test.ts` › PATCH: User 403, Manager 422 `not_allowed` with no DB; POST, DELETE, delete-impact keep User and Manager 403 | AC 1b, R7 |
| `src/lib/validate/room.test.ts` › patch accepts `{musicLounge: true}` and `{name, musicLounge: false}`; rejects `musicLounge: "true"`, `1`, `null` (field `musicLounge`); create rejects a body with `musicLounge` | PATCH only |
| `src/ui/rooms/room-form.test.ts` › `formFromRoom` carries the flag; `toPatchBody` unchanged form → `unchanged`; flag flip only → `{musicLounge: true}`; flag flip plus name → both; `toCreateBody` still ok with the flag in the form (not sent) | AC 1a |
| `src/server/rooms/rooms.test.ts` › flag false → true: lock select, `update rooms set music_lounge = $3, updated_at` (no `set ,`), audit `room.music_lounge` with meta `{from:false,to:true}`, no `room.update` row when only the flag changed | AC 1c |
| … › flag + name in one patch: `update` sets `name = $3, music_lounge = $4`; two audit rows (`room.update` with `fields: ["name"]`, `room.music_lounge`) | AC 1c |
| … › flag equal to the current value alone: only begin, lock, select (load), commit; no update, no audit insert | AC 2c |
| … › flag equal plus another field: normal `room.update`, no `room.music_lounge` row | AC 2c |
| `src/server/music/playback.unit.test.ts` › `setLoungeMark(true)`: playing jukebox → stopped with `resumeTrackId`, one signal; `setLoungeMark(true)` with nothing stored → still one signal, no store write; `setLoungeMark(false)`: queue cleared, one signal; stored jukebox state untouched | AC 2a, 2b |
| `src/server/rooms/rooms.db.test.ts` › mark then unmark: column and DTO follow, two audit rows with `{from,to}`; unchanged flag: `updated_at` and `audit_log` count unchanged; another org's room 404 and flag untouched; a stored lounge queue (via `getLounge().set`) is empty after unmark and a `music` signal is recorded; a failed transaction (e.g. `room_code_taken` with a flag flip in the same patch) leaves the column and the queue unchanged and sends no signal | AC 1a, 1c, 2a, 2c, R6 |
| Existing `RoomsView.test.tsx` / dialog test (if any renders the dialog) | Edit mode shows the checkbox, create mode does not (add one assertion in the nearest existing dialog test; else `renderToStaticMarkup` on `RoomFormDialog`) | AC 1a |

## Approach
1. **Validator** `src/lib/validate/room.ts`: add `musicLounge` to the patch only. `validateRoomPatch` loops the existing
   fields, then `if ("musicLounge" in body)`: `typeof === "boolean"` else `{ok:false, field:"musicLounge"}`. The
   non-empty check stays (a body with only `musicLounge` is valid). `unknownKey` takes the key list as a parameter.
2. **DTO/select** (`rooms.ts`, `types.ts`): `musicLounge` from `r.music_lounge`. Every `listRooms`/`loadRoom` caller
   (Dashboard, switcher, seats) gets the new field for free.
3. **`updateRoom`**: `lockRoom` returns `{id, code, musicLounge}` (also used by `deleteRoom`; extra column only).
   Compute `flagChanged = patch.musicLounge !== undefined && patch.musicLounge !== current.musicLounge`.
   `fields` = the text columns present in the patch; if `fields.length > 0 || flagChanged`, run one `update` with
   `[...fields.map(...), flagChanged ? "music_lounge = $n" : none]` and `updated_at = now()`. `room.update` audit (meta
   `{fields}`, plus rename info as today) is written only when `fields.length > 0` (so its `fields` never lists the flag
   and a flag-only change is not also "Updated a room"). When `flagChanged`, write a second audit row `room.music_lounge`,
   entity `room`, meta `{from: current.musicLounge, to: patch.musicLounge}` (booleans). Return `loadRoom` inside the tx
   as today. Because the flag is read under the `for update` row lock, two concurrent patches serialise and the audit
   `from` is exact.
4. **After commit** (in `updateRoom`, outside `inTx`, like `deleteRoom:318`): when the transaction returned `ok` and the
   flag changed, `await setLoungeMark(scope.orgId, id, to)`. Restructure to `const r = await inTx(...)` with the changed
   flag captured in a closure variable set inside the tx. No signal or memory change happens on a refusal or rollback.
   This reuses the slice-1 store (`getLounge`) and the per-room mutex (`keyOf`), so it never interleaves with a lounge
   add/remove/read. `setLoungeMark` lives in `playback.ts` because `lounge.ts` must not import `playback.ts` (slice 1,
   import cycle) and `rooms.ts` already imports from `playback.ts` (`dropJukebox`). It reuses `clearLoungeLocked`'s store
   operation but signals once itself, so the room gets exactly one `music` signal per change even when there was
   nothing to stop or clear (the read shape still flips between jukebox and lounge, so viewers must re-read).
5. **Route and R7**: the PATCH handler first line is the Admin check, returning 422 before `params`, the pool, the body
   or any DB or memory access. The only 401/403 left come from `withAuth` (User, or no token), before any side effect.
   The wrapper's `tier: "manager"` and the D86 super-admin grant behave as in `disable/route.ts`: `ctx.tier` is "admin"
   for the grant, so it passes. The audit trail for the grant is written by the wrapper as for every other route.
   R7 check of the 403 → 422 change: it moves a Manager's refusal from the wrapper to the handler's first line, which
   is still before any side effect; 422 is not re-sent by `apiFetch` (only 401/403 are), which is safer. A Manager can
   no longer tell "may not edit rooms" from "may not set the flag" (both 422): there is no new information leak; the
   Manager already sees room data through GET.
6. **UI**: `RoomForm` gets `musicLounge`; edit mode only renders `DialogCheckbox` bound to it, with the hint text. A save
   with only the checkbox changed goes through `toPatchBody` → `{musicLounge}`. `api.update` (`rooms-api.ts`) takes
   `RoomPatchValue` already; check that its type needs no change (record in the impl-log if it does).
7. **Tests** as listed; update the `rooms.test.ts` fake script for the widened `lockRoom` select (keep the regex
   anchored on `^select id, code, music_lounge from rooms .* for update$`).

Rules: R1 (UI imports only `lib`; `rooms.ts` stays in server, `playback.ts` too; `pnpm check:layers`). R6 (all SQL via
`orgQuery`; the store key starts with the scope org; the room is locked by `org_id` and `id`). R7 as in step 5. R2 not
triggered. R3 not touched. R4: SIM-161 and the lounge UI stay out. R5: tests listed. UI copy in `src/ui/copy/` (D36).

## Specialist input used
- `work/tickets/SIM-160/consult-api-platform-engineer.md` and `consult-software-architect.md` (as recorded in the SIM-160
  plan): adopted option 1 for the room setting (the existing PATCH route carries the flag, so the dialog save stays one
  atomic request), explicit `music_lounge = $n` only on change, audit only on change, post-commit stop/clear after the
  transaction. Rejected: a separate `POST /api/rooms/[id]/music-lounge` route (two requests, a dialog save that can half
  succeed).
- `work/tickets/SIM-160/security-review.md` follow-up: R7 analysis of the Manager 403 → 422 change is in step 5.

## Assumptions
1. **[confirm] Manager PATCH 403 → 422 (SIM-160 Assumption 1):** the wrapper goes from `tier: "admin"` to `tier: "manager"`
   with the Admin check as the handler's first line. A Manager's PATCH of *any* room field changes from 403 `forbidden`
   to 422 `not_allowed`; a User stays 403. This meets PRE-15 literally and keeps the dialog atomic. Alternative: keep
   403 (wrapper unchanged) and amend the spec line and AC. The Rooms page is Admin-only in the UI, so no screen changes.
2. **Audit shape:** a separate action `room.music_lounge` with meta `{from, to}` (booleans) rather than extra keys on
   `room.update`; a patch that also changes text fields writes both rows. `room.update` meta never lists the flag.
3. **[confirm] One signal per change:** every flag change sends exactly one `music` signal, also when nothing was
   playing or queued, because the read shape flips between jukebox and lounge and open clients must re-read.
   `setLoungeMark` (new, `playback.ts`) does this in one room task instead of calling `stopJukebox` + `clearLounge`
   (those signal only when they changed something, and two calls could signal twice). Alternative: call the two
   existing helpers and accept zero signals when the room was idle.
4. **Marking keeps the playlist** and the stopped jukebox's `resumeTrackId` entry (PRE-15 "its playlist is kept"); they
   come back when the room is unmarked. Unmarking leaves the jukebox stopped (it was stopped at mark time).
5. **Disabled room:** an Admin may mark or unmark a disabled room (disable.db.test.ts line 340 shows Admin edits of a
   disabled room succeed today); the mark is kept and `readLoungeLocked` already treats a disabled lounge as empty.
6. **Hotspots:** `src/server/rooms/rooms.ts` and `src/app/api/rooms/[id]/route.ts` may be touched by other room tickets;
   `src/server/music/playback.ts`, `src/ui/copy/audit.ts` and the `RoomDto` fixtures (many files) are hotspots with any
   open SIM-158/SIM-161/SIM-163/SIM-159 work in this batch. Additions are additive; expect a rebase on whichever merges
   second.
7. A failed post-commit `setLoungeMark` cannot happen (in-memory operations only); if it throws, the PATCH has already
   committed. Same posture as `deleteRoom` and `disableRoom` (`stopRoomMusic`).

## Blocking questions
None (batch mode: open points resolved as Assumptions 1 and 3, marked [confirm]).

## Split proposal
None. About 150 non-test lines and about 250 test lines, within one implement/review cycle; the many one-line `RoomDto`
fixture edits are mechanical.
