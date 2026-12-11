Status: READY

# Plan — SIM-090.3: Wave animation for seated characters

## Scope summary
- `docs/spec-v1.md` PRE-11 AC 2 (l.1918-1922): "`wave` also plays the 2-frame front-facing `wave` character animation
  (D135; drawn with this ticket, original art, D45). Reduced motion: the emote appears and disappears without animation
  and `wave` shows a static frame."
- `docs/spec-v1.md` VIS-02 (l.2205-2206): "Seated draw order: chair facing `s` → the character is drawn before the desk
  (the desk hides the legs); chair facing `n` → after the desk." VIS-02 (l.2209): "`wave` (2 frames, front only) is drawn
  and ships with emote reactions (SIM-090), not here (D135)."
- `work/decisions.md` D138: Claude draws missing frames as pixel grids in code, Ming reviews every sheet. D45: original art.
- Ticket scope: "Original seated wave frames (2 frames, as SIM-090.2) for the seated views the art allows (front-facing
  `sit.s`; back-facing `sit.n` if the raised arm reads at that view — plan choice, else badge only for that view)";
  "alternates the seated wave frames for ~1.2 s (same timing and same-phase-for-every-viewer rule as SIM-090.2), then
  returns to its seated pose, including the typing/idle animation it had"; "Reduced motion: the seated wave shows frame 0
  still for the emote's lifetime"; "Spec PRE-11 amendment and a decision row".
- Ming 2026-12-11 (ticket notes): "tạo ticket cho vẫy tay khi đang ngồi".
- SIM-090.2 timing kept as is: `WAVE_FRAME_MS = 300`, `WAVE_MS = 1200` (`src/lib/sprites/wave.ts:6-7`); phase from
  `wavesFrom` (`wave.ts:46-61`, start latched per `seq`).

### Decision taken by this plan: which seated views wave
- **Front seats (character seated facing `s`): wave** with new seated wave art (`sitwave.s.0/1`).
- **Back seats (`sit.n`): badge only.** Reasons: the back view has no face and the raised arm is a few pixels at
  ~24-28 px figure height, so it reads as a glitch rather than a wave (ux-architect rec 2); the art cost is a second set
  of grids for a low payoff; the 👋 badge (5 s, above the name tag) is already the primary cue and is unchanged.
- **Side seats (`e`/`w`): badge only** (both consults; the arm would be hidden behind the body or the desk).
- This applies to every seated character drawn with the `sit`/`type` pose: seat characters (idle overlay and static
  layer) and off-seat sitting rests from PRE-09 positions (`depth.ts` `waving()`), since they share `wavingPose`.
- Revisit `n` only if Ming asks after the D138 review of the `sit.s` sheet (recorded in the decision row).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A seated character (front view) whose member sent `wave` plays the 2-frame seated wave for about 1.2 s, then its normal seated pose; everyone viewing the room sees the same phase. | `wave.test.ts` › "turns a seated front pose (sit or type, dir s) into the seated wave and keeps blink" and "after 1.2 s a seated pose is returned unchanged, typing frame included"; `idle.test.ts` › "a desk_chair and a chair seat facing s draw sitwave frames, then type/sit after 1.2 s"; phase sharing is the unchanged `wavesFrom` (existing `wave.test.ts` › wavesFrom tests stay green). Local run (impl-log): two browsers in one room, B seated at a front-facing Standard seat sends Wave → A sees B's character raise and wave the arm for ~1.2 s, then type again; 👋 badge shown. |
| 2 | Back-view seats either play their own seated wave or keep the badge only; the choice is stated in the plan and the spec. | Plan: "Decision taken by this plan" above (badge only for `n`, also `e`/`w`). Spec: PRE-11 AC 2 amended text (see Approach step 6) and D193 row in `work/decisions.md`. Tests: `wave.test.ts` › "seated poses facing n, e or w keep the base pose"; `placement.test.ts` › static layer case for an `n` seat keeps `sit` keys. Local run: B at a back-facing seat sends Wave → only the badge. |
| 3 | Standing behaviour from SIM-090.2 is unchanged; walking characters and looks without seated wave art show the badge only. | Existing SIM-090.2 tests in `wave.test.ts`, `idle.test.ts` (desk-only seat), `depth.test.ts` (standing rest, own walking), `placement.test.ts` (desk-only seat) stay green with unchanged expectations for standing; `wave.test.ts` › "returns the base pose for walk and trans" kept; `character.test.ts` › "hasWave(…, 'sitwave') is false for a wardrobe top, a hand item, an empty manifest"; `wave.test.ts` › "a seated look without sitwave art keeps the base pose even when it has standing wave art". |
| 4 | Reduced motion: frame 0 is shown still for the emote's lifetime, no alternation. | `wave.test.ts` › "reduced seated wave is sitwave frame 0 at 0, 1200 and 4999 ms"; `placement.test.ts` › "waving: a Standard seat facing s draws the still sitwave frame 0, headY unchanged" (static layer = reduced motion / idle off). Local run with OS reduced motion on. |
| 5 | The frames are original art (D45), packed into `public/sprites/office.*` with keys in `src/lib/sprites/keys.json`; sprite and pose tests updated; Ming reviews the sheet (D138). | `pnpm test` green: `metrocity.test.ts` (SIT_WAVE_KEYS, extended `metrocity-wave.json` spec), `committed-atlas.test.ts` (keep-atlas reproduces office.* byte for byte; sitwave frames sized/anchored as `sit.s`, only pixels inside `SIT_WAVE_RECT` differ from `sit.s`; every pre-SIM-090.3 frame unchanged; counts), `registry.test.ts`, `contact-sheet.test.ts`, `editor.golden.test.ts` snapshot. Grids are hand-written paint steps in `scripts/sprites/metrocity.mjs`. Contact crop committed for D138 (see Ming verification). |

## Ming verification after merge
- D138 sheet review: `work/tickets/SIM-090.3/contact-sim-090-3.png` (sit, sitwave.0, sitwave.1 at 4x, the 6 hair
  styles, front row; cropped from `pnpm sprites:contact --scale 4`) linked in the PR; Ming approves the art and confirms
  "badge only" for back and side seats.
- Feel on the deployed app: a real front-facing desk seat (Standard and at least one other desk type) to confirm the desk
  never hides the raised hand; a reduced-motion device.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/metrocity.mjs` | Header comment (l.1) adds SIM-090.3. After `WAVE_RECT` (l.297-304): `shiftGrid(g, dx, dy)` helper, `SIT_WAVE_GRIDS` (body + shirt, frames 0/1, `s` only) = `WAVE_GRIDS` shifted by `[SIT_DX.s, SIT_DROP]` (hand-tuned only if the desk check fails, see Approach 2), `SIT_WAVE_RECT` (union box). After `WAVE_KEYS` (l.328-331): `SIT_WAVE_KEYS` (`avatar.{body,shirt}.sitwave.s.{0,1}`), added to `METROCITY_KEYS` (l.339). In `deriveSpecs()`: extract the seated `s` step list of the sit loop (l.436-444) into a helper used by both the sit cells and the new cells (sit derive output must stay byte-identical); `metrocity-wave.json` (l.467-487) grows to `[2 * CELL, 4 * CELL]`: rows 2/3 = seated body/shirt frames 0/1 (sit `s` steps + `paintStep(SIT_WAVE_GRIDS[layer][f])`, body grid via `skinGrid` only for the sit leg grid as today). In `spriteMapEntries()` (l.549-555): 4 entries `avatar.body.sitwave.s.<f>` → `[f*CELL, 2*CELL, CELL, CELL]`, `{ head: [BX + SIT_DX.s, BY + SIT_DROP], anchor: [0, SIT_LIFT.s] }`; `avatar.shirt.sitwave.s.<f>` → row 3, `{ anchor: [0, SIT_LIFT.s] }` (same as `sit.s`, l.536-540: no head jump). | Seated wave art as original paint steps (ticket scope) | no |
| `assets/art/derive/metrocity-wave.json` | Regenerated by `node scripts/sprites/metrocity.mjs` (4 more cells, taller sheet) | Derive input | no |
| `assets/art/derived/metrocity-wave.png` | Regenerated by `pnpm sprites:derive` (rows 0-1 pixel-identical) | Derived sheet | no |
| `assets/art/sprite-map.json` | Regenerated: 4 sprites | Pack input | no |
| `src/lib/sprites/keys.json` | Hand-add 4 keys (copy of the `avatar.body.wave.s.0` entry l.298-306, `optional: true`), sorted after `avatar.<l>.sit.w` and before `avatar.<l>.stand.*` | Pack registry | no |
| `public/sprites/office.png`, `public/sprites/office.json` | `pnpm sprites:pack --keep-atlas` (no `--force`): 418 + 4 = 422 frames | Atlas | no |
| `scripts/sprites/fixtures/atlas-before-sim-090-3.json` (new) | Pixel-identity fixture of the 418 frames before this ticket | Guards that no existing frame changes | no |
| `scripts/sprites/committed-atlas.test.ts` | Import `SIT_WAVE_KEYS`, `SIT_WAVE_RECT`; add `+ SIT_WAVE_KEYS.length` to the totals and allowlists at l.255-261, l.286-294, l.321-323, l.348-350; new "every pre-SIM-090.3 frame is unchanged" (418); new sitwave frame test (after l.354-384); `METROCITY_KEYS` count l.437 +4; head-attach test (l.487) also over `sitwave.s.0/1` | AC 5 | no |
| `scripts/sprites/metrocity.test.ts` | `METROCITY_KEYS` count l.94 +4; wave spec test (l.243-266): cells 8, size `[64, 128]`, first 4 cells unchanged; new SIT_WAVE test (keys, cells cut the `s` stand cell with the sit steps, entries carry the `sit.s` head/anchor); SIT_WAVE_RECT / palette-letter test like l.268 | Generator tests | no |
| `scripts/sprites/registry.test.ts` | l.145: also push `avatar.<l>.sitwave.s.<f>` to the optional list | Registry test follows keys.json | no |
| `scripts/sprites/contact-sheet.mjs` | `CONTACT_POSES` (l.23-34) adds `{ label: "sitwave.0", anim: "sitwave", frame: 0 }`, `sitwave.1` | D138 review sheet | no |
| `scripts/sprites/contact-sheet.test.ts` | l.197 `194 + 12 * 32`; l.214-215 length 12, `194 + 12 * 128` | Follows the poses change | no |
| `src/lib/sprites/character.ts` | `Anim` (l.19-20) += `"sitwave"` (+ comment); `hasWave(look, manifest, anim: "wave" \| "sitwave" = "wave")` (l.81-93) checks `${prefix}.${anim}.s.0/1`; `poseSuffix` (l.102-105) adds frame for `sitwave`; `candidateKeys` (l.118-151): a `sitwave` branch like `type` (item/base `sitwave` keys, then the chain of `{...pose, anim: "sit", frame: 0}`), so pants and any missing layer fall back to `sit`, never `stand`; `hairCandidates` `seatedFront` (l.158-159) includes `sitwave`. Type-only imports kept (contact-sheet loads it in plain Node, l.190-191). | Anim, fallback, art gate per pose | no |
| `src/lib/sprites/character.test.ts` | Tests in the wave block (l.515-560) | R5 | no |
| `src/lib/sprites/wave.ts` | `wavingPose` (l.20-32): stand → `wave` (unchanged); `sit`/`type` with `dir === "s"` → `sitwave` gated by `hasWave(look, manifest, "sitwave")`; every other pose/dir → `base`. Doc comment updated. | Pure pose override (ticket technical notes) | no |
| `src/lib/sprites/wave.test.ts` | New/updated `wavingPose` tests; l.57-66 test drops `sit`/`type` from the "base kept" list (moved to dir-based cases) | R5 | no |
| `src/lib/sprites/idle.test.ts` | l.190-195 "desk_chair and chair seats with a wave keep their type or sit pose" becomes the seated-wave test (s-facing) plus an `n`-facing seat that keeps its pose | R5 | no |
| `src/lib/sprites/depth.test.ts` | l.220-223 "a remote sitting rest draws no wave key" becomes: facing `s` draws `sitwave` keys, facing `n` draws none | R5; behaviour follows `wavingPose` | no |
| `src/lib/sprites/depth.ts` | Comments only (l.93, l.108): seated rests facing front also wave | Accurate docs | no |
| `src/lib/sprites/placement.ts` | Comment only (l.234): a seat facing front shows the still seated wave frame 0 | Accurate docs; the code path (l.748-758) already calls `wavingPose` for seated seats | no |
| `src/lib/sprites/placement.test.ts` | l.1094-1106: Standard seat facing `s` now expects `avatar.body.sitwave.s.0`/`avatar.shirt.sitwave.s.0` and unchanged `headY`; add a back-facing (`n`) Standard seat that keeps its `sit` keys; desk-only expectations unchanged | R5 | no |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerated (`pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`); the diff must only add `sitwave` lines next to the existing `wave.s` lines (l.107-112, 542-547, 1233-1238, 1668-1673, 3943-3944, 4088-4089, 4347-4348, 4492-4493) | Snapshot lists every registry key | no |
| `docs/spec-v1.md` | PRE-11 AC 2 (l.1920-1922) amended; VIS-02 (l.2209) note; §12 change log row at the top of the table (l.3841) | Spec amendment (ticket scope, AC 2) | no |
| `docs/visual-overhaul/README.md` | l.192: "`wave`: 2 frames, front only (standing, and seated at front seats: SIM-090.3, D193). Ships with emote reactions, SIM-090." | Keeps the art plan in sync with the spec (ux open question 3) | no |
| `work/decisions.md` | New row **D193** after D192 (l.199) | Decision row (ticket scope) | no |
| `work/tickets/SIM-090.3/contact-sim-090-3.png` (new) | D138 review crop | Ming reviews the sheet | no |

No file matches a High path in `.claude/loop.config.md`. No change in `src/ui/roomlayout/`: `RoomMap.tsx` (l.374-393) already passes `waves` to `WalkLayer` and `waving` to `buildDrawList` for every seat, and `WalkLayer.tsx` (l.132, l.225) already repaints on `waveFrameKey` while `waves.size > 0` (frontend consult finding, verified).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/wave.test.ts` › wavingPose turns a seated front pose (`sit` and `type` frame 0/1, dir `s`) into `{anim:"sitwave", dir:"s", frame}` at 0 and 300 ms and keeps `blink` | AC 1 |
| `wave.test.ts` › after 1.2 s a seated pose is returned unchanged (same object: `type` frame and blink from the base) | AC 1 (typing resumes, no phase reset) |
| `wave.test.ts` › seated poses facing `n`, `e` or `w` keep the base pose | AC 2 |
| `wave.test.ts` › reduced seated wave is `sitwave` frame 0 at 0, 1200 and 4999 ms | AC 4 |
| `wave.test.ts` › a seated look without `sitwave` art (manifest with only `wave.s.*`) keeps the base pose; a standing pose with that manifest still waves | AC 3 (separate gates) |
| `wave.test.ts` › returns the base pose for walk and trans, without a wave (existing test, `sit`/`type` removed from its list) | AC 3 |
| `src/lib/sprites/character.test.ts` › sitwave pose resolves `avatar.body.sitwave.s.<f>` and `avatar.shirt.sitwave.s.<f>`, head at the `sit.s` head spot | Keys, no head jump |
| `character.test.ts` › sitwave pose falls back to `sit.s` keys (never `stand`) when the manifest has no sitwave keys; pants resolve to `sit` keys | Fallback |
| `character.test.ts` › hasWave(look, m, "sitwave"): true for the committed manifest with the base look; false for a wardrobe top without `avatar.top.<item>.sitwave.s.*`, a hand item, an empty manifest; default argument behaves as before | AC 3, AC 5 |
| `src/lib/sprites/idle.test.ts` › a desk_chair and a chair seat facing `s` with a live wave draw `sitwave` frames, then `type`/`sit` after 1.2 s; a seat facing `n` keeps its pose | AC 1, AC 2 |
| `src/lib/sprites/depth.test.ts` › a remote sitting rest facing `s` draws `sitwave` keys; facing `n` draws none | Off-seat seated characters |
| `src/lib/sprites/placement.test.ts` › waving: a desk-only seat draws `wave.s.0` (unchanged), a Standard seat facing `s` draws `sitwave.s.0`, a Standard seat facing `n` keeps `sit`; headY unchanged | AC 2, AC 4 static |
| `scripts/sprites/metrocity.test.ts` › SIT_WAVE_KEYS are 4 and in METROCITY_KEYS; the seated wave cells (rows 2-3 of `metrocity-wave`) use the sit `s` steps plus one paint step; body entries carry `head: [BX, BY + SIT_DROP]` and `anchor: [0, SIT_LIFT.s]` like `sit.s`; rows 0-1 cells unchanged | AC 5 |
| `metrocity.test.ts` › SIT_WAVE_RECT is the union box of the seated grids; every letter is a PAINT_PALETTE letter, `.` or `-`; frame 0 ≠ frame 1 | AC 5 |
| `scripts/sprites/committed-atlas.test.ts` › the 4 sitwave frames have the size, anchor and head of `sit.s`; every pixel outside `SIT_WAVE_RECT` equals `sit.s`; each frame differs from `sit.s` and from the other inside it | AC 5, no jitter |
| `committed-atlas.test.ts` › every pre-SIM-090.3 frame is unchanged (fixture, 418 frames; only SIT_WAVE_KEYS are new) | Atlas churn guard (D138 diff) |
| `committed-atlas.test.ts` › head attaches without a gap (existing test extended to `sitwave.s.0/1`) | No head jump |
| `scripts/sprites/registry.test.ts`, `contact-sheet.test.ts`, `editor.golden.test.ts` › updated as listed | Follow-on |

## Approach
1. **Fixture first**: before any art change, write `scripts/sprites/fixtures/atlas-before-sim-090-3.json` from the
   committed `public/sprites/office.{png,json}` with `frameDigest` (`scripts/sprites/pack.mjs`), same one-off module as
   SIM-090.2 (`work/tickets/SIM-090.2/impl-log.md` l.6). Expect 418 frames. Record the command.
2. **Art** (`scripts/sprites/metrocity.mjs`):
   - `shiftGrid(g, dx, dy) = { at: [g.at[0] + dx, g.at[1] + dy], rows: g.rows }`.
     `SIT_WAVE_GRIDS = { body: WAVE_GRIDS.body.map(g => shiftGrid(g, SIT_DX.s, SIT_DROP)), shirt: … }`: the sit cell is
     the stand cell with everything above row 29 shifted down by `SIT_DROP` (l.439, `SIT_DX.s = 0`), so the same arm
     pixels land in the same place relative to the torso and head. The grids reach at most stand row 24 (+3 = 27), so
     they never touch the sit leg grid (`SIT_GRIDS.s` at x 12-19, rows 28-31).
   - Seated cells: steps = the sit `s` steps of the existing loop (head clear, `LEG_CUT.s`, shift, colour map, sit leg
     paint) + `paintStep(SIT_WAVE_GRIDS[layer][f])`. Extract those steps into one helper used by the sit loop too;
     `metrocity.test.ts` (generator output = committed derive files) proves `metrocity-sit-*.json` did not change.
   - Desk check (ux risk): in the local run, look at a front Standard seat and at least one other desk type at 1x, 2x and
     the minimum zoom; if the desk top covers the raised hand, hand-tune `SIT_WAVE_GRIDS` (raise the forearm 1-2 rows,
     keep the hand clear of the head box `x < 8`) instead of the plain shift, and note it in impl-log. Frame 1 keeps the
     2 px outward hand shift of SIM-090.2 (silhouette change, ux rec 4).
   - Run `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`, hand-add the 4 keys to
     `keys.json`, `pnpm sprites:pack --keep-atlas` (expect 422 frames). Add the contact poses, run
     `pnpm sprites:contact --scale 4 --looks "" --out .cache/contact-sim-090-3.png`, crop the front row (sit, sitwave.0,
     sitwave.1, 6 hair styles) to `work/tickets/SIM-090.3/contact-sim-090-3.png` and look at it.
3. **`character.ts`**: `Anim` += `"sitwave"`; `hasWave(look, manifest, anim = "wave")` uses `${prefix}.${anim}.s.${f}`
   for body, base shirt / top item and hand item (pants unchecked, legs = sit); `poseSuffix` treats `sitwave` like
   `wave`; `candidateKeys` gets a `sitwave` branch before the generic one:
   item `sitwave` keys, base `sitwave` keys, then `candidateKeys({ ...pose, anim: "sit", frame: 0 }, …)` (mirrors the
   `type` branch l.124-134), so a missing layer draws its `sit` frame, never a standing sprite at the seated anchor
   (frontend risk 2); `hairCandidates` treats `sitwave` as seated front.
4. **`wave.ts`** `wavingPose`:
   ```ts
   if (!wave) return base;
   const seated = (base.anim === "sit" || base.anim === "type") && base.dir === "s";
   if (base.anim !== "stand" && !seated) return base;
   const anim = seated ? "sitwave" : "wave";
   if (!hasWave(look, manifest, anim)) return base;
   const frame = waveFrame(wave, now);
   if (frame === null) return base;
   return { anim, dir: "s", frame, ...(base.blink ? { blink: true } : {}) };
   ```
   Standing branch is byte-for-byte the old behaviour. After 1.2 s the base pose from `idlePose(…, now, seed)` is
   returned, so the typing phase and blink continue from the shared clock (ux finding 4). A member who stands up or is
   moved gets a different base pose on the next frame, which ends the seated wave (ux open question 2: yes).
5. **Draw paths** need no code change (frontend consult): `idlePainters` (idle overlay, front seats carry the desk as
   `mask`), `buildDrawList` static layer (`placement.ts` l.748-764, `pendingBehind` keeps the desk over the character),
   `layerPainters` `waving()` for off-seat sitting rests. Comments updated only.
6. **Spec and decision**:
   - PRE-11 AC 2, replace the `wave` sentence with: "`wave` also plays the 2-frame `wave` character animation (D135;
     original art, D45): a standing character turns to face the viewer and waves (SIM-090.2); a character seated facing
     the viewer waves from its chair with its own seated frames (SIM-090.3, D193). Characters seated facing away or
     sideways, walking characters and looks without wave art show the emote only. Reduced motion: the emote appears and
     disappears without animation and `wave` shows a static frame."
   - VIS-02 l.2209: "`wave` (2 frames, front only; standing and seated at front seats, D193) is drawn and ships with
     emote reactions (SIM-090), not here (D135)."
   - §12 change log, new top row: "| 2026-12-11 | D193 (Ming: seated wave ticket, SIM-090.3): PRE-11 `wave` also plays at
     front seats with seated frames; back and side seats show the emote only. PRE-11 AC 2 and VIS-02 amended. |"
   - `work/decisions.md` D193 (next free number; highest on this branch is D192): "| D193 | 2026-12-11 | Seated wave
     (SIM-090.3; Ming: "tạo ticket cho vẫy tay khi đang ngồi"). Extends PRE-11 / D157 and D135: a character seated facing
     the viewer (`sit`/`type` facing `s`, at a seat or an off-seat chair) plays its own 2-frame seated wave
     (`sitwave.s.0/1`, original art, D45; same 1.2 s timing, shared phase and reduced-motion frame 0 as SIM-090.2).
     Back-facing (`n`) and side (`e`/`w`) seated characters show the badge only: the back view has no face and the
     raised arm does not read at ~24 px; revisit only if Ming asks after the D138 sheet review. Wardrobe tops and hand
     items without seated wave art stay badge only. | Ming asked for a seated wave; front seats are the readable case |"
     If another branch takes D193 first, use the next free number at merge and update the spec references.
7. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 — all logic in `src/lib/sprites/**` (lib imports lib only); no UI or server change. R2/R6/R7 — no schema,
query, route or auth change. R3 — no config. R4 — front seats only, no walking wave, no wardrobe/hand wave art, no other
emote animations. R5 — tests above. D45/D138 — hand-written grids, Ming reviews the crop. D36 — no new UI copy.

## Specialist input used
- frontend-developer findings (verified: `wavingPose` gate `wave.ts:28`, `hasWave` `character.ts:86-93`, static path
  `placement.ts:748-758`, `depth.ts:109-116`, `RoomMap.tsx:374-393`, `WalkLayer.tsx:132,225`): adopted; no UI change.
- Rec 1 (`hasWave` with a direction parameter): adapted — parameter is the anim (`"wave" | "sitwave"`), since only `s`
  has art in either case; default keeps standing calls unchanged.
- Rec 2 (`wavingPose` accepts `sit`/`type`, keeps blink, returns base for `e`/`w`, no art, after 1.2 s): adopted, and
  `n` also returns base (back view decision).
- Rec 3 (new `Anim` `sitwave`, fallback to `sit`, not `stand`): adopted (dedicated `candidateKeys` branch).
- Rec 4 (leave `n` out if the art does not read): adopted — decided badge only without drawing `n` art.
- Rec 5 (spec and decision row): adopted (PRE-11, VIS-02, change log, D193).
- Rec 6 (tests): adopted; `depth.test.ts` l.220 is updated rather than kept, because off-seat sitting rests now wave
  through the same `wavingPose` (consistent "seated characters wave" rule).
- Risk (`contact-sheet.mjs` loads `character.ts` in plain Node): adopted — type-only imports kept.
- New sheet vs extending: extend `metrocity-wave` with rows 2-3 (one derived sheet for all wave frames; keeps pack
  warning counts and the other derived sheets unchanged).
- ux-architect rec 1, 7 (same arm and style as standing, head anchor of `sit`): adopted (shifted grids, `sit.s`
  head/anchor). Rec 2, 3 (back and side badge only): adopted. Rec 4 (large frame contrast): kept SIM-090.2's 2 px shift.
- Rec 5 (check 1x, 2x, minimum zoom; badge stays primary): adopted (Approach 2 desk check; badge untouched).
- Rec 6 (one selector, redraws while waves live): adopted (`wavingPose`; `WalkLayer` already ticks on waves).
- Rec 8 (reduced: frame 0 for ~5 s): adopted (unchanged `waveFrame`). Rec 9 (`hasWave` per pose): adopted.
- Risk "atlas rebuild shifts every key": mitigated by `--keep-atlas` and the pre-SIM-090.3 fixture test.
- Open question "end early when the member stands up or is moved": yes, the base pose decides.
- Open question "README §5.2": adopted, `docs/visual-overhaul/README.md` l.192 updated.

## Assumptions
- Front seats are the common case (Standard seats face the viewer); the wave covers them. If Ming wants `n` after the
  D138 review, it is new art plus one condition in `wavingPose` (follow-up ticket).
- The plainly shifted SIM-090.2 arm sits above the desk top at front seats (hand at cell rows ~16-20, drawn with lift 8,
  i.e. the upper half of the chair tile). If not, the grids are hand-tuned as in Approach 2; tests are written against
  `SIT_WAVE_GRIDS`/`SIT_WAVE_RECT`, not against the shift.
- Most members wearing a wardrobe top keep badge only (no `avatar.top.<item>.sitwave.*` art); same as SIM-090.2 and in
  the ticket's out of scope.
- During the wave the seated character shows the `sit` torso plus the raised arm (no typing arms); typing resumes after.
- Hotspots: `docs/spec-v1.md` and `work/decisions.md` are also edited by SIM-119.1 (IN_PROGRESS), SIM-119.2/119.4/119.5
  (PLANNING) and SIM-203 (DONE); expect a rebase and possibly a D-number bump. `editor.golden.test.ts.snap` may also be
  touched by SIM-119.5 (layout editor): regenerate after rebase. Atlas files, `keys.json` and `committed-atlas.test.ts`
  are shared by every art ticket: if one merges first, re-run metrocity → derive → pack and regenerate the fixture.
- Size: ~120 hand-written product lines (grids/generator ~50, character ~30, wave ~10, comments, docs ~30) plus ~250
  test lines and generated files. One implement/review cycle.

## Blocking questions
None.

## Split proposal
None.
