# BUG-043: Hair styles 2, 3 and 5 face east while the avatar walks west

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | unknown (production build Ming recorded, 2026-12-17) |
| Introduced in | unknown (suspected GAME-005 for styles 2 and 3, GAME-007 for style 5; history before #517 is squashed) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/542 |

## Report
Ming, 2026-12-17 (screen recording of the room map): "nhân vật di chuyển về bên trái thì người lại k quay về bên trái?"
The recording shows Ming's avatar (striped dark hair, style 5) walking left; the hair's face opening stays on the right,
so the character looks like it still faces right. Walking right looks correct.

## Environment
- Room map, own avatar walking (click-to-move); any browser. Built-in hair styles 2, 3 and 5.

## Steps to reproduce
1. Pick hair style 5 (or 2 or 3) for your character.
2. On the room map, walk left.

## Expected
- The hair is drawn facing west: every `avatar.hair.<n>.w` (and `avatar.hair.<n>.trim.w`) frame is the mirror of its `.e` frame, as for styles 1, 4, 6 and 7.

## Actual
- `avatar.hair.{2,3,5}.w` and `avatar.hair.{2,3,5}.trim.w` in `public/sprites/office.png` are pixel-identical to the `.e` frames (not mirrored), so the hair faces east over a west-facing head.

## Root cause
**confirmed** (scripted pixel compare of the atlas and the source sheet). The MetroCity source
`assets/art/sources/metrocity/v1/Hair/Hairs.png` has, in rows 5, 6 and 7 (styles 3, 5, 2 via `HAIR_ROWS`), the left
column frame 0 (column 18) as a copy of the right column frame 0 (column 6); walk frames 1–5 there are mirrored
correctly. `scripts/sprites/metrocity.mjs:440` cuts each hair direction from frame 0 (`DIR_COLUMNS[d] + STAND_SRC`), so
the copied cell goes into `assets/art/derived/metrocity-hair.png` and the atlas; the trim variants
(`scripts/sprites/wardrobe.mjs`) are cut from those hair frames and inherit it. The resolver
(`src/lib/sprites/character.ts:113`) correctly prefers an own `w` frame, so it draws the wrong art.

## Scope
- Derive every hair style's `w` cell from the mirrored `e` cell instead of the source's `w` column; regenerate the
  derived sheets and the atlas.

## Out of scope
- Other layers (body, shirt, head, wardrobe) — their `w` frames are already mirrors of `e`, except the
  `avatar.top.uniform-orange.*.w` frames, which are not mirrors and not identical (own art; not this bug).
- Pets.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (a test that every committed `avatar.hair.<n>[.trim].w` frame is the pixel mirror of `.e`).
- [ ] The expected behaviour above holds.
- [ ] All checks pass.

## Technical notes
- Files: `scripts/sprites/metrocity.mjs` (hair cells), possibly `scripts/sprites/derive.mjs` (a mirror step) or the
  existing `mirrorPaint` approach, `assets/art/derive/metrocity-hair.json`, `assets/art/derived/*`, `public/sprites/office.{png,json}`,
  a test next to `scripts/sprites/committed-atlas.test.ts`.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that level cannot see the bug.

## Notes / answers from Ming
- 2026-12-17: "Ghi BUG và sửa" (record and fix now).

## Handoff
- 2026-12-17 — claude — recorded (batch branch claude/happy-bell-jpwayi, cloud session's mandated branch)

### 2026-12-17 — claude — DONE
- Agent calls: 3 (planner×1 sonnet ~49k, implementer×1 ~47k, reviewer×1 ~44k)
- Done: hair w cells mirrored from e (new derive `mirror` step); atlas regenerated, only the 6 hair w frames changed; regression test in committed-atlas.test.ts; PR https://github.com/mmlabs-online/simap/pull/542.
- In progress / next: Ming merges; after merge walk left with hair 5 to confirm.
- Gotchas: `pnpm sprites:pack --keep-atlas` (some source sheets absent in the cloud env); OFFICE_ATLAS_VERSION must follow the atlas hash.
