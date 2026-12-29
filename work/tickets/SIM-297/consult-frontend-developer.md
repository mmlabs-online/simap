**SIM-297 frontend consult (read-only; no tests or scripts run)**

## Findings
1. **Name trap.** Library names come from the key (`src/lib/map-items/library.ts:37,50`), so `scene.tet` would be "scene tet", not "Tết corner". Reset also calls `mapItemName(key)` (`src/server/map-items/edit.ts:275`).
2. **Limits.** Counts live in `src/lib/validate/layout.ts:179-186`. The editor already runs them before saving (`src/lib/layout-editor/draft.ts:100`), so arena, xì dách and tug show a "refused" notice with no extra UI.
3. **Depth already works.** A fixture's depth line is under its front row (`placement.ts:764-769,960`), and only strictly lower lines mask (`depth.ts:64`). Characters on the front row draw in front; characters behind are hidden by the opaque pixels.
4. **Height.** `decor.xmas.tree`, mai and đào are 2 × 2 with 64 px headroom (64 × 128). The packer requires exactly footprint + declared headroom (`pack.mjs:50-53`). Custom art keeps the 32 px overhang limit (`lib/map-items/types.ts:19`).
5. **AI.** `AI_EXCLUDED_PREFIXES` (`brief.ts:23`) lacks `scene.`.

## Recommendations
**Registry and library (AC1, AC2)**
- `keys.json`: group `decor`, dir null, layer `furniture`, tiles [3,2], headroom 64, blocks true, **shadow false**. The automatic shadow (`placement.ts:875-883`) would sit on the open front row; draw it under the backdrop instead.
- `library.ts`: add to `FIXED_SIZE_FIXTURES`, add a name override ("Tết corner"), and make reset use `lib.name`.
- Migration after `20261229110000`: copy the 103-row seed, add `scene.tet` after `decor.xmas.tree` (104), plus the backfill with the `(built-in)` fallback. No ledger part. Add the header pre-check and rollout note, and a `db/migrations/README.md` entry.

**Limit (AC3)**
- Count a `SCENE_KEYS` list (new `src/lib/sprites/scene.ts`), not only `scene.tet`, since the spec says one scene of any kind.
- Add `scene_limit` to `lib/api/error.ts`, the `LayoutRuleCode` union, `save-errors.ts`, `compile-gate.ts`, `ui/copy/api.ts` and `ui/copy/roomlayout.ts` ("A room can have only one scene.").

**Art (AC4)**
- New `scripts/sprites/tet-scene.mjs` (`sprites:tet-scene`, `--export`), reusing `C` and `OUTLINE` from `tet.mjs` without changing its pixels or `TET_KEYS`. Export `assets/art/export/scene.tet.png`; sheet in `.cache/sprites/`, copied to the ticket `screenshots/`.
- Canvas 96 × 128, as tall as mai. Back row is y 64-95, front row y 96-127.
- **Keep y 96-127 fully transparent**, pinned by a test. A standing character spans about y 80-127, so put faces, lanterns and envelopes mostly above y 80, and keep heads readable against the backdrop.
- No readable characters on the envelopes.
- Order: take `atlas-before-sim-297.json` before touching `keys.json`, then `pnpm sprites:pack --keep-atlas`.
- Add the command to `CLAUDE.md` and `scene.tet` to style guide §7 and the §8 headroom line.

**For SIM-298 (depth)**
- This ticket needs no depth change. Keep one sprite with the default front-row line, and do not register standing spots as sit spots here.
- SIM-298 must handle the pet "drawn in front": on an equal line, pets sort before characters (`depth.ts:197`). Static pets with idle off also need checking (`placement.ts:920-930`).

**AI (AC5)**
- Add `"scene."` to the prefixes. Add `brief.test.ts` and `compile.test.ts` cases.

**Dev page**
- `/dev/tet-scene`, gated like `/dev/tet-decor`, with `DEMO_FIXTURE_MARKER` and `page.test.tsx`.
- Show a walled room and a lobby-style room at several zooms. Put three standing motions on the front row through `layerPainters` (`remote`, as at `BusyRoomDemo.tsx:225`) and people one and two rows behind.
- Add `scene_limit` to `/dev/arena-limit` for the message screenshot. The palette preview needs the editor; if that is unavailable, the PR says why.

**Change together**
- Atlas: `public/sprites/office.{png,json}`, `ui/announcements/officeScene.ts` (version, and prop x/y if moved).
- `committed-atlas.test.ts`: new keys in `LATER_KEYS` (`:118`) and the explicit filters near `:980, :1320, :1353, :1402, :1432`, plus new tests.
- `registry.test.ts:143` (headroom list), `placeholders.test.ts`, new art test.
- 103 → 104: `library.test.ts` (also fixtures 77 → 78), `item-spec.test.ts`, `placement.golden.test.ts`, `layout.golden.test.ts`, `map-items.db.test.ts` (`:741`).
- Snapshots: placement, editor, layout. Additions only.
- `sql-sync.test.ts`: exclude the key from the SIM-042 `later` set (`:149-163`) and add a backfill test.
- `schema-check.mjs`: counts (`:1712-1744`), `newKeys` (`:1767`), exclusion list (`:7269`).
- New cases: `palette.test.ts`, `layout.test.ts`, `place-tool.test.ts`, `save-errors.test.ts`, layout `route.test.ts`, `layout.db.test.ts`, `map-items-edit.db.test.ts` (rename, reset, resize refused).

## Risks
- BUG-046: seated people behind the 96 px wide backdrop will paint over it. Fix it first, or accept it visibly in the screenshots.
- On the top two rows the roof overhangs above the room, as the trees do.
- `no-photo-on-map.test.ts` fails on "photo" in sprites or roomlayout code, including comments in `scene.ts`.
- Atlas conflicts if another ticket re-packs first: regenerate, never hand-merge.
- An older image drops a placed scene and deletes it on the next save.

## Open questions
None blocking. Default for the art: nothing at all on the front row, not even a mat or side pots.
