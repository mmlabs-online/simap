# Consult — frontend-developer (SIM-110)

## SIM-110 consult (frontend, read-only)

### Findings
Most of SIM-110 already works through SIM-105/108/109 plumbing. The real gaps are one UI cue, one open question about idle, and missing tests.

**Already working per mode** (no code change expected, but no tests prove it):
- **Walk target.** `walkGrid` takes `shapes` and builds `spots[seat]` from `seatParts().spot` (`src/lib/sprites/walk-path.ts:78-82`). `pathFromDoor` and `plan()` use `grid.spots` (`walk-path.ts:136`, `src/lib/sprites/walk.ts:117,143,156`).
  - A desk-only walk therefore already ends on the standing tile.
  - The no-door and unreachable fallback is `fade()` at the same spot (`walk.ts:132-140,158`).
  - Reduced motion returns `NO_WALKS` before any plan (`walk.ts:173`), so it is mode-independent.
  - `RoomMap.tsx:131` already passes `shapes` to `walkGrid`.
- **Avatar draw.** `placement.ts:509-532` draws the avatar at `chairX/chairY`, which is `parts.spot` (`:399-401`). It uses `facingView(s.dir)`, so the standing frames reuse the seated frames, as the ticket's out-of-scope note allows.
  - `presence === "away"` draws no avatar. That covers desk-only away (no character) and chair-only away (the chair stays drawn by SIM-105, with no avatar).
- **Chair-only: no typing idle and no monitor glow.** This is automatic. A chair-only seat draws no devices (`placement.ts:405-407`), so `s.monitors` is empty. That makes `idleSeat` false (`:514`) and emits no `screen` op (`:528`).
- **Desk-only: typing idle and monitor on.** `idleSeat` and the screen glow work when the desk has a monitor device.
- **Open tag anchor.** `openTagRect` centres on the seat's own box (`src/lib/sprites/tag-layout.ts:36-48`, called at `SeatOverlay.tsx:196`). The box is the desk, or the 1x1 chair tile for chair-only (`placement.ts:443-444`). The anchor is therefore already correct, but untested.

**Real gaps:**
1. **Desk-only away cue is missing.** `NameTag` shows only a hollow ring for away (`SeatOverlay.tsx:41-43`). The ring is `aria-hidden`, and the dot-kind tag (`:44-60`) has no room for text. The spec wants an "away" icon or text for desk-only (spec `docs/spec-v1.md:1094-1096`; the ticket's AC1).
   - `DrawList.seats` does not carry the mode. Only `devicesHere` (chair-only with devices) is carried (`placement.ts:445-447`), so `SeatOverlay` cannot tell a desk-only seat.
   - The seat button's aria-label already ends in ", away" (`src/ui/copy/roomlayout.ts:41`), so assistive tech is covered. The visible cue is what is missing.
2. **Grey name tag.** `TAG_LOOK.away` is already `bg-tile text-text-secondary` (`SeatOverlay.tsx:22`), so no change is needed. Chair-only away only needs a test.
3. **Idle depends on a monitor device.** The spec says a desk-only seat shows "typing idle and monitor on" (`spec:1095`). Code gives idle and glow only when the seat has a non-placeholder monitor device (`placement.ts:514`, `:420`). A desk-only seat with no monitor sits there as a static standing character. This is the same rule as Standard, so I would leave it and say so in the plan.
4. **Open tag on a chair-only seat.** The tag is wider than the 1x1 tile and sits at z-30 (`SeatOverlay.tsx:305`). It will overlap the avatar, the tile and the "devices here" badge (`-top-1 -right-1`, `:265`). It is correct by spec but visually crowded. Check it manually at zoom 0.5 and 2.

### Recommendations
- **R-a (AC1, desk-only away).** Add an optional flag to `SeatBox` in `placement.ts`, mirroring `devicesHere` and set only when `shape.mode === "desk"`, for example `standing?: true`. Standard seats stay identical because the field is absent. In `NameTag`, take a `standing` argument and, when presence is away, add an explicit "away" text or glyph.
  - Handle the `kind === "dot"` branch as well.
  - Put the copy in `src/ui/copy/roomlayout.ts` (D36).
  - Pass the flag from `SeatOverlay.tsx:289`.
- **R-b (AC2, AC3).** Add no code unless the tests show a defect. Add the tests listed below.
- **R-c (AC4).** Add `walk.ts` tests (`startWalks`/`presenceStep`) with a `walkGrid` built from desk-only and chair-only shapes. Cover reduced motion and the no-door fade, and assert the end tile equals the spot.
- **R-d (AC5).** Keep the existing "explicit Standard shapes give the same draw list" test as the guard. Run the full suite with no expectation changes.

### Skipped SIM-109 tests: add both in SIM-110
Yes, add both. The SIM-109 reviewer flagged both as should-fix and named SIM-110 as the natural home (`work/tickets/SIM-109/review.md:40,54`). SIM-110 touches the same code and the avatar-per-mode behaviour is now its core acceptance.
1. **`placement.test.ts`: occupied avatar per mode.** Cover standard, desk-only and chair-only, with `presence` present and away.
   - Assert avatar ops at the spot tile.
   - Assert no avatar when away.
   - For chair-only, assert no `idle` entry and no `screen` op.
   - For desk-only with a monitor, assert an `idle` entry and a `screen` op.
   - The reviewer's one-off result for chair-only was 3 avatar frames at (96,64).
2. **`RoomMap.test.tsx`: `seatShapes` forward.** Mock `@/lib/sprites/placement` and `@/lib/sprites/walk-path`. Assert that `buildDrawList` gets `shapes === seatShapes` and that `walkGrid` gets it as its 3rd argument (`RoomMap.tsx:131,164`). Also assert that the memo deps (`:134`, `:173`) re-run when `seatShapes` changes.

### Other tests to write
- **`SeatOverlay.test.tsx`**
  - The desk-only away tag shows the away cue, for both the tag and dot kinds.
  - A chair-only away tag is grey with the ring and has no extra cue.
  - The open tag for a chair-only seat is centred on the 1x1 box, and the desk-only open tag is centred on the desk (`openTagRect` unit test).
  - Click on the chair-only button calls `onSelect` (a SIM-109 nit).
- **`walk-path.test.ts`**
  - `spots` and `chairs` per mode (desk-only has a spot and no `chairs` entry).
  - `pathFromDoor` ends on the standing tile.

### Risks
- **Layer rule (R1).** The new `SeatBox` field is `lib` to `ui`, which is allowed. `check:layers` stays clean as long as `SeatOverlay` imports nothing from `src/server`.
- **Standard regression.** A new non-optional field or label change would break the Standard identity. Keep the field optional and absent.
- **Name-tag layout.** A wider desk-only away tag can change `layoutTags` placement and collide with the open tag obstacles. Test with adjacent seats.
- **Reserved standing tile.** It is not in `blocked` (`walk-path.ts:79` fills the desk only). Walkers can pass through another person's standing tile, which is harmless. Items placed on the tile are a layout-validator concern from earlier tickets, not SIM-110.
- **Scope (R4).** Do not touch `avatar.ts` frames, because new art is out of scope.

### Open questions
1. **Away cue form.** Text "Away" in the tag, or a glyph only? I suggest the ring plus the word "away", with the glyph kept in the dot variant. This is a Ming UX default.
2. **Idle without a monitor.** Confirm the desk-only "monitor on" rule applies only when the seat has a monitor device (see Finding 3).
3. **Chair-only open tag overlap.** Accept the open tag covering the chair and avatar, or offset it above the tile? The spec says "sits on the chair", so I recommend leaving it as is.

**Files:** `/home/user/simap/work/tickets/SIM-110/ticket.md`, `/home/user/simap/work/tickets/SIM-109/review.md`, `/home/user/simap/src/lib/sprites/placement.ts`, `/home/user/simap/src/lib/sprites/walk-path.ts`, `/home/user/simap/src/lib/sprites/walk.ts`, `/home/user/simap/src/lib/sprites/seat-parts.ts`, `/home/user/simap/src/lib/sprites/tag-layout.ts`, `/home/user/simap/src/ui/roomlayout/SeatOverlay.tsx`, `/home/user/simap/src/ui/roomlayout/RoomMap.tsx`, `/home/user/simap/src/ui/copy/roomlayout.ts`.
