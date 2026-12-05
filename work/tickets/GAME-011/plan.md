Status: READY

# Plan — GAME-011: sit↔stand transition

Track GAME (D142): branch `ticket/GAME-011` from `origin/feature/change-game-ui`, one PR into `feature/change-game-ui`. Fast lane, no consult.

## Scope summary
- Ticket: "Draw one transition frame per direction; play it between walk and seat both ways." Out of scope: `wave` (SIM-090).
- Spec VIS-02 (P2, phase 3): "a `sit↔stand` transition frame per direction, played between the walk and the seated pose in both directions. `wave` (2 frames, front only) ... ships with emote reactions (SIM-090), not here (D135)." Reduced motion (VIS-02): "static `sit` or `stand`; no type, blink or walk frames (PRE-07 skip rules kept)."
- D135: "`sit↔stand` follows in VIS phase 3; `wave` ships with emote reactions (SIM-090)". D142: VIS is built on `feature/change-game-ui` with GAME tickets. D143: priorities P3 for phases 3–5.
- Style guide §5 (layers, head anchored to the body frame), §7 (sprite inventory), §8b (MetroCity derive, seated frames GAME-006, keys hand-maintained, Ming reviews every sheet, D138).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Walk-in ends stand → transition → sit; walk-out starts sit → transition → stand. | `walk.test.ts` › "in with transition: walkFrame is walk, then trans at the chair facing the chair direction for TRANSITION_MS, then done" and "out with transition: trans at the chair first, then the walk, no sit pose during the walk"; `move` has both. Plus a local run (`pnpm dev`, check in and out of a desk-and-chair seat). |
| 2 | Reduced motion skips it. | `walk.test.ts` › "reduced motion starts nothing, so no trans frame" (existing `startWalks` reduced case extended with `transition: true`). WalkLayer is not mounted under reduced motion, nothing new needed. |
| 3 | Ming approved the frames. | Open after the PR. The implementer writes the preview PNG (see Ming verification). Reviewer checks only that the file exists and the frames are in the atlas. |

## Ming verification after merge
- Approve the 4 transition frames (AC 3): look at `/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-011-transition.png` (scaled up, rows s, e, n, w; columns stand → transition → sit, default look plus one hair style).
- In a real room, check in and out of a desk-and-chair seat and judge the timing (150 ms) at room zoom.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/fixtures/atlas-before-game-011.json` (new) | Generated BEFORE any other change from `origin/feature/change-game-ui:public/sprites/office.{png,json}` with `frameDigest` of `scripts/sprites/pack.mjs` over every key (shape `{w,h,anchor,head?,tiles,blocks,source,sha}`; GAME-007/009 impl-log "Commands"). | Pixel-identity of pre-existing frames | No |
| `scripts/sprites/metrocity.mjs` | Add `TRANS_DROP`, `TRANS_LIFT`, `TRANS_CUT` (per direction), `TRANS_KEYS` (8: `avatar.{body,shirt}.trans.<d>`); `METROCITY_KEYS` includes them; in `deriveSpecs` add a third column (x = 64) to `metrocity-sit-{body,shirt}` per direction, built from the stand cell (see Approach); in `spriteMapEntries` add the 8 entries (`head: [BX, BY + TRANS_DROP]` for body, `anchor: [0, TRANS_LIFT[d]]`). Update the file's sheet-size and doc comments. Existing columns and rects stay as they are. | Art source of truth (GAME-005..007 pattern) | No |
| `assets/art/derive/metrocity-sit-body.json`, `metrocity-sit-shirt.json` (generated), `assets/art/derived/metrocity-sit-body.png`, `metrocity-sit-shirt.png` (generated, now 96 x 128), `assets/art/sprite-map.json` (generated) | `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format` | Ship the art | No |
| `src/lib/sprites/keys.json` | Hand-add the 8 keys, same shape as `avatar.body.sit.e` (group `avatar`, layer `avatar`, `dir: null`, `tiles: null`, `blocks: false`, `shadow: false`, `optional: true`), sorted. Not placeable-listed: same group/shape as the sit keys, so the avatar exclusion applies unchanged (checked by `registry.test.ts`). | Manifest keys must be registry keys | No |
| `public/sprites/office.png`, `office.json` | Rebuilt only with `pnpm sprites:pack --keep-atlas` (Imersa sheets absent; never `--force`). | Ship the art | No |
| `src/lib/sprites/character.ts` | `Anim` gains `"trans"`; `poseSuffix` gives `trans.<d>` (per direction, `w` own key then mirrored `e`, existing `perDir`); add exported `hasTransition(manifest)` = own body and shirt `trans` key for s, e, n and w (or `e` for `w`). No change to head, face, hair or headwear lookup: they follow the body frame's `head` anchor. | Resolve the new pose, gate on art | No |
| `src/lib/sprites/walk.ts` | Export `TRANSITION_MS = 150`. `ActiveWalk` gains `leadMs` and `tailMs` (0 by default). `startWalks` opts gain optional `transition?: boolean` (default false, so existing callers and tests keep their timing). In `plan`: when `transition`, `startPose?.anim === "sit"` sets `leadMs = TRANSITION_MS` and `endPose?.anim === "sit"` sets `tailMs = TRANSITION_MS`; `duration = walkMs + leadMs + tailMs` (the 4300 ms cap applies to the walking part only). Fades and desk-only (`stand`) seats get no transition. `walkFrame`: with `t = now - t0`: `t < leadMs` → `{anim:"trans", dir: startPose.dir}` at `path[0]`; `t >= duration - tailMs` → `{anim:"trans", dir: endPose.dir}` at the last tile; between, the current walk maths on `(t - leadMs) / walkMs`; `done` only at `t >= duration`. `bob` 0 during trans. | Timeline (ticket "Files: walk.ts") | No |
| `src/ui/roomlayout/useWalks.ts` | New input `transition: boolean`, passed to `startWalks` (read as of the presence change, like the other inputs). | Gate by the manifest | No |
| `src/ui/roomlayout/RoomMap.tsx` (lines ~134-141) | Pass `transition: hasTransition(atlas.manifest)` to `useWalks` (`@/lib/sprites/character`, allowed for pages/ui). | Missing key → skip (A3) | No |
| `scripts/sprites/committed-atlas.test.ts`, `metrocity.test.ts`, `registry.test.ts`, `pack.test.ts`, `contact-sheet.test.ts` | Fixture test and key-count updates listed under Tests. Edit only expectations that encode the old key count or the 64 x 128 sit sheet size. | Intended change | No |
| `src/lib/sprites/walk.test.ts`, `src/lib/sprites/character.test.ts` | New tests (below). | AC 1, 2 | No |
| `docs/art/style-guide.md` | §5 and §8b "Seated frames": add the transition frame (name, drop, lift, derived from `stand`, `trans.<d>` keys, 150 ms, skip when absent). `assets/art/CREDITS.md`: only if the MetroCity row lists the derived frames (note "transition derived from stand, GAME-011"). | Doc accuracy (D45) | No |
| `work/tickets/GAME-011/impl-log.md`, `ticket.md` (Handoff) | Commands, measurements, preview path. | Workflow | No |

No file here matches a High path in `loop.config.md` (art, sprite code and UI only; no `db/`, auth or API).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `committed-atlas.test.ts` › "every pre-GAME-011 frame is unchanged" (fixture `atlas-before-game-011.json`, key count = the base atlas count recorded in impl-log; compare `w,h,anchor,head,tiles,blocks,source` and `frameDigest` pixel sha; pattern of the GAME-009 test at line 164) | Pre-existing frames pixel-identical |
| `committed-atlas.test.ts` › "the 8 trans frames exist, each the size of its sit frame, body `head` anchor = `[BX, BY + TRANS_DROP]`" | Art shipped, anchors |
| `metrocity.test.ts` › "TRANS_KEYS are 8 and in METROCITY_KEYS (count +8)"; "trans cell = clear head (body), TRANS_CUT, one shift of TRANS_DROP and the map step, no paint beyond the stand pixels"; "sit and type cells and rects unchanged"; "generator output equals the committed derive files and sprite-map entries" (existing drift test) | Generator |
| `metrocity.test.ts` or `seated.test.ts` › "trans hips row is within 1 row of the midpoint of stand and sit hips rows, per direction; no opaque pixel outside the cell" | Half-crouch reads as between the two poses |
| `registry.test.ts` › the optional-key list includes the 8 `trans` keys; avatar keys still not placeable | Registry |
| `pack.test.ts` › placeholders (`--no-map`) cover the 8 keys; warning count unchanged (18) or the change explained | Pack |
| `character.test.ts` › "trans resolves body and shirt `trans.<d>`; `w` uses its own key, else mirrors `e`; head, hair follow the same body `head` anchor"; "hasTransition is false for a manifest without the keys, true for the committed one" | Resolver, gate |
| `walk.test.ts` › "in with transition: ends stand → trans → sit" and "out with transition: starts sit → trans → stand" and "move has lead and tail" (use fake `Date`/`now` values; assert poses, dir = chair dir, positions at the chair, `done` only at the end, `duration = walk + TRANSITION_MS` per side) | AC 1 |
| `walk.test.ts` › "without `transition` the timing and poses are unchanged" (existing tests untouched); "desk-only seat (stand pose) and fades get no transition"; "the 4300 ms cap applies to the walking part" | Regression, scope |
| `walk.test.ts` › "reduced motion starts nothing, with `transition: true`" | AC 2 |
| `walk.test.ts` › "walkerOps with the committed manifest draws `avatar.body.trans.<d>` and `avatar.shirt.trans.<d>`; a manifest without them with `transition:false` never requests them" | Rendering, skip |

## Approach
1. **Fixture first** (before any code or art change): `mkdir -p .cache/sprites/base-011`, `git show origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/base-011/office.png` (same for `office.json`), then a one-off `node --input-type=module -e` importing `frameDigest` from `scripts/sprites/pack.mjs` over every key, writing `scripts/sprites/fixtures/atlas-before-game-011.json`. Record the command and key count in impl-log and in the test comment. Also write a "before" contact sheet if useful.
2. **Measure** the stand and sit hips rows per direction (stand torso lowest row; sit hips = `SEAT_ROW - SIT_LIFT`: s 19, e 18, n 20, w 18). Goal: trans hips row = midpoint (±1).
3. **Derive the frame** in `metrocity.mjs`, per layer and direction, from the stand cell (`STAND_SRC`): body also clears the head (as the sit cells do); remove `TRANS_DROP` rows of the thigh band (`TRANS_CUT[d]`, a rect just below the hips) and `shift` the upper part (everything above the cut) down by `TRANS_DROP`, so the legs close up and the figure is a half-crouch, feet unchanged; then `map` as the sit cells do (`SKIN_MAP` or `SHIRT_MAP`, strict). Start values `TRANS_DROP = 2` (about half of `SIT_DROP` 3, rounded up so it reads at 1x) and `TRANS_LIFT = { s: 4, e: 5, n: 4, w: 5 }` (about half of `SIT_LIFT`); tune `TRANS_CUT` and the two constants against step 2 and the preview. `w` is its own source cell (as stand `w`), not a flip. Body sprite-map entry: `head: [BX + SIT_DX[d], BY + TRANS_DROP]`; shirt entry: anchor only. Head, face, hair and headwear need no new key (they ride the body `head` anchor).
4. **Run** `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`, hand-add the 8 keys to `keys.json`, then `pnpm sprites:pack --keep-atlas` (never `--force`; Imersa sheets are absent).
5. **Code**: `character.ts` (`trans` anim, `hasTransition`), `walk.ts` (timeline as in the file table), `useWalks.ts` and `RoomMap.tsx` (pass the gate). R1 holds: `walk.ts` and `character.ts` are lib, `RoomMap`/`useWalks` import lib only. No server code, no env, no DB.
6. **Preview for Ming**: a one-off script kept in the scratchpad (not committed) using `scripts/sprites/png.mjs`/`raster.mjs` and the committed atlas with `characterOps`/`toFrameOps` (the `seated.test.ts` composite pattern): for s, e, n, w a row of stand, trans, sit with the default look (skin, one hair style, default shirt), nearest-neighbour scaled 8x with a label per frame, the Standard `chair.office` drawn under the trans and sit frames for alignment. Write it to `/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-011-transition.png` and open it to check before handing over; record the path in impl-log.
7. **Checks**: `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`. Manual: `pnpm dev`, check in and out; with reduced motion on, nothing plays. Keep `.claude/loop.config.md` Checks unchanged (no new script).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- A1 (for Ming) Frame duration: `TRANSITION_MS = 150` per transition, one frame, added on top of the walk (walk-in total grows by 150 ms, walk-out by 150 ms; the 4300 ms cap stays on the walking part). Easy to change in one constant.
- A2 (for Ming) Head and hair use the same lift as the body: they are placed by the body frame's `head` anchor, so no head, hair or headwear transition keys exist and every hair style and hat works at once.
- A3 (for Ming) A missing transition key falls back to skipping it: `hasTransition(manifest)` is false, `transition` is not passed, and the timeline is the current one (walk straight to stand or sit).
- A4 The transition frame is derived from existing MetroCity stand frames (thigh band closed up, torso shifted down); no new drawn art. If a half-crouch built that way reads badly at 1x in the preview, the implementer may add a small `paint` grid for the knees, as the sit frames do, and says so in impl-log.
- A5 The transition faces the chair direction (`startPose`/`endPose` dir), not the last walking direction; the existing pop from walk-dir stand to seat dir is unchanged otherwise.
- A6 Sheets are widened (third column in the existing `metrocity-sit-*` sheets) instead of adding new derived files; existing cell rects are unchanged. If a test asserts the 64 x 128 size, update it.
- A7 Hotspots: `walk.ts`, `character.ts`, `metrocity.mjs`, `keys.json`, `sprite-map.json`, `public/sprites/office.*` and `committed-atlas.test.ts` were edited by earlier GAME tickets; if another open GAME ticket touches them, expect a rebase, and regenerate the atlas rather than merging binaries.
- A8 `type` frame 0 is `sit`, so the transition ends at the same pose the idle layer draws when the walk is done: no visual jump at hand-off.

## Blocking questions
None.

## Split proposal
None. Estimated change is under 400 lines of hand-written code (generated art and JSON excluded).
