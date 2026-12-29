## SIM-300 frontend consult (differences from SIM-297 only). Pixel rows are read from code, not rendered.

**Findings**
1. **Sitting:** one `SIT_RULES` entry `{dir:"s"}` gives the three front-row spots (`src/lib/sprites/sit-spots.ts:15-43`). Walk grid, server position write, move, fallback and pets all derive from it (`walk-path.ts:76-80`, `server/positions/positions.ts:73,180-188`, `pet-follow.ts:33`). I found no `sofa`/`chair.public` branch elsewhere in the sit consumers, editor rules or server. The depth line stays on the front row (`placement.ts:949-975`).
2. **Sitter pixels:** `sit.s` anchor is [0,-8] (`public/sprites/office.json:87-99`, `metrocity.mjs:156-172`). In canvas rows of the 96x128 art:
   - head box 92-109 (tall headwear may reach 88);
   - hips underside 115;
   - legs 116-119;
   - nothing below 119.
   - Head is about x 8-24, 40-56, 72-88.
3. **Depth:** BUG-046 is MERGED (`work/backlog.md:520`), so the ticket's note is stale. Seated occupants behind are covered (`seated-cover.ts:49-51`). Those on the front row or lower are not. Sit-spot sitters are overlay characters, masked only by lines strictly in front (`depth.ts:63-64`). BUG-049 (projector screen only) stays open.
4. **Input:** front-row click or arrow step sits; a back-row click shows the "can't reach" cue; a taken spot also cues (`move-input.ts:117-121`, `walk-path.ts:175-181`). Lobbies use the same grid.
5. **Pets** (`pet-follow.ts:55-67`, `pet.ts:45-76`): end sitters' pets normally go to the tiles beside the scene. With all three sitting, the middle pet overlaps its own tile at +8 px, drawn behind the sitter:
   - 16x16 pets cover about x 48-64, rows 112-127;
   - 32x48 pets (chibi) cover x 40-72, rows 80-127.

**Recommendations**
- **AC3:** add the `SIT_RULES` entry and update the key list in `sit-spots.test.ts:62`. Test walk grid, `walkTarget` and server writes on all three spots.
- **AC4 (limit):** adding the key to `SCENE_KEYS` (`scene.ts:9`) is enough. Test both mixed orders.
- **AC6:** the `scene.` AI prefix from SIM-297 already covers it; add the test only.
- **AC5, one sprite, no foreground layer:**
  - mat top about rows 112-117;
  - front edge 118-120;
  - bamboo legs 121-126;
  - pebbles 124-127.
  - The sitter's legs overlap the front edge, which reads as seated. Unlike `scene.tet`, the front row must not be transparent.
- **AC5, keep clear:**
  - Mirror, lanterns, scroll strokes and mai blossoms mostly above row 86.
  - Only the end columns (about x 0-8 and 87-95) are free at bench height, so make bánh chưng and tray about 9 px wide there, stacked if needed.
  - Gaps x 24-40 and 56-72 stay visible without pets, but a middle pet can hide the right one.
- **Script:** new `scripts/sprites/tet-bench.mjs`. In `tet-scene.mjs` add only `export` to `layer`, `tree`, `blossom` and `lantern`; its `main` is import-guarded (`:439`). `lantern` has fixed rows, so write a smaller one instead of parameterising it if needed. The equality test (`committed-atlas.test.ts:1502-1508`) protects `scene.tet`.
- **Dev page:** add bench rooms to `/dev/tet-scene` and leave the current two alone. `people()` (`TetSceneDemo.tsx:84-95`) needs a `sit`/`s` pose. Show sitters with tall headwear, an overlapping middle pet (before the sitter in draw order), and someone behind.
- **Also:** add a bench branch to the placeholder drawer and a new atlas-before fixture.

**Risks**
- The middle spot is reachable only from the south, because its sides are sit spots and the back row is blocked. With the bench against a wall or furniture, it can't be reached. Sofas behave the same way; say so in the PR.
- Name tags and emote bubbles sit above heads and may cover the mirror or lanterns. The dev canvas won't show them, so check in the real map if possible.
- Legs ending at row 119 may look like floating above a low bench. Render with real frames before fixing the height.

**Open questions**
- PRE-17 "Second scene" (`docs/spec-v1.md:2688-2690`) applies every scene rule to the bench, including a labelled keyboard control. The ticket defers click-anywhere, "full" and takeover to SIM-298, but does not mention that control. I assume it is SIM-298 too; please confirm, and check SIM-298's scope covers the bench.
