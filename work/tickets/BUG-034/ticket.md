# BUG-034: Layout editor "Add items" palette shows a preview image only for seats, not for decoration items

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | production (unknown version, 2026-12-16) |
| Introduced in | unknown (present in v0.4.5; the repo history before 2026-12-13 is squashed) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/480 |

## Report
Ming, 2026-12-16: "ở page edit layout room. Tôi muốn các item trang trí có ảnh review như phần Seat" (on the room
layout edit page, I want the decoration items to have a preview image like the Seats section).

Screenshot (not committed): the editor's right column, "Add items" with "Search items". In the list, the "Seats"
group rows ("Standard", "desk only", "Music") each start with a small desk/chair picture; the next groups ("bin" →
"bin trash", "cabinet", …) show only the item name, no picture.

## Environment
- Production, desktop browser, Admin, room layout editor.

## Steps to reproduce
1. As an Admin open a room's layout editor.
2. Look at the "Add items" palette below the search box.

## Expected
- Every fixture (decoration) row shows a small preview of its art before its name, the same size and style as the
  seat rows, using the org catalog's art (custom image when set, else the library sprite).

## Actual
- Only seat-set rows have a picture; fixture rows are text only.

## Root cause
**Confirmed** (from the code): `src/ui/roomlayout/Palette.tsx:208-216` renders `<SeatPreview>` only when `e.set`
is present (seat-set entries). Fixture entries (`kind: "fixture"`, `sprite` = catalog key) get no preview, although
the palette already receives `atlas`, `catalogImages` and `previewItems` and `ItemSwatch` can draw any catalog item
(`Palette.tsx:60-76`).

## Scope
- Draw an `ItemSwatch` before each fixture row's name, from the same catalog row the map draws (custom image or
  library sprite, first frame / south-facing for directional items), fitted into the seat preview's box; an empty
  slot of the same size when the art is missing or still loading, so names stay aligned.

## Out of scope
- The Map items catalog page and the sprite browser.
- Palette search, grouping and ordering.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) —
  a `Palette.test.tsx` case that a fixture entry with a catalog row renders an `ItemSwatch` preview, and one without
  art renders the empty slot.
- [ ] The expected behaviour above holds; seat rows unchanged; tall/wide items stay inside the preview box.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/Palette.tsx` (maybe a small `FixturePreview` beside `SeatPreview`),
  `src/ui/roomlayout/ItemSwatch.tsx` if a fit-to-box size is needed, `Palette.test.tsx`.
- Check that `previewItems` (`artItems` in `LayoutEditor.tsx:343`) holds every shown fixture's catalog row, not only
  those already used in the layout; if not, pass the palette catalog rows.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that
  level cannot see the bug.

## Notes / answers from Ming

## Handoff

### 2026-12-16 — claude — DONE
- Agent calls: planner×1 sonnet, implementer×1, reviewer×1 sonnet (token counts per call not reported to the orchestrator).
- Done: FixturePreview draws the catalog ItemSwatch before each fixture row in the Add items palette. Batch PR https://github.com/mmlabs-online/simap/pull/480 (with BUG-032, BUG-033, BUG-034, SIM-213).
- In progress / next: Ming checks the layout editor after merge.
- Gotchas: LayoutEditorViews.test.tsx regex relaxed for the new preview span (impl-log).
