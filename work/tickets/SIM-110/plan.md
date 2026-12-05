Status: READY

# Plan — SIM-110: Presence at desk-only and chair-only seats

## Scope summary
- `docs/spec-v1.md:1093-1097` (PRE-06): "Checked in: the character sits at their chair with a typing idle animation and
  the monitor on. Assigned but away: empty chair and a grey name tag. ... Desk-only seat (D107): the character stands on
  the reserved standing spot with typing idle and monitor on; away = no character, grey name tag and an "away" icon or
  text. Chair-only seat: the character sits on the chair with no typing idle and no monitor; away = empty chair and grey
  name tag; the open tag sits on the chair."
- `docs/spec-v1.md:1102-1104` (PRE-06): "each of the member's other seats in the same room shows an **open tag** on the
  desk; clicking it ... moves their presence there ... and the character walks to that chair (D77)."
- `docs/spec-v1.md:1115-1118` (PRE-07): "With `prefers-reduced-motion`, the character is shown seated (or gone) with no
  walk. A room with no door, or a chair with no path from a door, falls back to a short fade-in (fade-out) at the
  chair. At a desk-only seat the walk ends on its standing spot (D107)."
- `work/decisions.md:114` D107 (4) "Desk-only: the chair tile stays reserved as a standing spot; present = standing,
  typing idle, monitor on; away = grey tag + "away" icon/text." (5) "Chair-only: 1 × 1 seat at the chair; present =
  seated, no typing, no monitor".
- Ticket "Out of scope": "New art (standing frames reuse existing avatar frames)."

### What already works (confirmed by reading the code; both consults agree)
- Walk target per mode: `walkGrid` builds `spots` from `seatParts().spot` (`src/lib/sprites/walk-path.ts:73-83`);
  `pathFromDoor` (`walk-path.ts:135-141`) and `plan()` (`src/lib/sprites/walk.ts:116-163`) use `spots`. Fades use the
  spot (`walk.ts:132-140`). Reduced motion returns `NO_WALKS` before any plan (`walk.ts:173`).
- Avatar at the spot, `facingView(s.dir)` (seated frames reused for standing): `src/lib/sprites/placement.ts:394-403`,
  `:509-532`. Away draws no avatar (`:512`).
- Chair-only: no devices drawn (`placement.ts:404-407`) so `monitors` is empty, hence no idle (`:514`) and no `screen`
  op (`:527-531`).
- Desk-only: devices kept, so idle + glow work when the seat has a monitor device.
- Grey away tag: `TAG_LOOK.away = "bg-tile text-text-secondary"` (`src/ui/roomlayout/SeatOverlay.tsx:20-23`).
- Open tag anchor: `openTagRect` centres on the seat box (`src/lib/sprites/tag-layout.ts:35-48`, used at
  `SeatOverlay.tsx:191-198`); the box is the desk, or the 1x1 chair tile for chair-only (`placement.ts:436-448`).
- Out-of-room spot: already refused by the layout validator (`src/lib/validate/layout.ts:255,261-263`
  `layout_out_of_bounds`), so a desk-only spot outside the room cannot be saved (ux consult Gap 4 is closed).

### Real gap (the only product code change)
- Desk-only away has no visible "away" icon or text: `NameTag` shows only the hollow ring (`SeatOverlay.tsx:38-43`),
  which is identical to Standard. `DrawList.seats` does not carry the mode, so `SeatOverlay` cannot tell a desk-only
  seat (`placement.ts:38-45`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Desk-only: walk ends on the standing spot; present = standing with typing idle and monitor on; away = no character, grey name tag and an "away" icon or text. | Walk: existing `walk.test.ts › walk-in to a desk-only seat › ends at its spot…` plus new `walk.test.ts › desk-only and chair-only seats › out and move end/start on the spot`. Draw: new `placement.test.ts › presence per seat shape › desk-only present with a monitor: avatar at the spot, idle entry and screen op; away: no avatar, no screen`. Tag: new `SeatOverlay.test.tsx › presence per seat shape › desk-only away tag shows the Away text (tag) and the away glyph (dot); grey style`. `pnpm test` green. |
| 2 | Chair-only: present = seated on the chair, no typing idle, no monitor glow; away = empty chair and grey name tag. | New `placement.test.ts › presence per seat shape › chair-only present: avatar at the chair tile, no idle entry, no screen op even with a Monitor device; away: chair frame kept, no avatar`. New `SeatOverlay.test.tsx › presence per seat shape › chair-only away tag is grey with the ring and no away cue`. |
| 3 | The open tag (PRE-06) shows on the desk, or on the chair for chair-only seats. | New `SeatOverlay.test.tsx › presence per seat shape › open tag is centred on the desk (desk-only) and on the 1x1 chair tile (chair-only)`. |
| 4 | Reduced motion and the no-door fade fallback work on every mode. | New `walk.test.ts › desk-only and chair-only seats › no door: a fade at the spot with the spot's view, in and out` and `… › reduced motion starts nothing` (both modes). |
| 5 | Standard seats behave exactly as before. | Existing `placement.test.ts › explicit Standard shapes give the same draw list as no shapes` and all existing SeatOverlay/walk tests pass with no expectation changed (reviewer checks the diff of existing `expect` lines). New `placement.test.ts › standing is set only on desk-only seats` and `SeatOverlay.test.tsx › Standard away tag has no away cue and the same width as before`. Manual: a Standard room in `pnpm dev` check-in view looks unchanged (optional, reviewer may skip without a DB). |

## Ming verification after merge
- Visual check in the check-in view (a real room with desk-only and chair-only seats) at zoom 0.5 and 2: the desk-only
  "Away" tag reads well, and the chair-only open tag ("Move here", centred on the 1x1 chair tile, z-30) is acceptable
  even though it covers the chair and the avatar tile (spec says it "sits on the chair").
- A Standard room looks exactly as before.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/placement.ts` | Add optional `standing?: true` to `SeatBox` (`:38-45`, doc comment); spread `{ standing: true }` into the seat box when `shape.mode === "desk"` next to `devicesHere` (`:445-447`). | AC1: `SeatOverlay` needs to know a seat is desk-only. Optional + absent for Standard keeps AC5. | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | `NameTag` (`:26-73`) takes `awayCue: boolean`; tag kind renders ring + name + `<span data-away-cue="" className="shrink-0">Away</span>`; dot kind renders an away glyph (small SVG, `data-marker="away"`) instead of the ring. In the `layoutTags` call (`:201-210`) the text of a `standing` seat whose presence is `away` gets `" " + copy.presence.away` appended so the width estimate includes the cue. Pass `awayCue` at `:289-294`. Update the `NameTag` doc comment. | AC1 visible cue (not colour alone). | No |
| `src/ui/copy/roomlayout.ts` | Add `presence.away: "Away"` (`:36-42`). | D36 copy rule. | No |
| `src/lib/sprites/placement.test.ts` | New `describe("presence per seat shape")` + the `standing` field test (incl. SIM-109 skipped test 1). | AC1, AC2, AC5; SIM-109 review Issue 1. | No |
| `src/lib/sprites/walk.test.ts` | New `describe("desk-only and chair-only seats")` after `:466-479`. | AC1, AC4. | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | New `describe("SeatOverlay presence per seat shape (D107)")`. | AC1, AC2, AC3, AC5. | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | New test: `seatShapes` reaches `buildDrawList` and `walkGrid` (SIM-109 skipped test 2), with `vi.mock` spies. | SIM-109 review Issue 1. | No |

No file matches a High path. `avatar.ts`, `walk.ts`, `walk-path.ts`, `seat-parts.ts`, `tag-layout.ts` are **not**
changed (the ticket's technical notes list them; reading shows no change is needed).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `placement.test.ts › buildDrawList per seat shape › standing: set only on desk-only seats` — `seats[0].standing === true` for `DESK`; `"standing" in …` false for `CHAIR`, `STANDARD_SEAT_SHAPE` and no shapes. | AC1 plumbing, AC5 |
| `placement.test.ts › presence per seat shape › occupied avatar per mode (SIM-109 follow-up)` — avatar ops of a desk-only desk at (3,2) rot 0 equal those of a Standard desk at (3,2) rot 0 (same spot (3,3), dir n); avatar ops of a chair-only seat `chair.office` at (3,3) rot 180 equal those same Standard avatar ops (spot (3,3), dir n); no `presence` given. | AC1, AC2 (avatar at the spot, seated frames reused) |
| `placement.test.ts › presence per seat shape › desk-only present with a Monitor: idle entry and one screen op; away: no avatar, no screen, no idle` (with `idle: true`). | AC1 |
| `placement.test.ts › presence per seat shape › chair-only present with a Monitor device: avatar ops in `ops`, `idle` is `[]`, no screen op; away: `chair.office.*` frame still drawn, no avatar frames`. | AC2 |
| `walk.test.ts › desk-only and chair-only seats › no door: a fade at the spot with the spot's view, in and out` — for `DESK` on seat `a` and `CHAIR` on a `chair.office` seat; `path` equals `[spot]`, `startView`/`endView` equal `facingView(spot.dir)`, `hideSeat` as in the Standard test (`walk.test.ts:176-183`). | AC4 |
| `walk.test.ts › desk-only and chair-only seats › reduced motion starts nothing` — `startWalks(..., { reduced: true })` gives `NO_WALKS` for in/out/move on both modes. | AC4 |
| `walk.test.ts › desk-only and chair-only seats › out starts on the spot and move goes spot to spot` — out from desk-only `a` starts at `g.spots.a`; move from desk-only `a` to chair-only `c` ends at `g.spots.c`, `hideSeat: "c"`. | AC1, PRE-07 per mode |
| `SeatOverlay.test.tsx › presence per seat shape › desk-only away tag shows the Away text, and the away glyph as a dot` — zoom 3: the `data-presence="away"` tag contains the ring and `data-away-cue` with `Away`, class has `bg-tile`; zoom 0.1 (forces dots): the dot contains `data-marker="away"`, not `ring`. Present desk-only tag has no cue. | AC1 |
| `SeatOverlay.test.tsx › presence per seat shape › desk-only away tag width includes the cue` — the tag's inline `width` equals `tagWidth(name + " Away").width` when it fits. | AC1 (no overlap, PRE-06 tag rule) |
| `SeatOverlay.test.tsx › presence per seat shape › chair-only away tag is grey with the ring and no away cue` | AC2 |
| `SeatOverlay.test.tsx › presence per seat shape › Standard away tag has no away cue and the same width as before` — width equals `tagWidth(name).width`. | AC5 |
| `SeatOverlay.test.tsx › presence per seat shape › open tag is centred on the desk (desk-only) and on the 1x1 chair tile (chair-only)` — with `openTags`, the `data-open-tag` button's `left + width/2` is within 1 px of the seat button's `left + width/2`, and likewise vertically (unless clamped; choose seats away from the edges). | AC3 |
| `RoomMap.test.tsx › seatShapes reaches buildDrawList and walkGrid (SIM-109 follow-up)` — `vi.mock("./useAtlas")` returns a loaded atlas (manifest from `public/sprites/office.json`, a stub image); `vi.mock("@/lib/sprites/placement")` and `vi.mock("@/lib/sprites/walk-path")` wrap the real functions in `vi.fn` (`importOriginal`); render with `renderToStaticMarkup`, a `presenceView` and a `seatShapes` object; assert `walkGrid` was called with `seatShapes` as its 3rd argument and `buildDrawList`'s 6th argument has `shapes === seatShapes`. | SIM-109 review Issue 1 |

Test environment note: Vitest runs with `environment: "node"` and the UI tests use `renderToStaticMarkup`
(`vitest.config.ts:16`), so there is no DOM: the memo-dependency re-run and the click → `onSelect` nit from the SIM-109
review cannot be tested without adding jsdom (a tooling change, out of scope). They are not in this plan.

## Approach
1. `placement.ts`: add `standing?: true` to `SeatBox` with a doc comment ("Desk-only seat: the occupant stands; the
   presence view adds an away cue (PRE-06, D107)"). In the `seatBoxes.push` at `:436-448` add
   `...(shape.mode === "desk" ? { standing: true as const } : {})`. Optional and absent for Standard and chair-only, so
   the "explicit Standard shapes" identity test and every existing `toEqual` hold.
2. `copy/roomlayout.ts`: `presence.away: "Away"`.
3. `SeatOverlay.tsx`:
   - Compute `awayCue = seat.standing === true && presence?.[seat.id] === "away"` (raw `presence`, the same prop the tag
     already uses; `RoomMap.tsx:277` passes raw presence, not the walk-adjusted `drawn`, so no cue flashes during a
     walk-in).
   - `layoutTags` text: `awayCue ? \`${name} ${copy.presence.away}\` : name`. Standard and chair-only text unchanged.
   - `NameTag` tag kind: ring marker, name span (still the only `truncate` target), then
     `<span data-away-cue="" className="shrink-0">{copy.presence.away}</span>`. Dot kind: when `awayCue`, render a
     `size-2` inline SVG glyph (crescent, `fill="currentColor"`, `data-marker="away"`) instead of the ring. Tokens only
     (`currentColor` on the existing `bg-tile text-text-secondary`), no new colours. The tag stays `aria-hidden`; the
     button's aria-label already ends ", away" (`copy/roomlayout.ts:40-41`).
4. Write the tests above. Run all checks; no existing expectation may change.
5. Rules: R1 — `SeatOverlay` (ui) reads a field of a `lib` type; no server import; `pnpm check:layers` must stay clean.
   R4 — only the listed files. R5 — every new branch (the flag, the tag text, the two `NameTag` branches) has a test.
   D36 — the copy lives in `src/ui/copy/roomlayout.ts`. PRE-06 "never by colour alone" — the cue is a word or a glyph.

Estimated diff: about 250 changed lines (product code ~35: placement.ts ~5, SeatOverlay.tsx ~28, copy ~2; tests ~215:
placement.test ~70, walk.test ~55, SeatOverlay.test ~60, RoomMap.test ~30). Well inside one cycle.

## Specialist input used
- frontend-developer R-a (optional `SeatBox` flag set only for desk-only, cue in `NameTag`, both tag kinds, copy in
  roomlayout.ts): adopted; named `standing` (matches `seatParts` `pose: "stand"`).
- frontend-developer R-b/R-c/R-d and ux-architect AC2/AC4/AC5 (tests only, no code for chair-only, walk modes and
  Standard identity): adopted.
- Both consults: add the two SIM-109 skipped tests here: adopted (placement avatar-per-mode, RoomMap `seatShapes`
  forward). The memo-deps re-run part is rejected (needs a DOM test environment, not available).
- frontend-developer "click on the chair-only button calls `onSelect`" (SIM-109 nit): rejected, same reason (no DOM);
  the button code is shared by every seat box and unchanged.
- ux-architect "include the extra text in the tag width": adopted (append to the `layoutTags` text).
- ux-architect "cue must survive the dot fallback": adopted (glyph in the dot).
- ux-architect Gap 3, block other seats' desk-only standing spots in `walkGrid`: rejected for this ticket (R4; no AC
  asks for it; it changes paths in mixed rooms). Follow-up.
- ux-architect Gap 4, out-of-room spot: no change; the validator already refuses it (`validate/layout.ts:261-263`).
- Both: offset the chair-only open tag off the tile: rejected; spec says it "sits on the chair" (`spec-v1.md:1097`).
  Left to Ming's visual check.
- walk-path.test.ts additions (spots/chairs per mode, `pathFromDoor` ends on the standing tile): already exist
  (`walk-path.test.ts:193-232`), so not repeated.

## Assumptions
- **Away cue form (consult open question; default applied, Ming may override in the approval round):** the full tag
  shows the ring plus the word "Away"; a tag collapsed to a dot shows a crescent glyph instead of the ring. Only
  desk-only seats get it; Standard and chair-only away tags stay as today (spec gives the cue only for desk-only; AC5).
- **Idle without a monitor:** a desk-only seat shows typing idle and the screen glow only when it has a monitor device,
  the same rule as Standard (`placement.ts:514`, `:420`). A desk-only occupant without a monitor stands still. No change.
- **Chair-only open tag** stays centred on the 1x1 tile and may cover the chair, the avatar and the "devices here"
  badge; the seat button stays reachable by keyboard (tab order unchanged).
- **Standing spot not blocked for other walkers** (they may pass through it); follow-up, see below.
- **Hotspots:** SIM-111 (same batch) edits `src/lib/sprites/placement.ts` in the art path (`:245-253`, `:361-388`) and
  likely `placement.test.ts`; SIM-110 edits `:38-45`, `:436-448` and adds a new `describe`. SIM-112 (same batch) edits
  `src/ui/roomlayout/**` and probably `src/ui/copy/roomlayout.ts` (editor section); SIM-110 edits only the `presence`
  block of that file. Expect a simple rebase.
- **Follow-ups (not this ticket):** block desk-only standing spots for other walkers in `walkGrid` (goal excepted);
  consider jsdom for click/memo tests.

## Blocking questions
None.

## Split proposal
None.
