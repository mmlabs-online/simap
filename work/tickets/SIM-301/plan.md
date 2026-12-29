Status: READY

# Plan — SIM-301: Lay the slack rope on the floor when a tug-of-war match ends (GAM-19, GAM-21)

## Scope summary
- Ticket goal: "When a match ends, the rope lies slack on the floor between the member and the opponent instead of rising in a hump." Scope: "The rope in the win and lose frames of the five opponents, and the rope that the sheet draws to meet them."
- Out of scope: "Pull, warning and nap poses, the animals themselves, the slope of the rope during a match, rules, timing and difficulty (D265)."
- GAM-21 *Sheet* (`docs/spec-v1.md:4462-4464`): "The match shows the rope, the opponent and its warning, the time left and one big button."
- GAM-19 (`docs/spec-v1.md:4411-4429`): the five opponents and the match. No rule, number or timing is touched.
- D259: "The SIM-291 art of the tug-of-war machine and its five opponents is approved as drawn". This ticket changes only the rope pixels of ten of those frames.

Cause (confirmed): `rope()` in `scripts/sprites/tug.mjs:149-162` always starts at `[0, ROPE_ROWS[0] + 1]` (row 33), and the ended path in `src/ui/tug/TugStage.tsx:190-193` climbs from the floor (y 140) to `ROPE_Y` (y 88) to meet it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "On the result, won or lost, against each of the five opponents, the rope lies on the floor between the two sides with no hump and no gap where the sheet's rope meets the frame." | `TugResult.test.tsx › a decided match lays the rope flat`; `tug.test.ts › the rope leaves the left edge at its rows`; the ten screenshots, zoomed at the join (x = 144 stage px inside the 272 px drawing). |
| 2 | "Only the win and lose frames in `public/sprites/tug.png` change; every other frame and the office atlas stay pixel-identical." | `tug.test.ts › the other 19 frames are unchanged`. Recompute the 19 hashes from `git show origin/main:public/sprites/tug.png` and compare with the table. `git diff --exit-code origin/main -- public/sprites/office.png public/sprites/office.json assets/art/export` is empty. |
| 3 | "The generator output stays pinned by its test, and the browser fetches the new sheet instead of a cached one." | Existing `tug.test.ts › the committed sheet and export PNGs equal the generator`; existing `src/lib/sprites/tug.test.ts › the sheet version is the hash of the committed sheet`; `TUG_SHEET_VERSION` differs from `1d8794d66692`. |
| 4 | "The PR shows the result screen, won and lost, for all five opponents at 390 px." | Ten files `work/tickets/SIM-301/screenshots/{won,lost}-{cat,buffalo,monkey,elephant,dragon}-390.png`, linked in the PR body. |

## Ming verification after merge
None beyond looking at the screenshots in the PR. The game stays hidden until SIM-296.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/tug.mjs` | Add `FLOOR_ROWS = [56, 61]` next to `ROPE_ROWS` (line 20) and `floorRope(...pts)` next to `rope` (lines 144-164). Use it in the ten `*Win` / `*Lose` functions only. | Draws the slack rope. | no |
| `public/sprites/tug.png` | Regenerated with `pnpm sprites:tug --export`, never hand-edited. | The art. | no |
| `src/lib/sprites/tug.ts` | Add `TUG_ROPE_FLOOR_ROWS: readonly [number, number] = [56, 61]`; correct the comment on `TUG_ROPE_ROWS` (line 20, now "every frame but win and lose"); new `TUG_SHEET_VERSION` (line 39). | Layout shared with the sheet; cache key. | no |
| `src/ui/tug/TugStage.tsx` | Flat path when the match is over and the pose is `win` or `lose` (lines 30, 189-196). | Meets the new frames. | no |
| `scripts/sprites/tug.test.ts` | Rope rows depend on the pose (lines 83-115); floor rows equal the library's; hashes of the 19 unchanged frames. | Criteria 1-3. | no |
| `src/ui/tug/TugResult.test.tsx` | Rope path per state. | Criterion 1. | no |
| `docs/art/style-guide.md` | Lines 242-243: rope on rows 32-37, except win and lose, where it is slack on rows 56-61. | The written art rule would be wrong. | no |
| `work/tickets/SIM-301/{impl-log.md,screenshots/}` | Log and the ten pictures. | Loop and UI PR rule. | no |

Not touched: `TugResult.tsx`, `TugMatch.tsx`, `src/app/dev/tug*` (both read `TUG_SHEET_URL` or the generator output already), `assets/art/export/*`, the office atlas.

No file matches a High path in `.github/risk-tiers.yml`. The PR is Medium.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/tug.test.ts` › the other 19 frames are unchanged | A literal table `"cat pull.0": "<12 hex of sha256 of the frame's RGBA>"` for every pose that is not `win` or `lose`, compared with `drawPose()`. **Generate it before editing `tug.mjs`.** The test must pass on the untouched generator first. The existing sheet-equals-generator test then carries it to the PNG, and the empty-cells test covers unused cells. |
| same › the rope leaves the left edge at its rows (update of lines 104-115) | `columns(img, 0)` is rows 56-61 for `win` / `lose` and 32-37 otherwise; column 63 empty; lowest opaque row still 61. |
| same › outline test (update of lines 83-102) | The column 0 exemption uses the rows of that pose. |
| same › frame list test (line 55) | `FLOOR_ROWS` equals `TUG_ROPE_FLOOR_ROWS`, and both rope bands have the same height (the sheet uses one `ROPE_W`). |
| `src/ui/tug/TugResult.test.tsx` › a decided match lays the rope flat | Won and lost markup contain `d="M4,136 H148"` and no ` C`. |
| same › an undecided finished match keeps the rope to the paws | `failed/unconfirmed` still contains `C100,140 96,88 144,88`; `sending` still contains `d="M4,140 h14 L`. |

## Approach

### 1. Where the rope lies
Frame rows 56-61, outline included (cord rows 57-60). This is where the win frames already put their floor stretch (top row 57), and the outline ends on the baseline row 61, so the "stands on row 61" rule holds. On screen that is y 130-142, centre `OPPONENT_Y + 59 * ZOOM` = 136, level with the opponent's feet (the floor band starts at 138).

The sheet's rope is one straight line, `M4,136 H148`: from the member's end, behind the member's legs, 4 px under the sprite. No curve, so no hump or step. The overlap prevents a gap.

Today's floor trail during a match stays at y 140 (`floor`, `TugStage.tsx:162`). Only the decided result is at 136, 4 px higher along its whole length, so the two never meet.

### 2. Generator
Move the body of `rope` into one helper taking the start row. `rope` passes `ROPE_ROWS[0] + 1`; `floorRope` passes `FLOOR_ROWS[0] + 1`. Both keep the `[0, y], [3, y]` flat start. The other 19 frames then run the same code with the same numbers.

Paths (top row 57 throughout; end points are starting values, adjust by eye, but never above row 57 and never back up to row 33):

| Frame | Now (`tug.mjs` line) | New | What it should read as |
|---|---|---|---|
| cat win | 502 `...[24,57]` | `floorRope([24, 57])` | Let go; the end is under the near hind paw (x 20-30). |
| cat lose | 579 `...[36,48]` | `floorRope([22, 57])` | Sat on it: it runs under the legs from about x 12. |
| buffalo win | 1209 `...[26,57]` | `floorRope([26, 57])` | Let go; free end on the floor under the raised hooves. |
| buffalo lose | 1272 `...[27,46]` | `floorRope([30, 57])` | Under the muzzle and folded legs. No climb to the collar. |
| monkey win | 1499 `...[23,57]` | `floorRope([23, 57])` | Let go; free end. |
| monkey lose | 1564 `...[30,46]` | `floorRope([10, 57])` | The outstretched hand at (7, 57) lies on it. |
| elephant win | 848 `...[26,57]` | `floorRope([26, 57])` | Under the near front foot (x 19-29). |
| elephant lose | 927 `...[17,57]` | `floorRope([22, 57])` | Under the dropped trunk, the end under the far front foot. |
| dragon win | 2101 `...[26,57]` | `floorRope([26, 57])` | Under the near foot (x 21-30). |
| dragon lose | 2198 `...[26,47]` | `floorRope([24, 57])` | Under the chin and neck; the tongue stays on top. |

Keep each call at its current place in the draw order, so every body part is painted over the rope. Draw nothing else and move no limb.

### 3. Sheet
In `TugStage`:

- `const LAID_Y = OPPONENT_Y + ((TUG_ROPE_FLOOR_ROWS[0] + TUG_ROPE_FLOOR_ROWS[1] + 1) / 2) * ZOOM;`
- `const laid = p.slack && (p.pose === "win" || p.pose === "lose");`
- `laid`: `M${MEMBER_X - 8},${LAID_Y} H${OPPONENT_X + 4}`. Else if `slack`: today's curve. Else: today's two taut paths. Update the `slack` comment (line 151).

### 4. Match over, but the pose is not win or lose
Both states stay exactly as they are today.

- **No result** (`unconfirmed`, refused, closed): `TugResult.tsx:39` gives `pull.0` + `stand` with `slack`. The opponent still holds the rope in its `pull.0` frame, so the rope has to reach its paws. The current curve rises once from the floor and enters the frame level: no hump (`unconfirmed-result-390.png`). A floor line would leave a gap under the paws and needs other frames to change.
- **Sending / "Trying again"**: `matchPoses` gives the last moment of the match (`TugResult.tsx:32-34`: "the match stands as it was"), with `slack` false. It can show a peak where a warning or nap frame drops its rope (`sending-again-390.png`). The same picture appears during the match, and the ticket excludes those frames and that slope.

### 5. Reduced motion and small screens
- Reduced motion: no new motion. The laid rope is static; `still` already stops the slide and `wave` the win frames.
- A decided match has `slide = 0` (`TugStage.tsx:161`). In the sending state both sides may still be shifted: rope and opponent sit in the same translated container, so they cannot part.
- `narrow:scale-85` and `tight:[zoom:0.5]` scale rope and sprite together. Fractional scales are covered by the 4 px overlap. Look once at 320 px width and once at a short landscape size for a hairline at the join.

### 6. Order of work
1. On the untouched code, compute the 19 frame hashes (a throwaway script in the scratchpad) and add the test; run it.
2. Add `floorRope`, edit the ten functions, update the rows tests.
3. `pnpm sprites:tug --export`. `git status` must show `tug.png` as the only changed image.
4. Set `TUG_SHEET_VERSION` to `sha256sum public/sprites/tug.png | cut -c1-12`.
5. Change `TugStage`, the result tests and the style guide.
6. Check by eye (below), then the checks in `loop.config.md`.

### 7. Checking the drawing by eye (all ten)
1. **Art with the join.** A throwaway script in the scratchpad: for each of the ten, on a floor-coloured canvas, paint a straight rope on rows 56-61 to the left of the frame (outline, cord, cord, cord, twist, outline), blit `drawPose(o, pose)` after it, scale 6x, write one PNG and open it with Read. Look for: a step or gap at the join, a rope stub above row 56, a cut end that reads as a break, a rope that vanishes entirely (a few pixels must show at the edge), a hand or foot detail lost.
2. **Real sheet.** `pnpm dev`, `/dev/tug` (all five open), Playwright at 390 px. Lost: start a match and do not press. Won: turn **Hold to play** on, hold `[data-tug-button]` down and release while `[data-tug-cue]` is a `yank` or `burst`; retry if lost. Open every screenshot with Read.
3. If the bot cannot beat an opponent, force `won` in `demo-server.ts:141` locally for that picture only, revert it, and say so in the PR (the track marker will then not match the win).

`CLAUDE.md`: R1 (ui imports lib only), R4 (only the files above), R5 (tests for the new branch).

## Specialist input used
None (no `consult-*.md`).

## Assumptions
- SIM-294.1 is merged (PR #623), so `TugStage.tsx` and the result view have no open competing edit. Branch from the current `origin/main`.
- Defaults for Ming to see in the PR:
  1. The laid rope is level with the opponent's feet, 2 art pixels higher than the rope trailing behind the member during a match.
  2. When the result could not be confirmed or was refused, the opponent still holds the rope and it rises to its paws as today.
  3. While the result is being sent, the drawing stays as the last moment of the match and can still show a peak (warning or nap pose).
  4. The buffalo's rope no longer climbs to its collar when it loses; it runs under its head and legs.
  5. Who holds the rope: cat sits on it, monkey keeps a hand on it when it loses, winners let go.

## Blocking questions
None.

## Split proposal
None.
