Status: READY

# Plan — SIM-156: Jukebox fixture on the map and in the layout editor

## Scope summary
Scope sources: `docs/spec-v1.md` PRE-14 *Fixture* (lines 1767-1771), PRE-14 *Where* (1785-1787), PRE-14 playing state
(1794), LAY-07 *Jukebox* (747-750), PRE-09 (blocking walk grid), VIS-05 furniture state (1933-1944); D173; OQ-162.
Quotes:
- "`jukebox` ... placeable (shown in palette, group "music"), 1 × 1, blocking, not directional, not sittable,
  resizable ... At most one jukebox per room (OQ-162): a layout save that places a second is refused (422
  `jukebox_limit`)." (PRE-14 *Fixture*)
- "Clicking or keyboard-activating the jukebox on the check-in map opens a music panel for every member ... The layout
  editor only places the fixture." (PRE-14 *Where*)
- "While a track plays the jukebox shows a playing state (VIS-05 furniture state); static with reduced motion."
- VIS-05: "The layout editor canvas stays static (no ambient animation, no tint)."

Already done by SIM-153 (impl-log): library key `jukebox`, group `music` in `FIXTURE_GROUPS`
(`src/lib/sprites/item-spec.ts:52`), 1x1 blocking non-directional resizable spec, placeholder art, seed. So
"placeable in the palette, group music" is covered by the generic catalog-driven palette; this ticket only adds a test.

Not in this ticket: playback (SIM-157), the panel content (SIM-159), the playing data source. The `playing` flag is an
input that nothing sets to true yet.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin places, moves and removes a jukebox in the layout editor; it renders on the check-in map. | Unit: `place-tool.test.ts › tryPlace places a jukebox`, `draft.test.ts › move and remove a jukebox`; `palette.test.ts › music group lists jukebox`. Manual in `pnpm dev` as Admin: place, drag, delete, save, open the check-in view, it is drawn (placeholder art). |
| 2 | Saving a layout with two jukeboxes is refused with 422 `jukebox_limit` and nothing is saved. | `route.test.ts › PUT two jukeboxes gives 422 jukebox_limit` (before any DB call); `layout.test.ts` rule tests; `layout.db.test.ts › two jukeboxes: 422 jukebox_limit, layout_version and fixtures unchanged` (`pnpm test:db`). |
| 3 | The jukebox is blocking for walking (PRE-09) and not sittable. | `walk-path.test.ts › a jukebox blocks its tiles and adds no sit spot`; `library.test.ts` (SIM-153) already asserts blocks/non-sittable. |
| 4 | Clicking or pressing Enter on the jukebox calls the music panel open hook; a playing flag switches its drawn state, static under `prefers-reduced-motion`. | `JukeboxOverlay.test.tsx › click and Enter call onOpen`, `RoomMap` render test for the button; `placement.test.ts › playing adds the lit op, plus a pulse only when ambient is on`; `jukebox.test.ts` pure helper tests. Manual: with reduced motion on, playing state is a static lit mark (temporarily flip the check-in stub to `playing: true`). |

## Ming verification after merge
None (art stays the placeholder until the Claude-drawn sprite; playing state cannot be seen in production until SIM-157).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/api/error.ts` | Add `"jukebox_limit"` to `API_ERROR_CODES` (near `layout_fixture_on_desk`, line ~30) | AC 2 | No |
| `src/lib/validate/layout.ts` | Add `"jukebox_limit"` to `LayoutRuleCode` (35-42); in `checkGridSpritesRotations` (129-169) after the sprite and rotation loops: more than one fixture with `sprite === "jukebox"` returns `fail("jukebox_limit")`. One place serves `checkLayoutBasics` (route, before DB), `checkLayoutRulesSpec` (save under lock, editor `draft.ts:99`) | AC 1, 2 | No |
| `src/lib/layout-editor/save-errors.ts` | Add `"jukebox_limit"` to `INVALID` (4-14) | editor shows it as an invalid save | No |
| `src/ui/copy/api.ts` | `layout` copy for `jukebox_limit` (after line 32) | typecheck needs copy per API code; AC 2 | No |
| `src/ui/copy/roomlayout.ts` | `refused.jukebox_limit: "A room can have only one jukebox."` (after line 119) | editor refuses a second placement with a notice | No |
| `src/lib/sprites/jukebox.ts` (new) | Pure: `JUKEBOX_KEY = "jukebox"`, `jukeboxBox(layout fixtures, spec size)` helpers if needed by placement | pure logic first | No |
| `src/lib/sprites/placement.ts` | `buildDrawList` `art.jukebox?: { playing: boolean }`: DrawList gets optional `jukebox?: { x, y, w, h } \| null` (room px of the placed jukebox footprint, set when `art.jukebox` is given, from the fixture item in `emitItem` ~line 792); when `playing`, emit a static `{type:"screen", layer:"overlay"}` lit mark over its top tile, and when `art.ambient` also push a `pulse` `AmbientItem` (500 ms, as monitors, ~870-880). Without `art.jukebox` output is unchanged (golden snapshots stay) | AC 4 | No |
| `src/ui/roomlayout/JukeboxOverlay.tsx` (new) | One `<button type="button">` over `list.jukebox` via `screenRect` (as SeatOverlay), `aria-haspopup="dialog"`, label from copy, `onClick` calls `onOpen` (Enter and Space follow natively), visible focus ring | AC 4 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.jukebox?: { playing: boolean; onOpen: () => void }`; pass `art.jukebox` to `buildDrawList` (352-382, add to deps); render `<JukeboxOverlay>` after `SeatOverlay` (584-602) only with `presenceView?.jukebox`; the stage click (473-493) already ignores clicks inside `button` via `insideControl` | AC 4 | No |
| `src/ui/checkin/CheckinPage.tsx` | In the `presenceView` object (~408): `jukebox: { playing: false, onOpen: openMusicPanel }` where `openMusicPanel` is a no-op placeholder with a `// SIM-159 fills this` comment; no data source for `playing` | the hook exists on the check-in map; SIM-159/157 replace the stub | No |
| `src/ui/copy/music.ts` (new) | `musicCopy.jukebox.label` ("Jukebox. Open music"), `.playingLabel` ("Jukebox, playing") (D36: UI copy in `src/ui/copy/<feature>.ts`) | AC 4 | No |
| Tests (see below) | add | R5 | No |

No High path is touched: no migration, no `src/server/http/**`, no auth/config. `src/server/layout/save.ts` and the
route are unchanged (the rule runs through the existing `checkLayoutRulesSpec` call at `save.ts:164` and `parseLayoutSave`).
The 422 reaches the client through `route.ts:37` (`v.code === "invalid_request" ? 400 : 422`).

## Data model / migration
None. The playlist, `rooms.music_lounge` and the seed came with SIM-153.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/[id]/layout` | unchanged | unchanged | adds 422 `jukebox_limit` (two or more fixtures with sprite `jukebox`); refused in `parseLayoutSave` before auth side effects or any write, so R7 holds (domain refusal, 422 not 401/403) | Admin (unchanged) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/layout.test.ts › one jukebox ok, two give jukebox_limit (basics and rules)`; also one jukebox in a room with other fixtures; a jukebox plus a different music-group item stays ok | AC 2 pure rule |
| `src/lib/validate/layout.golden.test.ts` (+ snapshot additions only if the golden harness already lists jukebox cases) | no regression |
| `src/lib/layout-editor/place-tool.test.ts › placing a second jukebox is refused jukebox_limit; placing after removing the first works` | AC 1 editor |
| `src/lib/layout-editor/draft.test.ts › a jukebox moves and is removed` | AC 1 |
| `src/lib/layout-editor/palette.test.ts › the music group lists jukebox` | AC 1 palette |
| `src/lib/layout-editor/save-errors.test.ts › jukebox_limit is invalid` | editor reaction |
| `src/app/api/rooms/[id]/layout/route.test.ts › PUT with two jukeboxes gives 422 jukebox_limit, saveRoomLayout not called` (add to the code table near line 197) | AC 2 route |
| `src/server/layout/layout.db.test.ts › two jukeboxes: 422 jukebox_limit and nothing saved` | AC 2 DB (CI) |
| `src/lib/sprites/walk-path.test.ts › a jukebox blocks its tiles, no sit spot` | AC 3 |
| `src/lib/sprites/placement.test.ts › list.jukebox is the footprint box with art.jukebox; absent without; playing adds the screen op; pulse only with ambient` | AC 4 |
| `src/ui/roomlayout/JukeboxOverlay.test.tsx › button has a label, click and Enter call onOpen, playing label differs` | AC 4 |
| `src/ui/roomlayout/RoomMap` test (existing file, add case) `› jukebox button renders only with presenceView.jukebox; a click on it sends no walk intent` | AC 4 |
| Existing `useReducedMotion`-based tests: reduced motion yields no ambient pulse (via `ambientOn`) | AC 4 static |

## Approach
1. Rule first (pure): `jukebox_limit` in `error.ts`, `layout.ts`, then copy and `save-errors`; typecheck points at every missing copy entry. `pnpm test` for the validator.
2. Editor: `tryPlace` gets the refusal for free through `placeItem` -> `draft.ts:99` -> `checkLayoutRulesSpec`; confirm `EditorStatusLine` shows `refused.jukebox_limit`. No editor ambient/playing drawing (VIS-05: editor stays static; do not pass `art.jukebox` there).
3. Draw list: add the optional jukebox box and playing ops in `placement.ts`, golden outputs unchanged when `art.jukebox` is absent.
4. UI: `JukeboxOverlay`, `RoomMap` prop, `CheckinPage` stub, `music.ts` copy.
5. Rules: R1 (lib has no UI/server imports; overlay in `src/ui`; run `pnpm check:layers`), R4 (nothing outside this list), R5 (checks green), R7 (422 only from the pure validator before any write). Run format, typecheck, check:layers, test, build; `pnpm test:db` if a DB is available.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Ticket "Technical notes" name `src/ui/copy/music.ts`; it does not exist yet, so it is created here. SIM-159 will extend it (hotspot: expect a rebase there).
- The rule counts fixtures whose `sprite` is exactly `jukebox` (the library key). An Admin-created custom item named like a jukebox has a `custom.<n>` key and is not counted.
- `jukebox_limit` is a layout-rule code (422, same family as `layout_overlap`), so the editor also refuses at placement time and the server stays the authority.
- The playing state draws as a static lit mark (existing `screen` overlay op) plus a 500 ms pulse when ambient animation is on (VIS-05 ticks at 8 fps or less); the real playing frames come with the Claude-drawn sprite. If the `screen` op looks wrong on the 1x1 placeholder, the implementer may use the existing `pulse` rect only and records it in impl-log.
- The check-in stub `onOpen` does nothing until SIM-159; the button is still focusable and labelled.
- Hotspot files other tickets may edit: `src/ui/roomlayout/RoomMap.tsx`, `src/ui/checkin/CheckinPage.tsx`, `src/ui/copy/music.ts` (SIM-157/159, not yet IN_PROGRESS to my knowledge); `src/lib/api/error.ts` (every ticket that adds a code).
- Size: roughly 250 changed lines including tests, one cycle.

## Blocking questions
None

## Split proposal
None
