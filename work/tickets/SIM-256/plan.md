Status: READY

# Plan — SIM-256: Falling blossoms effect for the Tết season (SHL-07)

Gate `plan-approval` (P1): Ming confirms decisions G1 to G6 below before IMPLEMENT. Each has a default that this
plan already follows, so the plan stays READY.

## Scope summary
- `docs/spec-v1.md` SHL-07 *Effects* (lines 1606-1610): "**Falling blossoms** (effect kind `snowfall`, OQ-331): yellow
  apricot (mai) and pink peach (đào) blossoms and single petals fall instead of snowflakes, with a slow sway (and a slow
  turn, OQ-332). Every SHL-06 Snowfall rule holds unchanged: one canvas, the density and cap of OQ-131 (or fewer,
  larger pieces: OQ-332), 30 fps, nothing on a hidden tab, never takes input, above the map and below dialogs (OQ-129),
  no layer with reduced motion or forced colours (OQ-134), no member opt-out (D153)."
- SHL-07 *Art* (lines 1617-1620): "All Tết art (blossoms, cursor, decor, floors) is original pixel art drawn by code in
  simap (D138; a `pnpm sprites:tet` script like `sprites:xmas`), in the style-guide palette (§3, a new "seasonal: Tết"
  row), with a review sheet Ming checks before merge (OQ-339). No third-party art, no AI image generator, no readable
  Hán or Nôm characters." This plan proposes an amendment for the blossoms only (G1, G2).
- OQ-332 (line 5300, answered by D229): "two sprites, a yellow five-petal mai blossom and a pink đào blossom, plus loose
  single petals; 12 to 22 CSS px, opacity 0.7 to 0.9; a slow side-to-side sway and a slow turn; about two thirds of the
  Christmas density (about 1 piece per 22,000 px², cap 80) because blossoms are larger and more colourful, fall speed
  as OQ-131."
- OQ-331 (line 5295): "reuse the `snowfall` effect kind (same engine, same stored key, no migration) with a Tết look".
- OQ-339 (line 5328): "one review sheet per art ticket ... committed as a screenshot in the ticket, Ming approves the
  look before merge".
- SHL-06 *Snowfall* / *Snow stays light* / *Reduced motion* (lines 1556-1568): one canvas, pointer-events none, hidden
  from AT, above the map and below dialogs, not printed; no frames or timers on a hidden tab; no layer with
  `prefers-reduced-motion: reduce`; forced colours: OQ-134.
- D229: "'Falling blossoms' (mai and đào) on the existing `snowfall` effect kind, with the season entry carrying each
  effect's label, hint and look (stored key unchanged, no migration) ... original code-drawn art reviewed by Ming before
  merge".
- Already done by SIM-254 (MERGED), not touched here: `SEASONS` has `tet` with `snowfall` (`src/lib/season.ts:16`); the
  Theme switch label "Falling blossoms" and hint (`src/ui/copy/theme.ts:44-48`); `/dev/theme?season=tet` applies the
  season and its effects to `<html>` (`src/app/dev/theme/ThemeDemo.tsx:12-15`).

## Decisions for Ming to confirm (Gate plan-approval)
| # | Question | Default taken in this plan | Alternative |
|---|---|---|---|
| G1 | Spec says blossoms are "pixel art". Pixel art at 12-22 px turned at arbitrary angles smears and jags (consult finding 3). | **Code-drawn vector (SVG)**, like the Christmas snowflake Ming chose in D154 (`public/seasons/christmas/snowflake.svg`); still original, code-generated, no third-party or AI art (D138). The spec SHL-07 *Art* line is amended for the blossoms only (text in Approach step 7) and the orchestrator records a new decision row (next free D number) when Ming approves. Cursor, decor and floors stay pixel art. | Pixel-art PNGs drawn as character rows, either unrotated (no "slow turn", which OQ-332 asks for) or rotated with visible jaggies. |
| G2 | Spec names `pnpm sprites:tet`; SIM-255 (running in parallel) owns `scripts/sprites/tet.mjs` and that script name. | Blossoms come from **`scripts/seasons/tet-blossoms.mjs`**, run as `node scripts/seasons/tet-blossoms.mjs` (like `scripts/seasons/christmas-cursor.mjs`, no package script), output in `public/seasons/tet/`. Same spec amendment. | Fold the blossoms into SIM-255's `sprites:tet` (couples two tickets on one file). |
| G3 | Mix of kinds; petal colour. | 30 % mai, 30 % đào, 40 % loose petals; **one** petal sprite in đào pink (mai yellow is already carried by the whole mai blossoms). | Add a yellow mai petal (4 sprites). |
| G4 | Fall speed. | The existing OQ-131 bands (20-35 / 33-48 / 45-60 px/s by size), as OQ-332 says. | Slower bands for blossoms. |
| G5 | Form of the review sheet. | A dev-only page **`/dev/tet-blossoms`** (each sprite at 12/16/22 px and large, at alpha 0.7, turned 0/36/72°, on a light, a dark and a Tết-red panel), screenshotted with Playwright into `work/tickets/SIM-256/screenshots/`. An in-repo PNG sheet from the script would need an SVG rasteriser dependency. | A PNG sheet in `.cache/` from the script (adds a dependency such as `@resvg/resvg-js`; stack change, needs Ming). |
| G6 | Hi-dpi sharpness (the canvas is drawn in CSS px, no DPR scaling, for Christmas too). | **Follow-up**, not in this ticket. | Scale the canvas by `devicePixelRatio` here (changes Christmas too). |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With Tết on and Falling blossoms on, blossoms fall on one canvas above the map and below dialogs; with it off, nothing is drawn. | `snow-gate.test.ts` › "on only with data-season-snow=on ..." (Tết + `seasonSnow: "on"` → true; Tết without the attribute → false); `snow.test.ts` › "hasSnowLook: christmas and tet true ..."; `SeasonEffects.test.tsx` and `snow-z.test.ts` unchanged and green (one `<canvas>`, `fixed inset-0 z-[25]`, `pointer-events-none`, `aria-hidden`, `print:hidden`). Observable: screenshots `tet-blossoms-light.png`, `tet-blossoms-room.gif` (pieces over the room map). |
| 2 | Piece count follows the Tết density and never exceeds 80; frames are capped at 30 fps and nothing runs on a hidden tab. | `snow.test.ts` › "snowCount with the Tết profile ..." (390×844 → 15, 1440×900 → 59, 1920×1080 → 80, 3840×2160 → 80); "resizeFlakes with the Tết profile never exceeds 80"; `snow-loop.test.ts` › "Tết: 15 pieces at 390×844 ..." and the existing 30 fps / hidden-tab tests (loop clock and visibility code is not changed). |
| 3 | No layer is drawn with reduced motion or forced colours; the canvas never takes input. | `snow-gate.test.ts` › Tết + `mq.matches: true` → false (the query is `SNOW_OFF_QUERY`, pinned by `snow.test.ts` › "SNOW_OFF_QUERY ..."); `SeasonEffects.test.tsx` (pointer-events-none, unchanged). Observable: `tet-reduced-motion.png` (Playwright `reducedMotion: "reduce"`, no canvas in the DOM). |
| 4 | Christmas snowfall looks and behaves exactly as before (existing tests unchanged). | Every existing Christmas assertion in `src/lib/snow.test.ts` (lines 37-167, 188-190) and every test in `src/ui/shell/snow-loop.test.ts` (lines 42-130) is unchanged and green; only the two Tết-specific "until SIM-256" assertions flip (`snow.test.ts` 169-186, `snow-gate.test.ts` 13-15). New `snow-loop.test.ts` › "Christmas: rng calls at start unchanged (22 flakes × 5 calls)". `git diff` shows `createFlake`, `stepFlakes` Christmas branch and `drawFlakes` unchanged. Observable: `christmas-snow-unchanged.png`. |
| 5 | Ming approves the blossom review sheet / GIF before merge (OQ-339). | Ming's step (see next section). The reviewer checks the files exist under `work/tickets/SIM-256/screenshots/` and the PR body links them with `?raw=true`. |

## Ming verification after merge
- **Before merge:** Ming approves `work/tickets/SIM-256/screenshots/tet-blossoms-sheet.png` and `tet-blossoms-room.gif`
  (or the frame strip, see Approach step 9) in the PR (OQ-339, AC 5), and confirms G1 to G6 at the plan gate.
- After merge: on a real phone and a hi-dpi laptop with Tết and Falling blossoms on, the effect stays smooth over a busy
  room and the pieces are readable on light and dark pages (sharpness on hi-dpi is G6, a follow-up).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/snow.ts` | Add `BlossomProfile` type and `TET_BLOSSOM` profile; optional `blossom` on `SnowLook`; optional piece fields on `Flake`; `snowCount(w, h, areaPerPiece?, max?)` defaults; `createPiece`, `createPieces`, `seedPieces`; optional `blossom` param on `resizeFlakes`; sway/turn update in `stepFlakes` only for pieces (`f.vr !== undefined`); new `drawPieces`; optional `setTransform?` on `SnowCtx`; `SNOW_LOOKS.tet`; update the comment at line 97. `createFlake` (29-40), `drawFlakes` (119-155) unchanged. | Engine takes a per-season look (ticket scope). | No |
| `src/lib/snow.test.ts` | Flip lines 169-180 (every season that defines snowfall has a look) and 182-186 (`hasSnowLook("tet")` true); add the new tests below. Lines 37-167 and 188-190 untouched. | R5. | No |
| `src/ui/shell/snow-loop.ts` | Keep the current blossom profile; seed with it in `start`; reseed when a non-null look's profile identity changes (Christmas ↔ Tết); pass it to `resizeFlakes`; new optional dep `sprites?: (look) => readonly SnowSprite[] \| null`; draw with `drawPieces` when the look has a profile and all images are loaded, else `drawFlakes(..., null)` squares. Christmas path unchanged. | Season switch without remount (gate stays on). | No |
| `src/ui/shell/snow-loop.test.ts` | Add a `setupPieces` helper and new tests (below); existing `setup` and tests 42-130 untouched. | R5. | No |
| `src/ui/shell/snow-gate.ts` | Comment at line 8 only ("Tết has none until SIM-256" removed). No logic change. | Stale comment. | No |
| `src/ui/shell/snow-gate.test.ts` | Lines 13-15: Tết + `seasonSnow: "on"` → true; add Tết + `matches: true` → false and Tết without the attribute → false. | AC 1, 3. | No |
| `src/ui/shell/SeasonEffects.tsx` | Factor `flakeSprite` (14-26) into `loadSprite(url)` + `flakeSprite(look)`; add `blossomSprites(look)` returning the image array only when every URL has decoded, else null; pass `sprites: blossomSprites` to `createSnowLoop`. Pre-rasterised cache only if step 8 measures a problem. Canvas markup (29-38) unchanged. | Loads the three images. | No |
| `scripts/seasons/tet-blossoms.mjs` (new) | Generator: exports `ROOT`, `PALETTE`, `SPRITES` (`mai`, `dao`, `petal`), `svg(kind)`, `geometry(kind)` (every path point incl. bezier control points, viewBox units); run directly writes `public/seasons/tet/{mai,dao,petal}.svg`. Header comment as in `christmas-cursor.mjs` lines 1-5. | Art (ticket scope; G1, G2). | No |
| `scripts/seasons/tet-blossoms.test.ts` (new) | Art tests (below). | R5. | No |
| `public/seasons/tet/mai.svg`, `dao.svg`, `petal.svg` (new) | Generated art, committed. | Served sprites. | No |
| `src/app/dev/tet-blossoms/page.tsx` (new) | Dev-only route: `notFound()` unless `NODE_ENV === "development"`, dynamic import of the demo (pattern of `src/app/dev/ranking/page.tsx`). | Review sheet (G5). | No |
| `src/app/dev/tet-blossoms/TetBlossomsDemo.tsx` (new) | Client component: sets `data-season="tet"` and `data-theme` from `?theme`; three panels (light `#ffffff`, dark `#1c1f26`, Tết red `var(--color-workspace-primary)`), each showing the three sprites at 12/16/22 px and 64 px, at alpha 1 and 0.7, turned 0/36/72°. Plain `<img>` with `alt=""`; all visible text as JSX expressions `{"..."}` (`src/ui/copy/no-literals.test.ts`). Imports only `@/lib/snow` (sprite URLs). | Review sheet (G5). | No |
| `src/app/dev/tet-blossoms/page.test.tsx` (new) | Copy of `src/app/dev/ranking/page.test.tsx`: production and test → notFound and no demo load; development renders. | R5. | No |
| `docs/spec-v1.md` | SHL-07 *Art* (lines 1617-1620) amendment for the blossoms (Approach step 7), only if Ming confirms G1/G2. | Spec wins (CLAUDE.md); keep spec true. | No |
| `docs/art/style-guide.md` | §3: one new row "Effect (seasonal): Tết blossoms" with the blossom hexes (after line 92); a short §8b-style note on how to regenerate (`node scripts/seasons/tet-blossoms.mjs`). | "Add a colour only by updating this table" (§3 line 52). | No |
| `work/tickets/SIM-256/screenshots/*` (new) | `tet-blossoms-sheet.png`, `tet-blossoms-light.png`, `tet-blossoms-dark.png`, `tet-blossoms-390.png`, `christmas-snow-unchanged.png`, `tet-reduced-motion.png`, `tet-blossoms-room.gif` (or `tet-blossoms-frames.png`). | CLAUDE.md UI PR rule; OQ-339; Ming asked for screenshots. | No |
| `work/tickets/SIM-256/impl-log.md` | Implementer log incl. performance numbers (step 8) and the GIF tool used. | Loop. | No |

No `package.json` change (G2), no `CLAUDE.md` change, no `src/styles/**` change (SIM-257 owns `tet.css`).

## Data model / migration
None. The stored effect key stays `snowfall` (OQ-331, D229).

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/snow.test.ts` › "snowCount with the Tết profile: 390x844 -> 15, 1440x900 -> 59, 1920x1080 -> 80 (cap), 3840x2160 -> 80, 0/negative/NaN -> 0" | Density 22,000 px², cap 80 (AC 2). |
| `snow.test.ts` › "TET_BLOSSOM is areaPerPiece 22000, max 80, sizes via SNOW_SPRITE_PX 12/16/22, sway 8..20 px at 0.12..0.3 Hz, turn 0.2..0.8 rad/s; weights 0.3/0.3/0.4" | Profile constants pinned (OQ-332, G3). |
| `snow.test.ts` › "createPieces: count; kind in {0,1,2}; size in {2,3,4}; x in [0,w), y in [0,h); vy in the OQ-131 band of its size; |vx| <= 8; swayAmp in [8,20]; swayHz in [0.12,0.3]; |vr| in [0.2,0.8]; rot and phase in [0,2π)" with `seq(0)`, `seq(0.999999)`, a mixed seq | Bounds at both rng extremes. |
| `snow.test.ts` › "createPiece kind weights: rng < 0.3 -> mai, < 0.6 -> đào, else petal" | G3 mix. |
| `snow.test.ts` › "stepFlakes on pieces: y += vy*dt; rot advances by vr*dt and stays in [0,2π) (both signs, many steps); phase stays in [0,2π); base x wraps; respawn at y = -SNOW_SPRITE_PX[size]; exactly one rng call per respawn" | Sway/turn bounds, no extra rng. |
| `snow.test.ts` › "stepFlakes on Christmas flakes adds no fields (no rot/phase keys after 100 steps)" | Christmas state unchanged. |
| `snow.test.ts` › "resizeFlakes with the Tết profile: grows to 80 at 3840x2160 with pieces (kind defined), shrinks to 15 at 390x844, never above 80" | AC 2. |
| `snow.test.ts` › "drawPieces: clearRect once; per piece setTransform(cos, sin, -sin, cos, cx, cy) with cx = x + px/2 + swayAmp*sin(phase), cy = y + px/2, then drawImage(images[kind], -px/2, -px/2, px, px); alpha 0.7/0.8/0.9 by size; transform reset to (1,0,0,1,0,0) and globalAlpha 1 at the end" | Rotation drawn and reset (consult risk). |
| `snow.test.ts` › "drawPieces without ctx.setTransform: unrotated drawImage at rounded (x + sway, y)" | Optional `setTransform`. |
| `snow.test.ts` › "snowLook tet dark/light: blossom profile with the three /seasons/tet/*.svg URLs, sprite null, alpha within [0.7,0.9] increasing by size; fallback colours alpha <= 0.8" | Look (OQ-332). The existing every-colour test (159-166) then also covers Tết. |
| `snow.test.ts` › flipped "every season that defines snowfall has a SNOW_LOOKS entry and hasSnowLook true" and "hasSnowLook: christmas and tet true, unknown false" | Gate opens for Tết. |
| `src/ui/shell/snow-loop.test.ts` › "Tết: 15 pieces at 390x844: one drawImage per piece, setTransform per piece + one reset, no squares" | Loop draws pieces. |
| `snow-loop.test.ts` › "Tết images not loaded yet -> 15 squares" | Fallback. |
| `snow-loop.test.ts` › "season switch Christmas -> Tết reseeds to the Tết count (22 -> 15 at 390x844) and draws pieces; Tết -> Christmas back to 22 flakes" | Reseed (consult risk). |
| `snow-loop.test.ts` › "Tết dark -> light keeps the same pieces (no rng calls on the switch)" | No reseed on theme change. |
| `snow-loop.test.ts` › "Christmas start calls rng exactly 110 times at 390x844 (22 flakes × 5)" | Christmas rng order unchanged (AC 4). |
| `snow-loop.test.ts` › "Tết resize to 1920x1080 gives 80 pieces" | Cap through the loop. |
| `src/ui/shell/snow-gate.test.ts` › updated "on only with ..." (Tết on → true; Tết + matches → false; Tết without attribute → false) | AC 1, 3. |
| `scripts/seasons/tet-blossoms.test.ts` › "committed mai/dao/petal.svg equal the generator output byte for byte" | Deterministic art. |
| `tet-blossoms.test.ts` › "each SVG: viewBox 0 0 64 64, width/height 64; no <text>, <image>, <script>, <foreignObject>, external href or url(" | Original, no text (no Hán/Nôm), safe. |
| `tet-blossoms.test.ts` › "every #rrggbb in each file is in that sprite's PALETTE; mai uses the gold fill, dao and petal the pink fill" | Palette; kinds distinct. |
| `tet-blossoms.test.ts` › "every geometry point (incl. control points) is within 30 units of (32,32)" | A turned piece never leaves its box, so respawn at y = -px stays hidden. |
| `tet-blossoms.test.ts` › "mai and dao have five petals (five petal paths / uses rotated by 72°)" | Five-petal shape (OQ-332). |
| `tet-blossoms.test.ts` › "SNOW_LOOKS.tet sprite URLs exist under public/" | Wiring. |
| `src/app/dev/tet-blossoms/page.test.tsx` › production / test → notFound, demo not loaded; development renders | Dev page never ships. |

## Approach
1. **Art script** `scripts/seasons/tet-blossoms.mjs` (G1, G2). Structure like `scripts/seasons/christmas-cursor.mjs`
   (`ROOT` at line 14, main guard at line 113). Geometry computed in code, rounded to 2 decimals for byte-stable output:
   - Petal shape: one cubic-bezier petal from the centre outwards, reused with `<use href="#p" transform="rotate(k*72 32 32)"/>` (k = 0..4), like the snowflake's `#arm`.
   - **mai**: round petals, fill `#f7c61c`, stroke `#c98a00` width 4 (about 1.4 CSS px at 22 px, the outline for light
     backgrounds), centre disc `#c4561a`, five small stamen dots `#c98a00`.
   - **đào**: petals with a small notch at the tip (two lobes), fill `#f6a5bd`, stroke `#d4577d` width 4, centre
     `#b03060` with five dots.
   - **petal**: one curved teardrop, fill `#f6a5bd`, stroke `#d4577d` width 4, slightly off-centre but within radius 30.
   - All points within 30 units of (32,32) (tested). No `<text>`, no third-party art, no AI generator (D138).
   Run `node scripts/seasons/tet-blossoms.mjs`; commit the three SVGs.
2. **Model** (`src/lib/snow.ts`, pure, R1 lib layer):
   - `export type BlossomProfile = { sprites: readonly [string, string, string]; weights: readonly [number, number]; areaPerPiece: number; max: number; swayPx: readonly [number, number]; swayHz: readonly [number, number]; turn: readonly [number, number] }` with cumulative weights `[0.3, 0.6]`.
   - `export const TET_BLOSSOM: BlossomProfile` = sprites `["/seasons/tet/mai.svg", "/seasons/tet/dao.svg", "/seasons/tet/petal.svg"]`, areaPerPiece 22_000, max 80, swayPx [8, 20], swayHz [0.12, 0.3], turn [0.2, 0.8].
   - `SnowLook` gains `blossom?: BlossomProfile`; `Flake` gains optional `kind?: 0 | 1 | 2; phase?; swayAmp?; swayHz?; rot?; vr?`.
   - `snowCount(w, h, areaPerPiece = SNOW_AREA_PER_FLAKE, max = SNOW_MAX)` (existing calls and tests unchanged).
   - `createPiece(w, h, p, rng, y?)`: rng order kind, size (same 0.5/0.85 split as `createFlake`), x, y, vy (`SPEED`
     band, G4), vx (±`DRIFT_MAX`), phase (×2π), swayAmp, swayHz, |vr|, sign of vr, rot (×2π). `createPieces(count, w, h, p, rng)`; `seedPieces(p | null, w, h, rng)` = Christmas `createFlakes(snowCount(w, h), …)` or `createPieces(snowCount(w, h, p.areaPerPiece, p.max), …)`.
   - `resizeFlakes(flakes, w, h, rng, p?)`: target and new pieces from `p` when given; Christmas call unchanged.
   - `stepFlakes`: after the existing moves, `if (f.vr !== undefined)` advance `rot` and `phase` modulo 2π (no rng).
     Respawn keeps `y = -SNOW_SPRITE_PX[size]` and one rng call for x (art stays inside the inscribed circle, so a
     turned piece is still fully above the top).
   - `drawPieces(ctx, flakes, w, h, look, images)`: grouped by size as `drawFlakes` (three `globalAlpha` passes),
     `setTransform` per piece, reset at the end; without `ctx.setTransform` draw unrotated. `SnowCtx` gains
     `setTransform?(a, b, c, d, e, f): void` (optional, so existing fakes still type-check).
   - `SNOW_LOOKS.tet = { dark, light }`, both `{ flake: TET_FLAKE, edge: null, sprite: null, alpha: [0.7, 0.8, 0.9], blossom: TET_BLOSSOM }`, `TET_FLAKE = ["rgba(247,198,28,0.8)", "rgba(246,165,189,0.8)", "rgba(212,87,125,0.8)"]` (square fallback until the images decode).
3. **Loop** (`src/ui/shell/snow-loop.ts`): `let profile: BlossomProfile | null`. `start()` reads `look()` once,
   sets `profile = l?.blossom ?? null`, seeds with `seedPieces` (Christmas: identical call and rng use as today).
   Each drawn frame: `const l = look()`; if `l` and `(l.blossom ?? null) !== profile` → set profile and reseed at the
   current size before drawing. Resize passes `profile ?? undefined` to `resizeFlakes`. Draw: blossom look → images
   from `deps.sprites?.(l)`; images → `drawPieces`, else `drawFlakes(ctx, flakes, w, h, l, null)`; non-blossom look →
   today's `drawFlakes(..., sprite?.(l) ?? null)`. Clock, visibility and stop code untouched (30 fps, hidden tab).
4. **Component** (`SeasonEffects.tsx`, R1 ui → lib): `loadSprite(url)` keeps the existing per-URL `Map` cache;
   `blossomSprites(look)` → `look.blossom ? (all three loaded ? array : null) : null`. Gate, canvas markup and z-index
   unchanged, so AC 1 and 3 hold as for Christmas (`snow-gate.ts` already observes `data-season`).
5. **Tests** as listed; run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`,
   `pnpm build`.
6. **Dev review page** `/dev/tet-blossoms` (G5), dev-only, `notFound()` otherwise; copy as JSX expressions.
7. **Spec and style guide** (after Ming confirms G1/G2 and the orchestrator records the decision as `Dnnn`):
   replace SHL-07 *Art* (spec lines 1617-1620) with: "**Art.** All Tết art is original and drawn by code in simap
   (D138), in the style-guide palette (§3, "seasonal: Tết" rows), with a review sheet Ming checks before merge
   (OQ-339). The cursor, decor and floors are pixel art (a `pnpm sprites:tet` script like `sprites:xmas`); the falling
   blossoms are code-drawn vector images (SVG, like the Christmas snowflake of D154) from
   `scripts/seasons/tet-blossoms.mjs`, so they stay clean when they turn (Dnnn). No third-party art, no AI image
   generator, no readable Hán or Nôm characters (couplets and "Phúc" shapes are abstract gold strokes, so nothing can
   be miswritten)." Add the style-guide §3 row "Effect (seasonal): Tết blossoms | `#f7c61c` `#c98a00` `#c4561a`
   `#f6a5bd` `#d4577d` `#b03060` | `public/seasons/tet/*.svg`". If Ming picks the pixel-art alternative, stop and
   re-plan (the art step changes completely).
8. **Performance** (consult C): with `pnpm dev`, measure the per-frame draw time (`performance.now()` around the
   draw in a temporary local patch, not committed) on `/dev/theme?season=tet` at 390×844 and 1920×1080, and on
   `/dev/roommap-busy` with `document.documentElement.dataset.season = "tet"; dataset.seasonSnow = "on"` set by
   Playwright `page.evaluate` (the gate observes the attributes, no code change). Record p50/p95 in impl-log. If p95
   draw time exceeds 2 ms at 80 pieces, pre-rasterise each image once per size class into a 2× offscreen canvas in
   `blossomSprites` (same file) and record it; otherwise no pre-rendering.
9. **Screenshots and GIF** (CLAUDE.md UI rule, Ming's request), Playwright from the session scratchpad (not added to
   the repo, as SIM-246/SIM-248), `pnpm dev`, `reducedMotion: "no-preference"`, `deviceScaleFactor: 2` for stills:
   - `tet-blossoms-sheet.png`: `/dev/tet-blossoms` (light) full page; optionally `tet-blossoms-sheet-dark.png`.
   - `tet-blossoms-light.png`, `tet-blossoms-dark.png`: `/dev/theme?season=tet&theme=light|dark` at 1440×900.
   - `tet-blossoms-390.png`: same page at 390×844.
   - `christmas-snow-unchanged.png`: `/dev/theme?season=christmas&theme=light`.
   - `tet-reduced-motion.png`: `/dev/theme?season=tet` with `reducedMotion: "reduce"` (no canvas; also assert
     `page.locator('[data-slot="season-snow"]')` has count 0 in the script).
   - `tet-blossoms-room.gif`: `/dev/roommap-busy` with the Tết attributes set, a clip of about 720×450 over the map,
     6-8 s at about 10 fps, at most about 5 MB. Tool: first check `ffmpeg -version` (Playwright `recordVideo` webm →
     `ffmpeg -vf "fps=10,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse"`), then
     `magick`/`convert -version` (screenshot frames → `-delay 10 -loop 0`), then a pure-JS encoder installed in the
     scratchpad only (e.g. `gifenc` + `pngjs`). If none works, commit `tet-blossoms-frames.png` (6 frames 1 s apart
     side by side, stitched in the scratchpad) and say so in the PR body and impl-log.
   Link every file in the PR body with `?raw=true` blob URLs; the PR asks Ming to approve the sheet and GIF (AC 5).

Rules: R1 (lib pure, ui → lib, dev page → lib only; `pnpm check:layers`), R3 (no config), R4 (files above only),
R5 (tests listed). R2/R6/R7 not touched (no schema, no server, no API). D36: the only new visible text is on the
dev page, kept as JSX expressions; product copy already exists (`src/ui/copy/theme.ts:44-48`).

## Specialist input used
`consult-frontend-developer.md`:
- Findings 1, 4 adopted (engine shape; the exact tests that flip).
- Rec. A adopted with two changes: a separate `drawPieces` instead of a branch inside `drawFlakes`, and a separate
  `sprites` loop dep, so the Christmas draw path and the `sprite` dep are untouched (AC 4); reseed keyed on the profile
  identity so a light/dark switch keeps the pieces.
- Rec. B adopted except the location: `scripts/seasons/tet-blossoms.mjs`, not `scripts/sprites/tet.mjs` /
  `sprites:tet` (SIM-255 owns those; G2). Palette and outline adopted. Geometry-within-radius test added.
- Rec. C adopted (measure first, pre-rasterise only if needed, threshold 2 ms p95).
- Rec. D adopted, plus a Christmas rng-count test.
- Rec. E adopted (`/dev/tet-blossoms`, Playwright, GIF with fallback); GIF taken over `/dev/roommap-busy` by setting
  the `<html>` attributes so Ming sees blossoms over the map.
- Open questions 1-5 → G1, G3, G4, G5, G6 with the consult's defaults.

## Assumptions
- SIM-254 is MERGED (board line 491); `SEASONS.tet` with `snowfall` and the Theme copy exist on `main`.
- Hotspots: SIM-255 (BACKLOG, decor, in another session) will edit `docs/art/style-guide.md` §3/§7 and
  `docs/spec-v1.md` (LAY-07), and creates `scripts/sprites/tet.mjs` and `public/sprites`/`assets/art` files; SIM-257
  (PLANNING, cursor) will add files under `public/seasons/tet/` (cursor PNGs, different names) and probably
  `scripts/seasons/tet-cursor.mjs` and `src/styles/seasons/tet.css`. Expect a rebase on `style-guide.md` and possibly
  `spec-v1.md`; no file is created by two tickets.
- Playwright and any GIF encoder are used from the session scratchpad, never added to `package.json`.
- The blossom images are decorative (`alt=""` on the dev page; canvas `aria-hidden`).
- Edge pop-in at the left/right borders (base x wraps) is existing Christmas behaviour and accepted.
- No DPR scaling (G6): pieces look soft on hi-dpi, as Christmas snow does today.

## Blocking questions
None. G1 to G6 are confirmations at the plan gate, each with a default this plan follows.

## Split proposal
None. Product code is about 300 changed lines (engine about 120, loop about 30, component about 20, art script about
120, dev page about 60) plus tests and generated SVGs; one implement/review cycle. If the reviewer or Ming rejects the
art at the gate, the engine and art can still ship separately (engine first with the square fallback), but that is not
planned.
