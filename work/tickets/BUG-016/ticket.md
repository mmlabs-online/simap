# BUG-016: Devices on a desk spill off the tabletop and overlap (n/e/w desks, non-standard desk art)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Found in | unknown (seen on current `main`, after v0.2.18) |
| Introduced in | SIM-035 (desk device slots), worse since seat sets (SIM-104…SIM-111) added other desk art; exact commit unknown (shallow history) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/304 |

## Report
Ming, 2026-12-06: "Khi hiển thị device trên desk đang có nhiều vấn đề" (displaying devices on a desk has many problems), with four room-map screenshots:
1. and 3. A `desk.single` with its chair to the north (desk direction `n`): monitors, a PC box and small items cluster on the desk's front face and legs and hang below the desk's bottom edge. They overlap each other.
2. A `desk.single` with its chair to the west (direction `w`): two tall dark monitors overlap in one column on the desk's right edge, and a grey box plus a small item hang below the desk.
4. A desk with drawers (seat-set or catalog desk art), chair to the north: the monitor sits on the drawer front, not on the tabletop, and only its top strip is visible.

No personal data in the screenshots.

## Environment
- Room map (check-in view and room maps), any browser. Desk art `desk.single` in directions n/e/w, and seat-set or catalog desk art in any direction.

## Steps to reproduce
1. Place a seat whose desk faces `n` (chair north) or `w`/`e` (chair beside a vertical desk).
2. Place 3 or more devices of mixed kinds on that seat (for example 2 monitors, a laptop, a PC, an IP phone and one other type).
3. Open the room map.

## Expected
- Every device on a desk is drawn inside the desk's tabletop, in every desk direction and for every desk art (built-in, package, seat-set or catalog art).
- No two devices on one desk overlap. When the tabletop has no room left, the extra devices collapse into one "+N" marker instead of stacking.
- Monitors sit along the edge away from the occupant, laptop and phone near the occupant, and a PC under the desk, as seen in screen space.

## Actual
- Scripted check (one-off Vitest probe on `placeDevices` + manifest frames, 2026-12-06), `desk.single`, devices [Monitor, Monitor, Laptop, PC, IP Phone, other]:
  - `s`: phone and PC overflow the desk bottom by 2–6 px (close to correct).
  - `n`: both monitors at y 6..36 against a desk sprite y −19..34, so they overflow the bottom and cover the front face and legs. "other" overflows too.
  - `e`: both monitors at x −4..20 overflow the desk's left edge (−3). Phone and other overflow the bottom.
  - `w`: both monitors in one column x 12..36 overflow the right edge (35) and overlap each other vertically by 24 px (y 11..34). The PC overflows the bottom by 7 px.
- Other desk art (screenshot 4) gets the same `desk.single` offsets, so devices land on its drawer front.

## Root cause
**Confirmed** (scripted check above):
- `src/lib/sprites/device-slots.ts:30` `SLOTS` holds fixed per-kind pixel offsets (`du`/`dv`) tuned by eye for a `desk.single` facing `s`. `placeDevices` (`device-slots.ts:131`) rotates them with `AXES` (`device-slots.ts:123`) to the other directions. In the 3/4 view the tabletop sits above its tile row and the lower part of the sprite is the front face and legs, so flipping `dv` for `n` pushes devices onto the front face. For `e`/`w` the 47 px tall monitor frames in one column collide.
- `placeDevices` gets only the desk tile, footprint and direction (`src/lib/sprites/placement.ts:465`), never the desk art's shape. So seat-set or catalog desk art reuses the `desk.single` offsets.
- There is no collision or bounds check. `STACK` (`device-slots.ts:56`) only shifts the 3rd+ device of one kind by [3, −3] px, and devices of different kinds share the same two tiles.
- **Suspected**, not reproduced: in screenshot 4 the lower part of the monitor is hidden by draw order (`hostRow`, `placement.ts:475`) against the next row of desks and chairs.

## Scope
- Give each desk frame a tabletop rect per direction (for example a `top` rect in the sprite manifest / registry for built-in and package desks). For desk art without one (seat-set art, catalog images), derive a default from the drawn box.
- Replace the fixed offsets with a screen-space layout inside the tabletop rect: monitors along the edge away from the occupant, laptop and phone near the occupant, PC under the desk. Clamp every frame inside the rect, never overlap two frames, and draw a "+N" marker when no room is left.
- Keep the D61 kind-from-catalog rule and the existing per-kind order (primary first).
- Check (and fix if confirmed) the draw-order clipping in screenshot 4.

## Out of scope
- Scaling uploaded catalog device images to the slot size: BUG-017.
- New device art or new desk art.
- The Device types page preview (`src/ui/deviceTypes/device-types-state.ts` uses `SLOTS`): keep it working, do not redesign it.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (`src/lib/sprites/device-slots.test.ts`, or a new `desk-devices.test.ts`, name it in the plan). For directions s/n/e/w and at least `desk.single`, `desk.pair` and one desk without a declared tabletop rect, with 1 to 6 mixed devices, no device frame leaves the tabletop rect and no two device frames overlap.
- [ ] Past the room limit the extra devices show as one "+N" marker (tested).
- [ ] Screenshots 1–4 situations look right on `/dev/roommap` (before/after screenshots recorded in impl-log).
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/sprites/device-slots.ts`, `src/lib/sprites/placement.ts` (call site, monitor screen rects, `hostRow`), sprite manifest / registry for the tabletop rects (`scripts` that pack `public/sprites/office.json`, if the rect lives there), `src/ui/deviceTypes/device-types-state.ts` (uses `SLOTS`).
- The monitor screen rects (`placement.ts:493`) feed the lit-screen glow. Keep them in sync with the new positions.
- Test level: the bug test level in `.claude/loop.config.md` (Vitest unit test on the pure placement code).

## Notes / answers from Ming

## Handoff
### 2026-12-06 — claude — DONE
- Agent calls: 9, tokens ~660k total (software-architect×1 53k, frontend-developer×1 47k, planner×1 102k, implementer×3 144k/87k/57k, reviewer×3 72k/59k/39k; agent-file default models).
- Done: recorded as BUG-014, renumbered to BUG-016 because #302 took BUG-014/015 on `main`. Screen-space tabletop layout, PC avoids the chair and person, D62 A3 stacking kept. Review PASS on attempt 3 after 2 reworks (monitors above the desk on s, hidden PCs; then PC on the chair for n/e). Fix PR #304, together with BUG-017.
- In progress / next: Ming reviews and merges #304, then checks it in a real room (list in the PR).
- Gotchas: `/dev/roommap` returns 500 at HEAD (missing ApiFetchProvider), so the evidence is composited draw lists. The "+N" marker needs a D-row amending D62 A3.
