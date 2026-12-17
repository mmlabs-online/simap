## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| scripts/sprites/derive.mjs | new `mirror` step (whole-cell flipX) |
| scripts/sprites/metrocity.mjs | hair `w` cell cut from the `e` column + `mirror` last step |
| assets/art/derive/metrocity-hair.json, wardrobe-hair-trim.json, assets/art/derived/metrocity-hair.png, wardrobe-hair-trim.png | regenerated (`node scripts/sprites/metrocity.mjs`, `node scripts/sprites/wardrobe.mjs`, `pnpm sprites:derive`) |
| public/sprites/office.png, office.json | `pnpm sprites:pack --keep-atlas` (imersa source sheets are absent here) |
| scripts/sprites/committed-atlas.test.ts | regression test; pinned "unchanged" tests skip digest of the 6 re-cut keys (`BUG_043_RECUT`) |
| scripts/sprites/derive.test.ts, metrocity.test.ts | mirror step test; updated hair cell test |
| src/ui/announcements/officeScene.ts | `OFFICE_ATLAS_VERSION` follows the new atlas hash (two tests pin it) |
| docs/art/style-guide.md | one sentence for `mirror` |

### Tests added
- committed-atlas: every avatar.hair.<n>.w and .trim.w frame is the pixel mirror of .e (7 styles x 2).
- derive: mirror step. metrocity: hair cell test updated.
- Regression test failed before the fix (`AssertionError: avatar.hair.2.w ... not equal`), passes after.

### Check results
- format:check, typecheck, check:layers, build: exit 0.
- test: 1011 files passed, 10814 tests passed, 7 skipped.
- Scripted atlas diff old vs new: only avatar.hair.{2,3,5}.w and avatar.hair.{2,3,5}.trim.w changed; other styles byte-identical.

### Out-of-plan files
- src/ui/announcements/officeScene.ts (atlas version constant, pinned by tests).

### Follow-ups
- None.

### Scope self-check
Only hair/trim w frames changed; no wardrobe.mjs change needed.
