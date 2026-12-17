# SIM-224 consult — ux-architect

**ArchitectUX consult, SIM-224 (read-only; I did not view the whiteboard art or read D214's text)**

**Findings**
- The LED is **not** canvas text. It is a code-drawn 3x5 pixel font (`src/lib/lottery/led.ts:6-41`). It is painted 1 art px = 1 canvas px onto a `KIOSK_FACE`-sized canvas, then scaled with `image-rendering: pixelated` (`KioskDisplay.tsx:40-49,175-182`). Zoom is 1.0-4.0 in tenths, and the check-in view goes down to 0.1 (`zoom.ts:13-23`). Any font size is therefore in art px.
- Today there is one line, alternating jackpot and countdown every 3 s (`kiosk-view.ts:12,137-139`). The LED is 22x7 (`kiosk.ts:19`).
- Buy anchor and bubble already centre on the art rect (`kiosk.ts:47-49`, `KioskDisplay.tsx:167`). They follow `kiosk.w` once it is 64.
- Headroom: 64x48 art on a 64x32 footprint gives `KIOSK_HEADROOM` = 16, unchanged (`kiosk.ts:15`). The "32 px" in the ticket is only a maximum. The LED fits in 48 px, so do not go to 64 px high.

**Art layout (64x48, art px, flat fills, §3 palette)**
- `KIOSK_FACE` = {0,0,64,36}, covering the head and the lamp strip.
- Head body is y0-30. Bezel is 4 px at the sides and 3 px at the top, in two flat §3 tones, no gradient.
- `KIOSK_LED` = {x4, y3, w56, h26}, flat `#262b33`.
- Line 1 (jackpot) is at y5-14. Line 2 (countdown) is at y18-27. Both glyphs are 10 px tall, with a 3 px gap and 1 px margin.
- `KIOSK_LAMPS` are three 4x2 housings (`#4a515d`) at {12,32}, {30,32}, {48,32}, on a control strip at y30-35 below the head. This frees the LED from the lamp row.
- Body is y36-47. It holds a ticket slot (x24-39, y38-40), a coin slot, and a counter shelf at y42-47 sitting on the footprint's bottom edge.
- The head overhangs the headroom and the top half of the footprint, as the whiteboard does.

**LED font and format**
- Draw both lines at 2x. Glyphs are 6x10 art px, so about 10 screen px at zoom 1.
- Add `scale` to `textPixels` and a `","` glyph (1 wide, lit at rows 3-4).
- Add a `ledLines()` that centres each line in the LED rect. Replace `facePixels`' single-text path (`led.ts:86-92`).
- The widest line is a 2x `H:MM:SS` (e.g. "12:00:00") at 54 px, which fits the 56 px LED.
- **Jackpot:** full number with commas while it fits at 2x. That is up to 6 digits, "999,999" = 50 px. From 1,000,000 use `compactJackpot` ("1.2M" ... "99.9M", about 34 px; the ceiling is 99,999,999, `types.ts:4`). K is then never reached.
- **Countdown:** `H:MM:SS` from 1 h (e.g. "3:41:12" = 46 px), `MM:SS` below 1 h.
  - The spec example "03:41:12" (`spec-v1.md:3237`) is 54 px, so drop the leading zero or accept a flush fit.
  - Replace `countdownText`'s "3h59" form (`led.ts:57-63`).
- Below zoom about 0.6 the text is unreadable. That is accepted for the fit-to-screen view.

**States (`kioskView`, `kiosk-view.ts:107-149`)**
- Change `led: string|null` to `{ top: string|null; bottom: string|null } | null`, and update `kioskViewKey` (`kiosk-view.ts:152`). Remove `LED_FACE_MS`.
- **Open:** jackpot above, countdown below, repainted at 1 Hz.
- **Jackpot pending** (`jackpotPending`, or mode pending with SiLoteri off): top line is "---". Do not show a wrong jackpot. The countdown stays on the bottom line.
- **Off or closed:** dark LED, lamps off (`led.ts:86`, `kiosk-view.ts:84`).
- **Settling:**
  - Roll phase: top is the result jackpot, bottom is "-:--:--".
  - After the roll: top counts up (`countUp`), bottom is the next countdown, or dashes if there is none.
- **Reduced motion:** static. Top is the jackpot, bottom is `utc7Clock(drawAt)` (e.g. "16:00") instead of a ticking countdown, lamps all on, no timer (`kiosk-view.ts:86,163`).

**Rolling board and bubble**
- Widen `KIOSK_BOARD` to {w36, h20, gap2}, with digits at 3x. Make `boardPixels` take its scale from the board height instead of the hard-coded 2 (`led.ts:103`).
- The board is already centred (`KioskDisplay.tsx:152`), so it needs no layout change. The Buy `lift` already follows `KIOSK_BOARD.h` (`KioskOverlay.tsx:54`).
- The bubble centres on `art.width` (`KioskDisplay.tsx:167`), so it needs no change once `kiosk.w` = 64.

**Buy button and click target**
- `kioskBuyAnchor` needs no change, because it centres on the 2-tile rect. Add tests for a 64 px-wide kiosk.
- `KioskOverlay`'s panel-opening button covers the footprint only (`KioskOverlay.tsx:34`). Extend it to the full art rect (including headroom) so a click on the LED opens the panel. This is optional, but cheap.
- "Near" and `kioskFaceDir` use the nearest of the two tiles (client and server).

**Style guide**
- Update `docs/art/style-guide.md:369-379` (64x48, anchor [0,-16]).
- Update `assets/art/derive/kiosk-lottery.json` and `scripts/sprites/kiosk-art.test.ts` to the new rects.

**Risks**
- 54 px text in a 56 px LED has almost no side margin. Widen `KIOSK_LED` further if Ming wants more air.
- The 2x font is chunky at zoom below 1. Both lines are only legible from about zoom 0.7 up.
- Old 32x48 cached atlas frames and 1x1 placements must be handled by the migration and the pack step.

**Open questions**
- Should the jackpot line use compact at 7 digits or more (recommended), or drop to a 1x full number?
- Is the "---" top line acceptable while the jackpot is pending?
