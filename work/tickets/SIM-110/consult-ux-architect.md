# Consult — ux-architect (SIM-110)

## Findings

SIM-105/108/109 already did most of the geometry. The remaining SIM-110 work is mostly the away cue, tests, and a few edge cases.

**What already works, by reading the code. No test runs.**
- `seatParts` (`src/lib/sprites/seat-parts.ts:48-77`) returns `spot` with `pose` "sit" or "stand".
  - Desk-only: the spot is the implied chair tile, `dir = OPPOSITE[deskDir]`, `chair = null`.
  - Chair-only: the spot is the chair tile, the desk is null, and `dir` comes from the rotation.
- `walkGrid` (`src/lib/sprites/walk-path.ts:73-83`) stores `spots` for every mode and `chairs` only when a chair is drawn. `pathFromDoor` (`:135-141`) and `plan` (`walk.ts:116-163`) use `spots`, so the walk ends on the standing spot with no change. Fades also use the spot (`walk.ts:132-140`), and views come from `facingView(spot.dir)`.
- Avatar view and monitor (`placement.ts:509-532`):
  - The avatar is drawn at the spot with `facingView(s.dir)`, so standing reuses the seated frames (no new art, as required).
  - The monitor glow and idle typing need `s.monitors.length > 0`.
  - Chair-only seats draw no devices (`placement.ts:404-407`), so `monitors` is empty. That gives no glow and no typing idle.
  - Desk-only seats keep their devices, so they get the glow and typing idle.
  - Away draws no character (`presence !== "away"`, `:512`).
- Open tag anchor (`SeatOverlay.tsx:191-198`, `tag-layout.ts:36-48`): `openTagRect` centres on the seat box. `parts.box` (`seat-parts.ts:75`, `placement.ts:436-448`) is the desk, or the 1x1 chair tile for chair-only seats. So the open tag already sits on the desk, or on the chair for chair-only seats. The row 3 AC mostly needs a test.
- Reduced motion: `startWalks` returns `NO_WALKS` (`walk.ts:173`), and `useWalks.ts:46` skips running walks. It is mode-independent, and the end state is the static draw above.
- The no-door fade falls back whenever `pathFromDoor` fails or the path is under 2 tiles (`walk.ts:158`). For a move, the fallback is out then in (`:154`). It is mode-independent, since the spot is used as the chair.

**Gaps.**
1. **Away cue is not enough for desk-only.**
   - Away seats only get the name tag's marker (`SeatOverlay.tsx:26-43`): a hollow ring, `aria-hidden`, on `bg-tile text-text-secondary`. The tag itself is `aria-hidden` (`:46`, `:64`).
   - PRE-06 (spec line 1095) and AC1 require "an away icon or text" at a desk-only seat. A ring does not satisfy that. There is no away text or icon in `src/ui/copy/roomlayout.ts` (only `seatLabel`, `moveHere` and the `presence` object at `:36-41`).
   - Chair-only away needs only the empty chair and the grey tag, which already works.
2. The screen-reader label already says "away" (`copy/roomlayout.ts:40-41`, used at `SeatOverlay.tsx:223-225`). So the accessible name is fine. The visible cue is the gap.
3. **Reserved standing tile is not blocked.**
   - `walkGrid` does not set `blocked` for a desk-only spot (it only fills the desk, `walk-path.ts:79`). Other walkers can path through an empty standing tile.
   - That is harmless visually, but it conflicts with "this tile stays reserved" (`seat-parts.ts:41`). A walker could overlap a standing character.
   - `findPath` allows the goal tile (`walk-path.ts:122`), so blocking other seats' standing spots is safe for the owner's own walk.
4. **No fallback when the spot is outside the room.** `walkGrid` skips the spot (`walk-path.ts:80`). Then `plan` returns `[]` (`walk.ts:156`). There is no fade, and the character is drawn off-room by the static layer. Check whether the layout validator already rejects this for desk-only seats.
5. **Open tag may cover the whole chair-only seat.**
   - The tag button is `z-30` and wider than a 1x1 tile (`SeatOverlay.tsx:305`). It hides the seat's own button, so the seat dialog click is blocked on chair-only seats (a desk is larger).
   - The tag has a 44px-ish `before:` hit area (`:305`). It also blocks the name tag and chair art.
   - `layoutTags` already treats open tags as obstacles (`:209`).
6. **Test coverage for non-Standard modes looks thin.** Counts of desk/chair/stand matches in tests: `walk.test.ts` 1, `walk-path.test.ts` 2, `placement.test.ts` 2, `seat-parts.test.ts` 4. Nothing was found for avatar view, idle, monitor and away per mode in `placement.test.ts`, or for fade fallback and reduced motion with a non-Standard shape in `walk.test.ts`.

## Recommendations

- **AC1 desk-only away cue.**
  - Add visible text or an icon to the away `NameTag` only when the seat is desk-only (or for every away tag, keeping Standard unchanged by gating on mode).
  - The text goes in `src/ui/copy/roomlayout.ts` (D36), for example `presence.away: "Away"`.
  - It must not rely on colour (grey tag plus text or icon).
  - `NameTag` has no shape input today. Pass it through from `SeatOverlay` via `DrawList.seats` or a `shapes` prop.
  - Keep the tag width calculation in step: `tagWidth` (`tag-layout.ts:25`) is fixed per char, so include the extra text or `layoutTags` will overlap.
  - Consider a dot-sized tag (`placed.kind === "dot"`, `SeatOverlay.tsx:44`): the icon must still show there.
- **AC2 chair-only.** No code change appears needed. Add a test that a present chair-only seat gives an avatar op, no `screen` op and no `idle` entry. Add a test that an away one gives an empty chair and no avatar.
- **AC3 open tag.** Add a test that `openTagRect` is centred on the desk for a desk-only seat and on the chair tile for a chair-only seat. For chair-only seats, consider offsetting the tag above or below the 1x1 tile so it does not hide the seat button and the chair. Check it at the 390 px map width.
- **AC4.** Add `walk.test.ts` cases for desk-only and chair-only with:
  - `reduced: true` giving `NO_WALKS`
  - a no-door grid giving a fade at the spot with the right view
  - a move between modes
- **AC5.** Add a regression test that a Standard room gives an identical draw list (like the existing "explicit Standard shapes" test at `placement.test.ts:700`).
- **Reserved tile.** Block other seats' desk-only standing spots in `walkGrid`, except as the goal. Cover it in `walk-path.test.ts`. Do this only if it stays inside the ticket's plan (R4); otherwise put it in follow-ups.
- **Out-of-room spot.** Handle it in a unit test or a follow-up (see Gap 4).

## Risks

- Reusing seated frames for standing may look odd, since the avatar anchor assumes a chair. This is accepted (out of scope: new art).
- Making the tag wider for the away text can make adjacent tags truncate or collapse to dots more often (`layoutTags`). The text may be lost in a dot, so the cue must survive that case.
- Idle typing for a standing character reuses the overlay canvas at `chairX/chairY` (`placement.ts:514-526`), so it is only tested through `art.idle`.
- Blocking standing tiles changes door paths for Standard rooms only if one of its seats is desk-only. Standard behaviour is untouched when no desk-only seat exists.

## Open questions

- Is an icon plus text, or text only, wanted for "away"? Is it only for desk-only, or for every away tag (which would change Standard)? AC5 and D107 suggest desk-only only.
- Should the standing spot be blocked for other walkers now, or deferred?
- Where should an open tag sit on a 1x1 chair-only seat so it does not hide the seat button (centred as now, or offset)?
