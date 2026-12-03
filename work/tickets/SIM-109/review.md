# Review — SIM-109

## Attempt 1
Verdict: PASS

Date: 2026-12-03. Branch `claude/amazing-faraday-pm9e1x`, diff `origin/main...HEAD` (bookkeeping in `work/backlog.md`, `work/batches/`, other tickets ignored).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1390 files)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 1334 files, no violations"
- `pnpm test` — exit 0, 518 files passed / 1 skipped; 5146 tests passed / 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no DB change in this ticket)

Matches impl-log.md.

### Acceptance criteria
- [x] Desk-only draws only the desk, chair-only only the chair, Standard unchanged. Evidence: the draw itself is SIM-105's and is tested in `placement.test.ts` › "explicit Standard shapes give the same draw list as no shapes", "desk-only seat draws the desk and no chair frame…", "chair-only seat draws one chair frame and no desk; no device ops…", and `item-art.test.ts` › "desk-only: desk art only" / "chair-only: chair art…" (check-in art). Map wiring: `RoomMapSection.test.tsx` › "passes view.seatShapes to RoomMap; a view without them passes undefined" (passes). `RoomMap.tsx:164` passes `shapes: seatShapes` to `buildDrawList`, `RoomMap.tsx:131` passes it to `walkGrid`, and both memo dep lists include it (`:134`, `:173`). `CheckinPage.tsx:125` passes `mapView.seatShapes` to `placedArtEntries`. No existing expectation changed. Standard identity holds because `devicesHere` is only spread in for `mode === "chair"` (`placement.ts:445-447`).
- [x] Seat state overlays (empty, occupied, mine, cannot seat) show on every mode. Evidence: `placement.test.ts` › "overlays per mode: mine tints the seat box tiles, cannot and pending show on every mode" (Standard/desk 2 tints, chair 1; cannot, pending, empty on all three). `overlay.test.ts` › "overlayFor on a 1x1 chair-only box". Occupied (avatar): desk-only asserted by SIM-105's test and Standard by the existing avatar tests. Chair-only is not asserted by any committed test, so I checked it with a one-off script (scratchpad vitest, `buildDrawList` with an occupied view): standard 3 avatar frames at 96,96; desk 3 at 96,96; chair 3 at 96,64 (on the chair's own tile at x=3,y=2). The avatar code (`placement.ts:512`) does not branch on mode. See Issue 1.
- [x] A chair-only seat with devices draws no device sprites and one marker that is not colour alone; without devices, no marker. Evidence: "no device ops" is SIM-105's chair-only test. `placement.test.ts` › "devicesHere: set only on a chair-only seat with devices" covers chair+devices = true, plus the field being absent for chair without devices, desk-only with devices and Standard with devices. `SeatOverlay.test.tsx` › "one aria-hidden marker with a glyph and text inside the chair-only button…" checks exactly one marker at zoom 0.5 and 2, with SVG glyph and "Devices here" text, and "no marker without devices…". Glyph plus text plus shape means the marker is not colour alone.
- [x] Click and keyboard focus open the seat detail on all modes. Evidence: every `SeatBox`, the 1x1 chair-only box included, renders as a native `<button type="button">` with `onClick={() => onSelect?.(seat.code)}` (`SeatOverlay.tsx`, unchanged). A native button is focusable and Enter/Space trigger click. `SeatOverlay.test.tsx` › "no marker without devices; the 1x1 chair-only box is still a real button". The marker is `pointer-events-none` (`SeatOverlay.tsx:261-279`), so it never takes a click. The new test does not call `onSelect` (`onSelect` is threaded through the `draw` helper but never asserted). The existing SeatOverlay click tests cover the same button code for every box, so this is a nit.

Manual row (Standard room unchanged in the browser): not run by me (no local DB in this review). The unit-level Standard identity tests above support it. It stays in the PR as an optional manual check.

### Accessibility of the "devices here" marker
- The marker span is `aria-hidden="true"`, and the button has an explicit `aria-label`, so the visible text is never announced twice. The accessible name gets the suffix `", devices here"` (`SeatOverlay.tsx:226-228`) and the SVG is inside the hidden span. Correct pattern.
- The suffix applies to both the normal and the presence label, because `baseLabel` covers both branches. Only the normal label is asserted in tests (nit).
- Not colour alone: a monitor glyph plus the words "Devices here". It uses the same `bg-text-primary` / `text-surface` tokens as the existing name tags, so contrast matches the approved tags.
- Pointer and focus: `pointer-events-none`, and it sits inside the button, so the focus ring and click target are unchanged. At low zoom the right-anchored badge can extend over neighbouring tiles. Ming accepted that (Q19 default), and it takes no pointer events.

### Issues
#### Issue 1 — 🟡 should-fix — test coverage (R5)
- **Where**: `src/ui/roomlayout/RoomMap.test.tsx` (planned case not written); `src/lib/sprites/placement.test.ts` (planned "occupied avatar per mode" case not written).
- **Expected**: plan.md "Tests to write" lists `RoomMap.test.tsx › seatShapes reaches buildDrawList and walkGrid` and `placement.test.ts › occupied seat draws the avatar at the spot in every mode`.
- **Actual**: neither exists, which impl-log admits. Judgement: not a blocker.
  - The RoomMap wiring is two prop forwards with no logic (`RoomMap.tsx:131,164`). Typecheck cannot catch a dropped optional prop, but the forward is plain in the diff, and `RoomMapSection.test.tsx` plus SIM-105's `buildDrawList`/`walkGrid` shape tests cover both sides of it.
  - The avatar path is SIM-105's unbranched code. The chair-only case was missing from the suite, and my one-off run above shows it works.
  - R5 ("new logic has tests") is met for the new logic SIM-109 adds: `devicesHere` in placement and the marker plus label in SeatOverlay are both tested.
- **Fix instruction** (optional, or a follow-up): in the existing "chair-only seat draws one chair frame…" test, add `expect(keys.some((k) => k.startsWith("avatar.body"))).toBe(true)`. In `RoomMap.test.tsx`, add a `vi.mock("@/lib/sprites/placement")` spy that asserts `buildDrawList`'s 6th argument has `shapes === seatShapes`.

### Rules (CLAUDE.md)
No violations found. R1: UI imports only `@/lib/seat-sets/shape` (type) and `@/lib/sprites/*`, and `check:layers` is clean. R2/R6/R7/R3: no schema, server, auth or config change. R4: every changed source file is in the plan's file list, and no High path is touched. D36: the copy is in `src/ui/copy/roomlayout.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `SeatOverlay.test.tsx`: the `draw` helper takes `onSelect` but no test uses it. Either drop the parameter or assert a click on the chair-only button calls `onSelect("C1")`.
- The presence-label branch with the `devicesHere` suffix is untested (same code path as the normal label).
- The marker test's shape object omits `setId` (it is a `SeatShape`, not a `SeatShapeRef`). This is harmless.

### Follow-ups (out of scope)
- Add the two skipped tests from Issue 1 if the implementer does not add them here (SIM-110 touches `RoomMap.tsx`/`placement.ts` next, which makes it a natural place).
