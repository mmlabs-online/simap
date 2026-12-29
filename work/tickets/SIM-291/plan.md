Status: READY

# Plan — SIM-291: Draw the tug-of-war machine and five opponents (GAM-19, GAM-21)

> **For the orchestrator:** the art is reviewed by Ming (GAM-18 *Fixture*, D138), so do not auto-merge this PR.
> **Defaults for Ming to see in the PR** (copy into the PR body):
> 1. The five review images, for a yes or no per opponent, and the five small screen faces at 1x.
> 2. While an opponent yanks, bursts or gets heavier it uses its two pull frames, faster. There is no extra "heave" pose.
> 3. The member is on the left, the opponent on the right and facing left.

## Scope summary
- `docs/spec-v1.md:4307-4310`, GAM-18 *Fixture*: "`machine.tug` [...] palette group "games", 2 × 1, blocking, not directional [...] Art is drawn by Claude and reviewed by Ming (D138)."
- `:4328-4333`, GAM-19: "Each shows what it is about to do, by its pose and by a word and icon." Sleepy cat "falls asleep now and then"; buffalo "lowers its head, then yanks hard"; monkey "pulls in an irregular rhythm"; elephant "gets heavier until the end"; dragon "naps, yanks and changes rhythm".
- `:4375`, GAM-21 *Sheet*: "The match shows the rope, the opponent and its warning".
- `:4378`, *On the map*: everyone sees "the opponent on its screen".
- `:4383-4384`, *Accessibility*: "No warning relies on colour, motion or sound alone."
- Ticket scope: machine free and busy; pull, warning, win and lose poses for all five, plus the nap of the cat and the dragon.
- D256, D257 (OQ-383: cat, buffalo, monkey, elephant, dragon), D138. Style guide §2 to §4, §7, §8.

## Decisions
| Topic | Decision |
|---|---|
| Machine | Atlas: `machine.tug` (free) and five variants `machine.tug.on.<opponent>` (busy, face on the screen). 64 × 48 each |
| Opponents | Separate sheet `public/sprites/tug.png`, 29 frames of 64 × 64. Only the SIM-294 sheet needs them, so they do not load with every map |
| `win` / `lose` | The **opponent's** result, not the member's |
| Behaviour | None here. SIM-294 shows the poses, SIM-295 swaps the machine frame on the map |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The machine replaces the placeholder on the map and in the layout palette | `committed-atlas.test.ts` › "machine.tug and its busy frames are export frames"; `palette.test.ts` still green (the palette lists `machine.tug` once and draws that atlas frame); `/dev/tug-art` at zoom 1, 2, 4 |
| 2 | Every opponent has all its poses, and its warning differs clearly from its pull, also without colour | `scripts/sprites/tug.test.ts` › "exact frame list", "warnings differ in silhouette"; `src/lib/sprites/tug.test.ts` › "every cue has a frame"; the silhouette rows of the five review images, judged with *Good enough* below |
| 3 | The art follows the style guide and the generator output is pinned | `tug.test.ts` › palette, outline, baseline, "committed tug.png equals the generator"; `committed-atlas.test.ts` (atlas pixels equal the generator, all other frames unchanged); `pnpm sprites:tug --export` leaves no git diff |
| 4 | The PR shows a review sheet of all poses | `work/tickets/SIM-291/screenshots/` linked in the PR body with `?raw=true` blob URLs |

## Ming verification after merge
- **Before merge:** look at the review images in the PR.
- After deploy: place the machine in a room with the layout editor and check the palette tile and the map.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/tug.mjs` | Create: `drawMachine(opponent \| null)`, `drawPose(opponent, pose)`, `buildSheet()`, preview images, `--export`. Command shape as `arena.mjs:208-221` | AC1 to AC4 | No |
| `scripts/sprites/tug.test.ts` | Create, modelled on `arena.test.ts` | AC2, AC3 | No |
| `src/lib/sprites/tug.ts` | Extend: sheet layout, version, pose mapping (contract below) | AC2; SIM-294 and SIM-295 must not invent their own | No |
| `src/lib/sprites/tug.test.ts` | Create | AC2, R5 | No |
| `src/lib/sprites/keys.json` | Add the five busy keys after `machine.tug` (`:4592`): same group, layer, tiles, blocks and shadow, `dir: null`, `optional: true`, `variantOf: "machine.tug"`. No `states`, no `anim` | AC1 busy frames; keeps them out of the palette | No |
| `scripts/sprites/registry.test.ts` | Add the five keys to the variant list (`:191-199`), in sorted order | Exact list | No |
| `assets/art/export/machine.tug.png`, `machine.tug.on.{cat,buffalo,monkey,elephant,dragon}.png` | Generated | Packer source | No |
| `public/sprites/tug.png` | Generated, 512 × 320 | AC2 | No |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` | AC1 | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION`; `SCENE_PROPS` x/y if frames moved (five new frames probably move some) | `officeScene.test.ts` pins them | No |
| `scripts/sprites/fixtures/atlas-before-sim-291.json` | Create from the committed atlas **before** any export PNG exists (method: `work/tickets/SIM-262/impl-log.md:3`) | AC3 | No |
| `scripts/sprites/committed-atlas.test.ts` | `SIM_291_KEYS` (five busy keys) into `LATER_KEYS` (`:113-120`) and the filters near `:975`, `:1268`, `:1298`, `:1343`, `:1372`; two new tests | AC1, AC3 | No |
| `package.json` | `"sprites:tug": "node scripts/sprites/tug.mjs"` after `sprites:xidach` | Command | No |
| `src/app/dev/tug-art/page.tsx`, `TugArtDemo.tsx`, `page.test.tsx` | Dev-only page, gated as `dev/xidach/page.tsx` | AC1 screenshots (UI PR rule) | No |
| `docs/art/style-guide.md` | §7 row "Tug-of-war machine (SIM-291)" and a row for the opponent sheet; §8 names `pnpm sprites:tug --export`; short section "Tug-of-war opponents" (sheet grid, baseline, rope line). No new §3 colour | AC3 | No |
| `work/tickets/SIM-291/screenshots/*.png` | Review images and dev page shots | AC4 | No |

Do not touch: `placement.ts`, `RoomMap.tsx`, `CheckinPage.tsx`, `pack.mjs`, `placeholders.mjs`, `src/lib/tug/**`, `src/ui/copy/**`, `next.config.*`, `CLAUDE.md`. No High path is touched.

## Data model / migration
None. The `machine.tug` library row is already seeded (SIM-290).

## API contract
None (no endpoint). Library contract for SIM-294 and SIM-295, in `src/lib/sprites/tug.ts`:

```ts
export const TUG_MACHINE_KEY = "machine.tug"; // unchanged
/** The busy frame: the machine with this opponent on its screen. */
export function tugMachineBusyKey(opponent: TugOpponentId): string; // "machine.tug.on.cat"

export const TUG_POSE_SIZE = 64;
/** Rows of a pose frame where the rope meets its left edge, top and bottom inclusive, outline included. */
export const TUG_ROPE_ROWS: readonly [number, number];
/** One row per opponent in ladder order; the index is the column. */
export const TUG_POSES: Readonly<Record<TugOpponentId, readonly string[]>>;
/** First 12 hex of the sha256 of public/sprites/tug.png (a test checks it). */
export const TUG_SHEET_VERSION: string;
export const TUG_SHEET_URL: string; // "/sprites/tug.png?v=<version>"
/** Frame rectangle on the sheet, or null for a pose the opponent does not have. */
export function tugPoseRect(opponent: TugOpponentId, pose: string): { x: number; y: number; w: number; h: number } | null;
/** The pose during the match. The results are "win" and "lose" and mean the opponent's own result. */
export function tugPose(opponent: TugOpponentId, cue: TugCue | null, tick: number, reducedMotion?: boolean): string;
```

`tugPose`:
- warning → `warn.<kind>`; nap act → `nap`. Both are still.
- no cue → `pull.0` / `pull.1`, changing every 10 ticks (0.5 s).
- yank, burst or heavier act → the same two, changing every 4 ticks (0.2 s, below three flashes a second).
- reduced motion → `pull.0` instead of alternating; warnings and naps unchanged.
- a kind the opponent has no frame for (a later rules version) → `pull.0`, never a missing frame.

Poses, in column order (29 frames; sheet 8 columns × 5 rows, unused cells transparent):

| Row | Opponent | Poses |
|---|---|---|
| 0 | cat | `pull.0`, `pull.1`, `win`, `lose`, `warn.nap`, `nap` |
| 1 | buffalo | `pull.0`, `pull.1`, `win`, `lose`, `warn.yank` |
| 2 | monkey | `pull.0`, `pull.1`, `win`, `lose`, `warn.burst` |
| 3 | elephant | `pull.0`, `pull.1`, `win`, `lose`, `warn.heavier` |
| 4 | dragon | `pull.0`, `pull.1`, `win`, `lose`, `warn.nap`, `nap`, `warn.yank`, `warn.burst` |

## Art design

### Rules for all opponent frames
- 64 × 64, side view, facing **left**, towards the member. Transparent background, no baked shadow, no text.
- Baseline: the lowest opaque row is **y = 61** in every frame, lying poses included. Nothing floats.
- Rope: a 4 px rope plus outline that leaves the left edge at the same rows (`TUG_ROPE_ROWS`, about 32 to 37) in all 29 frames, so SIM-294 can continue it. Inside the frame it may sag or bend. Except for the rope, keep columns 0 and 63 empty.
- Only §3 colours, two or three flat tones per material, light from the top left. `outline()` once at the end. Inner lines use a darker tone of the fill.
- Height of `pull.0` without rope, outline included: cat 36 to 42 px, monkey 38 to 44, buffalo 42 to 50, elephant 48 to 56, dragon 48 to 58. The ladder also reads as growing size.
- **Original animals only.** No clothing, colours, marks or proportions of a known cartoon, game or brand character.

### Shared parts
Write one set of parts per opponent (torso, head, ear, limb, tail, wing) as functions with an offset and a few options such as `mouth: "shut" | "yawn" | "grin"` and `eyes: "open" | "shut" | "x"`. A pose is a short list of part placements. This keeps head size, colours and markings identical in all poses. Small local helpers are enough: filled ellipse, thick line for limbs, tail and trunk, rectangle, and hand-drawn rows for eyes and mouth (as `canvas()` in `tet.mjs:78-130`; copy what is needed, do not refactor `tet.mjs`).

### Opponents
Colours are a starting point.

| Opponent | Must be recognisable by | Pull | Warning | Win / lose | Nap |
|---|---|---|---|---|---|
| **Cat**: upright, `#c98a4b`, stripes `#a86d36`, belly `#f3e6d0` | two pointed ears, long curled tail, whiskers | both paws on the rope, leaning back (right) | `nap`: upright and slumped, huge open yawn, one paw at the mouth, ears flat, tail on the ground, rope sagging | arms up, tail straight up / sitting on its bottom, legs out, ears down | curled lying loaf, tail around it, eyes shut |
| **Buffalo**: four legs, `#4a515d`, light `#7d8896` | wide crescent horns, broad muzzle, heavy shoulders | rope tied to a chest collar, so the head is free; head high, legs braced | `yank`: head down near the ground, horns pointing left, shoulder hump highest, one front hoof raised | head thrown up, front hooves off the ground / on its knees, muzzle on the ground | none |
| **Monkey**: upright, `#a5805c`, face `#f3e6d0` | round ears at the side, long arms, long S-shaped tail | long arms straight, leaning back | `burst`: deep crouch at about two thirds of its height, tail straight up, hands far apart on the rope | jumping shape with both arms up, one foot on the baseline / flat on its belly, arms towards the rope | none |
| **Elephant**: four legs, `#9aa2ad`, light `#b9c0ca`, dark `#7d8896` | trunk, big ear, tusk, pillar legs | trunk straight out, holding the rope; ear against the head; four feet down | `heavier`: front foot lifted high to stamp, ear spread wide above the head line, trunk wound around the rope | trunk raised high, trumpeting / sitting back, trunk and ears hanging | none |
| **Dragon**: upright, `#4ea56b`, dark `#337a4d`, belly `#f2c14e`, wings `#d64a52` | long snout, two horns, bat wings, spiked tail | claws on the rope, wings half open | `yank`: neck coiled far back, wings folded flat. `nap`: head up in a yawn, wings hanging to the ground. `burst`: wings fully spread, rearing, tail up | wings spread, small flame / lying on its back, wings flat | lying, head on its claws, one wing over it |

`pull.0` and `pull.1` differ only a little (lean, front foot, rope hand), so that a warning clearly breaks the rhythm.

### Machine, 64 × 48 (footprint 64 × 32 plus 16 px headroom, anchor `[0,-16]`)
- An arcade cabinet with the 3/4 tilt: screen of about 24 × 18 in a `#262b33` frame, a rope drum with a rope end in front, one big round button, a lamp on top. Body `#5a7bd6` / `#4462b5`, details `#f2c14e`. It must not look like the SiLoteri kiosk, which has the same size.
- Free: lamp off, screen `#3b7dd4` with a neutral picture (a rope with a centre marker). No words.
- Busy: lamp raised and lit, and a small face of about 16 × 14 on the screen. Draw five dedicated faces; do not shrink the poses. Each needs one strong mark: cat pointed ears, buffalo horns, monkey round side ears, elephant trunk and wide ears, dragon horns and snout.
- Draw the cabinet once. Free and busy differ only in the lamp and the screen, so the machine does not jump when it changes.

## How to look at the art
Tests cannot tell whether a drawing is good. The implementer must look, in this order, one opponent at a time:

1. `pnpm sprites:tug` writes to `.cache/sprites/`:
   - `tug-<opponent>.png`: every pose at 4x, at most four per row, with a baseline guide and a pose label (3 × 5 font, `font.mjs`), then the same poses as solid black silhouettes at 2x, then at 1x. At most about 1,100 px wide, because a wider image is scaled down when it is opened and pixels get lost.
   - `tug-machine.png`: free and five busy machines at 4x and 1x on wood floor with tile lines.
   - `tug-overview.png`: all 29 frames at 2x, one row per opponent.
2. **Open each PNG with the Read tool.** Never judge from the code or from passing tests.
3. Start with `pull.0` only. Fix the animal until it is recognisable, then add the other poses from the same parts.
4. Read the silhouette row first, then the colour row. Write one line per opponent in `impl-log.md`: what looked wrong, and what changed. At least one look, fix and second look per opponent.
5. At the end open `tug-overview.png` (sizes and baseline side by side) and `tug-machine.png`.

**Good enough** means all of these:
- The colour frame is the right animal at first sight. Its black silhouette shows the mark in *Must be recognisable by*.
- In the silhouette row the warning is not mistaken for a pull. The reason can be named in a few words ("head on the ground, horns forward"). The dragon's three warnings differ from each other in the same way.
- Yawn and nap are different: a yawn is upright, a nap lies down.
- Head size, colours and markings are the same in all poses of one opponent; feet or belly are on the baseline.
- No loose pixels, holes, detached limbs or limbs without a joint. Hands, collar or trunk really touch the rope.
- Eyes and mouth are readable at 4x. At 1x the five screen faces can be told apart.

Do not polish beyond this. If one pose still fails after about four rounds, simplify it (fewer, larger shapes) and name it in the PR for Ming.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/tug.test.ts` › exact frame list | The generator's poses, order, frame size and rope rows equal `TUG_POSES`, `TUG_POSE_SIZE`, `TUG_ROPE_ROWS`; 29 frames; unused cells are empty |
| › palette and alpha | Every pixel of all poses and machines is a §3 colour; alpha 0 or 255 |
| › outline | The silhouette edge is `#2a3140`; the only exception is column 0 at the rope |
| › baseline, rope and size | Lowest opaque row is 61 in all 29 frames; column 0 is opaque exactly at the rope rows; columns 0 (elsewhere) and 63 empty; `pull.0` heights in the bands above |
| › warnings differ in silhouette | Alpha masks only. For each warning against `pull.0` and `pull.1`, and for each pair of dragon warnings: the smallest number of differing pixels over horizontal shifts of -3 to 3 is at least 10% of the warning's opaque pixels, and larger than the difference between `pull.0` and `pull.1`. If it fails, change the pose, not the limit |
| › machine frames | Six frames of 64 × 48; bottom row painted; busy frames differ from the free one in silhouette (lamp) and from each other on the screen; the cabinet outside lamp and screen is identical |
| › committed files equal the generator | Decoded `public/sprites/tug.png` and the six export PNGs |
| `src/lib/sprites/tug.test.ts` › every cue has a frame | For all five opponents, seeds 0 to 49 and ticks 0 to 299: `tugPoseRect(opponent, tugPose(...))` is not null, with and without reduced motion; every act kind in `tugRules(TUG_RULES_VERSION)` has its warning pose |
| › pose timing | No cue 10 ticks, act 4 ticks, warning and nap still, reduced motion never alternates, unknown kind gives `pull.0` |
| › rectangles, version, busy keys | Rectangles inside 512 × 320 and not overlapping; unknown pose null; `TUG_SHEET_VERSION` equals the file hash; every `tugMachineBusyKey` is in the registry with `variantOf` `machine.tug` |
| `committed-atlas.test.ts` › "machine.tug and its busy frames are export frames" | 64 × 48, anchor `[0,-16]`, tiles `[2,1]`, blocks, source `export`, pixels equal `drawMachine()` |
| › "every pre-SIM-291 frame except machine.tug is unchanged" | Sizes, anchors, sources and digests against the fixture; exactly the five busy keys are new |
| `dev/tug-art/page.test.tsx` | Production and test mode call `notFound` and do not load the demo; development renders |

Existing `src/lib/sprites/registry.test.ts:13-35` already proves that variant keys cannot be placed.

## Approach
1. Write the "before" fixture from the committed atlas (888 frames expected) before anything else.
2. `tug.mjs`: helpers, sheet layout, previews. Then opponents one by one with the look loop above, in the order cat, elephant, buffalo, monkey, dragon.
3. Machine: cabinet, free screen, lamp, five faces.
4. `src/lib/sprites/tug.ts` and its test. The `.mjs` generator cannot import TypeScript, so it holds its own copy of the layout, and a test keeps both equal (as `FIGHTER_BOXES` in `arena.mjs:17`).
5. `keys.json`, `pnpm sprites:tug --export` (writes the six export PNGs and `public/sprites/tug.png`), then `pnpm sprites:pack --keep-atlas`, **never without the flag**. Set `TUG_SHEET_VERSION`, `OFFICE_ATLAS_VERSION` and, if moved, `SCENE_PROPS`. Update the atlas and registry tests.
6. Dev page `/dev/tug-art` with `data-demo-fixture={DEMO_FIXTURE_MARKER}`. `/dev/tug` stays free for SIM-294.
   - A small room with six machines, two of them side by side, a desk for scale, zoom 1, 2, 4. Build the draw list from a layout with `machine.tug` only. For five of them replace `key` in the matching frame operations with the busy key before `paintRoom`, in the demo, not in `placement.ts`.
   - Below it, a column that fits 390 px: choose an opponent, see each pose at 4x (256 px) with its name, and one animated `tugPose` run from a fixed seed. Under `prefers-reduced-motion` it does not alternate.
   - No hex colours in `src/**` (token guard).
7. Style guide rows, then the Checks of `loop.config.md`, plus `pnpm check:dev-bundle` after the build.
8. Copy the seven review images into `screenshots/`, and add `tug-map-{1,2,4}x.png` and `tug-poses-390.png` (Playwright). A shot of the real layout palette needs a sign-in; without one, say so in the PR.

Rules: R1 (`lib` imports only `lib`; the dev page imports `ui` and `lib`), R4 (file list), R5 (tests above). R2, R3, R6 and R7 are not touched.

## Specialist input used
`consult-frontend-developer.md`:
- **Adopted:** atlas for the machine and a separate sheet for the poses; 64 × 64 frames at 4x; the 29-frame list; busy frames as `variantOf` keys without `states`; one rope line; pose mapping in `src/lib`; version in the URL; alpha-mask test; `/dev/tug-art`; the atlas test changes.
- **Changed:** one review image per opponent instead of a single sheet, because an agent sees a very wide image scaled down. The elephant's warning also spreads its ear and the buffalo pulls by a chest collar, for clearer silhouettes. Poses are named without the `tug.<opponent>` prefix, since the opponent is always a separate argument.
- **Its open questions:**
  1. *Heave pose?* The ticket's pose list has none, and the spec asks for a pose for what the opponent is **about** to do, which is the warning. Default: faster pull frames.
  2. *Who draws the icons?* **SIM-294.** GAM-21 *Sheet* puts "the opponent and its warning" in the match, and this ticket's scope lists only the machine and poses.
  3. *Which side?* The spec names no side. Default: member left, opponent right.

## Assumptions
- **Heave pose:** if Ming wants one, up to four more frames fit in the free columns of rows 1 to 4, in a follow-up ticket.
- **Side:** if SIM-294 needs the other side, it can mirror the frames in CSS; there is no text in them. Only the light direction would then be reversed.
- **SIM-294 must be told** that it draws the warning icons and words; its ticket does not list the icons. The orchestrator should add this to its notes.
- The 10% silhouette limit is an estimate, not measured on real drawings.
- **Hotspots:** SIM-282 and SIM-283 are in `PLANNING`; `package.json` and the style guide could conflict. If another ticket changes the atlas first, take main's atlas, regenerate the fixture and re-pack; never merge the atlas by hand.
- Follow-up: add `sprites:tug` (and the missing `sprites:xidach`) to `CLAUDE.md` → Commands, with Ming's consent.

## Blocking questions
None.

## Split proposal
None, although the diff will be well over 400 lines: most of it is drawing code, tests and generated files, and the new logic is one small pure module. Ming reviews images, and a partial set of opponents would leave AC2 open and give SIM-294 nothing complete to use.
If the drawing takes longer than one cycle, stop after the machine, the cat, the elephant and the buffalo, and let the orchestrator move the monkey and the dragon to a second ticket. Do not lower the quality bar to finish all five.
