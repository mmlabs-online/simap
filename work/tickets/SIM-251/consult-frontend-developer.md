# Consult: frontend-developer (SIM-251)

**SIM-251 consult: make the existing `sofa` directional (no new library item, no migration)**

**Findings**
- **Frame resolution already supports this.** `resolveFrameKey` (src/lib/sprites/frame-key.ts:8-13) maps rotation to a direction (0=s, 90=e, 180=n, 270=w). It uses `<sprite>.<dir>` when that key exists in the registry with a matching `dir`, and otherwise falls back to the plain `sofa` key. The registry entry today is `sofa`, `dir: null`, tiles [2,1] (keys.json:3454-3461). Adding `sofa.e` and `sofa.w` entries (`dir` e/w, tiles [1,2], same group/layer/blocks/shadow) makes the sofa directional with no other code. `chair.public.*` (keys.json:2577-2612) is the precedent, but it uses `artOf` because it has no art of its own.
- **`directional` is derived, not stored, for library rows.** `SPRITES` in item-spec.ts:75-84 marks a base key directional as soon as any `<base>.<dir>` entry exists. `LIBRARY_ITEMS` takes `directional` from `spriteInfo` (map-items/library.ts:33-43). The DB `directional` column is only for custom rows and is null for library rows (db/migrations/20261207120000_map_items_custom.sql:14-28). So the LAY-07 phase 3 "directional is fixed after creation" rule does not apply to library rows. The catalog seed rows hold only org, key, name, group, w, h (e.g. 20261217200100_map_items_xmas.sql:60). The library `w`/`h` come from `footprintOf(sofa, 0)`, which stays [2,1] (library.ts:35). So `map_items_seed` already matches `LIBRARY_ITEMS`, and no migration or backfill is needed. I did not run the sql-sync test.
- **Footprint rotation is automatic.** `footprintOfSpec` swaps w and h at 90/270 (item-spec.ts:244-246). A 2x1 sofa becomes 1x2 at E/W, and a resized WxH sofa becomes HxW.
- **Existing placed sofas are unaffected.** Today a non-directional item only takes rotation 0, and the editor snapshots show `layout_bad_rotation` for sofa turns (editor.golden.test.ts.snap:3484-3491). So every stored sofa has rotation 0, which resolves to the plain `sofa` frame as before.
- **Sit spots.** `SIT_RULES.sofa = { dir: "s" }` (sit-spots.ts:17). `sitSpotsOf` already handles E/W: one spot per tile of the east or west column (sit-spots.ts:39-42). Changing the rule to `{ dir: "rotation" }` gives the AC behaviour. At rotation 0 it gives `s`, the bottom row, same as now. Update the comment at sit-spots.ts:12-14.
- **N is the open design point.** At rotation 180 (`n`), `resolveFrameKey` falls back to the plain `sofa` art. It would draw as an ordinary south sofa, but with the "rotation" rule its sit spots would face `n` on the top row, which contradicts the art. `allowedRotations` (rotations.ts:11-12) returns all four rotations for any directional key unless it is in `NS_ONLY`.
- **Resize (OQ-123).** `catalogSpecs` takes w/h from the row and everything else from the registry (item-spec.ts:222). A vertical sofa resized to 1xH gets H spots on its column. In placement.ts:391-393 a row resized away from the library footprint is bottom-aligned (`shift`) and the art is not stretched. This is the same behaviour as a resized horizontal sofa today. Note that line 391 compares against the rotation-0 library size, so a vertical frame (tiles [1,2]) is compared against [2,1] and never counts as "library sized". Check this in the placement golden tests.

**Recommendations**
1. **Make `sofa` directional by adding the registry keys.** Add `sofa.e` and `sofa.w` to keys.json (group `sofa`, layer `furniture`, tiles [1,2], blocks true, shadow true), and keep plain `sofa` as the south frame. Register them before running `sofa-vertical.mjs --export` and `pnpm sprites:pack --keep-atlas`, because the packer errors on unknown keys. Ties to AC1 and AC2.
2. **Refuse north.** Add a facing restriction to rotations.ts, like `NS_ONLY`. For example, an `ESW_ONLY` set containing `sofa` makes `allowedRotations` return [0,90,270] and `allowedDirs` return [s,e,w]. Make `nextRotation` cycle 0→90→270→0. Do this rather than falling back to the plain art for N, because a fallback would look south-facing and have north-facing spots. It also keeps the AI brief's facings (layout-ai/brief.ts:63) limited to s/e/w for free. Ties to the plan-must-say-what-N-does scope item.
3. **Set the sit rule.** Change `SIT_RULES.sofa` to `{ dir: "rotation" }`. Add unit tests for E, W and unchanged S, plus a resized 3x1→1x3 case. Ties to AC3.
4. **Update the existing tests and snapshots.** Update editor.golden.test.ts.snap, which currently expects `layout_bad_rotation` at lines ~3483-3491, ~4068-4076 and ~4653-4661, plus the items and tray lines. Update placement.golden.test.ts.snap (lines ~2857-2899) and add E/W cases. Update item-spec, registry and library tests, the committed-atlas fixtures, and the hard-coded atlas version and coordinates in `officeScene.ts`. Check the palette: `catalogPalette` lists a directional sprite once by base key (palette.test.ts:41), so the sofa still appears once.
5. **Spec and docs.**
   - Edit LAY-07 *Sittable items* (docs/spec-v1.md:855) to say the sofa is directional with art for s/e/w, that north is not offered, and that E/W give 1xH and H spots on the facing column.
   - Update the OQ-123 mention near spec lines 4215-4216.
   - Add the `sprites:sofa-vertical` package script and the CLAUDE.md Commands line.
   - Drop the "db" area and the migration scope from the ticket if the plan agrees.
6. **Check the chat/PRE-09 path.** Confirm that the server's sit-spot arbitration and the client use `sitSpotsOf` with the rotated footprint. A grep for `sitSpotsOf` callers should confirm this.

**Risks**
- **Placed fixtures read as non-directional elsewhere.** Any code that treats the sofa as non-directional (for example the dev fixtures `rotation: 0` in busy-fixture.ts:21 and lobby-fixture.ts:14) still works. Any server-side validator that hard-codes the rotation list needs a check.
- **Rotation snapshots must change deliberately.** Golden snapshots will change broadly, so review the diff for unintended changes to other items.
- **Resized vertical sofas.** Art is not stretched and the bottom-align shift applies, so a 1x3 sofa shows 2 tiles of art with 3 spots. This matches the existing horizontal behaviour but should be stated.
- **Rendering and depth.** The vertical sofa's depth and shadow use tiles [1,2] with a `furniture` layer. Check `depth.test.ts` and the sit-sprite overlap: a sitter on the east column of `sofa.e` should draw in front of the sofa.
- **Unaffected rows.** Orgs with a custom row for the sofa (same key) are not possible because the key is library-only.

**Open questions**
- Is "N refused" acceptable? The alternative is to allow 180 and draw `sofa` horizontally with `s` spots, which would need a special case.
- Should the AI layout generator (LAY-08) offer vertical sofas? It comes for free with the rotations.ts restriction, so should the ticket accept that?
- Is there art for a sofa shadow, or does `shadow: true` suffice for the new frames?
