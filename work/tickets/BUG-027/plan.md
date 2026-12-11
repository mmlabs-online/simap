Status: READY

# Plan — BUG-027: Chat image message overflows the chat column and covers the avatar time

## Scope summary
Scope source is the bug report in `ticket.md` (the spec wins on conflict; PRE-08 is the cited spec rule).
- Scope: "Make the chat image box (placeholder, image button, unavailable box) scale down to its container while keeping the aspect ratio and the 240 px cap and no-jump sizing. Nothing else."
- Expected: "The image fits inside its bubble and the message column at any panel width. It keeps its aspect ratio, scaling down from the at-most-240×240 box (PRE-08 *In the chat list*). It never overlaps the avatar or time column. The box keeps its final size before the image loads (no jump). This holds for own and others' messages, and for the placeholder and "Image unavailable" boxes."
- Out of scope: "The image dialog, the composer chip, the map bubble, upload limits."

Root cause (confirmed by reading; browser reproduction is step 1 of the scripted check):
- `src/ui/checkin/ImageMessage.tsx:56` builds `style = { width: size.width, height: size.height }` from `thumbSize()` (up to 240 px).
- That same fixed style is applied at line 59 (outer wrapper), line 62 (unavailable box), line 68 (placeholder) and line 75 (image button).
- Only the outer wrapper has `max-w-full` (line 59). A clamped wrapper leaves the inner boxes at the full fixed width (overflow into the `w-11` avatar column) and the fixed height distorts the shape.
- Container: `src/ui/checkin/RoomChat.tsx:136-137` (column `max-w-[85%]`, `min-w-0`) and `:161-163` (bubble `min-w-0 max-w-full ... p-1`). In a ~250 px panel the column is well under 240 px.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | `pnpm test src/ui/checkin/ImageMessage.test.tsx`: test "box scales down: width-relative max-width and aspect-ratio, no fixed height" fails on `main` (markup has `height:120px`) and passes after. Reviewer may `git stash` the fix to confirm. |
| 2 | Expected behaviour for own and others' messages, placeholder and unavailable box | One-off scripted Playwright check at about 250 px panel width (see Approach step 5), recorded in `impl-log.md`: no overflow of the bubble or the message column, no overlap with the avatar-column `<time>`, aspect ratio within 1 px of w/h, same box size before and after load, for all three box kinds, own and others. Plus unit tests for each box kind. |
| 3 | PRE-08 240 px cap and aspect kept | `image-fit.test.ts` (existing `thumbSize` cases stay green, plus the new style helper cases); the browser check at a wide viewport shows a 480x240 image at 240x120. |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
Look at the room Chat tab in the real side panel with a pasted portrait GIF still (the original screenshot case). Everything else is covered by the scripted check.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/ImageMessage.tsx` | Replace the shared fixed `{width,height}` style (line 56) with a width-relative box. Outer wrapper: `style={{ width: size.width, aspectRatio: "W / H" }}` plus `max-w-full`. Placeholder, unavailable box and button: `w-full` plus the same `aspectRatio`, no height. Button `block`; img stays `size-full object-contain`. | The bug (root cause above) | No |
| `src/lib/chat/image-fit.ts` | Add a pure helper `thumbBox(w, h)` returning `{ width: number; aspectRatio: string }` built from `thumbSize` (width is the capped px width, aspectRatio is the capped `width / height` as `"W / H"`). Keep `thumbSize` and its exports unchanged. | Pure logic first (rule 6); testable at the node level | No |
| `src/lib/chat/image-fit.test.ts` | Add `thumbBox` cases. | New logic has tests (R5) | No |
| `src/ui/checkin/ImageMessage.test.tsx` | Update the two assertions that expect `width:240px;height:120px`; add the regression test and the unavailable and button cases. | Existing assertions encode the buggy fixed height | No |

No other repo file. The browser script and harness copy live outside the repo (scratchpad), so no repo change. Nothing here matches a High path.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/checkin/ImageMessage.test.tsx` › "box scales down: width-relative max-width and aspect-ratio, no fixed height" (FIRST, regression; fails on `main`) | For the loading placeholder, the ready button and the failed box, the markup has `max-width`/`max-w-full` and `aspect-ratio:240 / 120` (480x240 input), contains no `height:` in any style, and the inner boxes carry `w-full`. |
| `src/ui/checkin/ImageMessage.test.tsx` › "keeps the final-size box before load" (updated from the existing placeholder test) | No-jump: placeholder wrapper has `width:240px` and the same aspect-ratio as the ready state. |
| `src/ui/checkin/ImageMessage.test.tsx` › "ready image is a labelled button holding an empty-alt img" (updated) | Existing structure kept; assertion changed from `height:120px` to the aspect-ratio. |
| `src/lib/chat/image-fit.test.ts` › `thumbBox` | 480x240 → width 240, ratio "240 / 120"; 100x50 not upscaled → width 100, "100 / 50"; 300x3000 → width 24, "24 / 240"; 1x5000 → width 1, "1 / 240"; 240x240 exact cap. |

Note: Vitest is node-only (no DOM), so these assert markup and style strings only. They cannot see layout, so the browser check below carries criterion 2.

## Approach
1. Add `thumbBox` to `image-fit.ts` with its unit tests; write the failing regression test in `ImageMessage.test.tsx` first and confirm it fails on the current code (record the failure in impl-log).
2. Edit `ImageMessage.tsx`. Why this shape: the bubble is shrink-to-fit (`min-w-0 max-w-full`), so a bare `width:100%` inside it would collapse. The outer wrapper therefore keeps an explicit px `width` (the capped 240 px max, preserving the PRE-08 cap and a stable intrinsic width), `max-w-full` clamps it to the bubble, and `aspect-ratio` derives the height from the clamped width, so the shape never distorts and the box is final-size before load. Inner boxes are `w-full` with the same `aspectRatio` (not percent height, which is unreliable against an aspect-ratio-derived height). Not upscaled: `thumbSize` already caps at the source size.
3. Do not touch `RoomChat.tsx`, `ImageDialog`, the composer chip or CSS files. If the browser check shows the bubble still overflows because of `RoomChat.tsx` (for example the bubble padding), record it and stop for a plan amendment rather than editing outside the list (R4).
4. Run `pnpm format` then all Checks.
5. One-off scripted browser check (not committed; recorded in `impl-log.md` with the script path, the viewport widths and the numbers):
   - Reuse the SIM-204 harness at `/tmp/claude-0/s/326781126509/scratchpad/harness/` (Vite on 127.0.0.1:5199, `vite.config.mjs` aliasing `@` to `/home/user/simap/src`, `main.tsx` mounting `RoomChat`, `smoke.mjs` using Playwright from `/opt/node-tools/node_modules/playwright/index.mjs`). Copy it to a new scratchpad dir first, and leave the original untouched.
   - In the copy's `main.tsx`, constrain the panel to 250 px: wrap `ChatDropZone` in a `div` with `style={{ width: 250 }}` (the real side panel is narrow, so a viewport width alone is not enough; the SIM-204 harness only varied the viewport). Keep the real avatar column and the `w-11` structure by using the real `RoomChat`.
   - Messages: others' 1600x800 (b), own 600x1200 portrait (c, own = `flex-row-reverse`), others' 400x300 (d, whose bytes are null so it becomes the "Image unavailable" box), plus a slow-loading one (hold the blob promise open) to measure the placeholder. Add an own 1x5000-like extreme ratio if cheap.
   - Playwright script (`bug027.mjs`, modelled on `smoke.mjs`): for each image box (`button[aria-label^='Image from']`, the unavailable box, the placeholder) assert via `getBoundingClientRect`: box right edge ≤ its bubble's right edge; bubble right edge ≤ message column right edge; for the first message of each group, the box rect does not intersect the group `<time>` rect or the avatar column rect; `width/height` is within 1 px of the source ratio (for the button, derived from the 240-capped size); no horizontal scroll. Then measure the placeholder rect, release the blob, and assert the loaded button rect equals it (no jump). Repeat at a wide panel (for example 480 px) and assert the 480x240 case is exactly 240x120 (cap kept).
   - Run the same script once on `main` (before the fix) to show the overlap numbers, then on the fix. Save screenshots next to the script and cite the paths in impl-log.
   - Kill the Vite dev server at the end.
6. Rules: R1 (the change is UI plus lib only, with `@/` imports; `check:layers` stays green), R4 (only the listed files), R5 (tests and green checks). UI copy unchanged (D36).

## Specialist input used
None (fast lane: Size S, Gate none, so consults are skipped). The ticket's Areas include ui and ux, but the fix is a CSS sizing change.

## Assumptions
- `aspect-ratio` is supported by the targeted desktop browsers (Chromium, Firefox and Safari 15+); no fallback is planned.
- React renders `aspectRatio: "240 / 120"` as `aspect-ratio:240 / 120` in static markup; the test asserts whichever exact string the implementer sees, and the test must not assert a `height:` style. If React's output differs, adjust only the assertion.
- Hotspots: `ImageMessage.tsx`, `ImageMessage.test.tsx` and `image-fit.ts` were last changed by SIM-204 (merged, #444). No open ticket was found editing them; the orchestrator should still check the board for other IN_PROGRESS tickets touching `src/ui/checkin/`.
- The harness is outside the repo and is not committed; the impl-log records the commands and results instead.

## Blocking questions
None.

## Split proposal
None. The change is well under 100 changed lines.
