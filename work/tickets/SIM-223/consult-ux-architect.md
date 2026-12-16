# Consult — ux-architect (SIM-223)

## Findings
- The current panel (screenshot, src/ui/gaming/LotteryPanel.tsx) is a flat stack of 10 unframed sections with tiny grey captions. Hierarchy is weak: jackpot, countdown and price are separate blocks of equal weight, the 64-char commitment hash takes about 3 lines of mono text, and the Buy form (LotteryBuyForm.tsx: plain text inputs, tonal buttons) dominates.
- Reusable pieces:
  - `LotteryBuy` from useLotteryBuy.ts already exposes `rows: string[]`, `setRow`, `addRow`, `removeRow`, `random`, `submit`, `issues`, `block`, `message`, `balance` and `price`.
  - `blockText` in LotteryBuyForm.tsx.
  - `JackpotBlock` and `DrawCountdown` in LotteryParts.tsx.
  - The dialog shell in LotteryPanel.tsx (native `<dialog>`, scrim close, focus return to `[data-map-kiosk]`).
  - `Button variant="pixel"` (Button.tsx).
- The existing `rows` model is "one text row per ticket", not a 3-digit picker. The draft row (text) and the slip (committed list) are different concepts. SIM-223 needs a new pure picker state: `digits: [d|null ×3]` plus `slip: string[]`. Do not bend `rows`.
- KioskOverlay.tsx is an absolutely positioned transparent `<button data-map-kiosk>` over `screenRect(list.kiosk, list.bounds, zoom)`. A Buy button can use the same rect and sit in the same positioned parent.

## Recommendations
**Buy button (GAM-04; AC1)**
- Add a sibling `KioskBuyButton`, rendered inside the KioskOverlay positioned parent, not nested in the kiosk button (no button inside a button). Gate it with `buyGate(...).show && kioskNearFor(...)`, on the own screen only.
- Position: horizontally centred on the kiosk rect, bottom edge about 4 px above `r.top`. The sprite may overhang 32 px upward, so use `top: r.top - overhang - gap` with `transform: translate(-50%, -100%)`. Clamp so it stays inside the map container (top row, mobile).
- Look: pixel green (`bg-pixel-primary shadow-pixel text-on-action`, same as `variant="pixel"`), small label "Buy", a 2 px bobbing arrow or tail pointing down. Bob only when `motion-safe:`; static otherwise. Use size tokens only (scripts/check-tokens). Fixed screen size, not scaled with zoom, but at least 44×44 px touch target (pad with transparent hit area).
- Keyboard: a real `<button>` with `aria-haspopup="dialog"` and `aria-label` "Buy SiLoteri tickets". DOM order: kiosk button first, then Buy, so Tab reaches Buy straight after the kiosk. Enter and Space work natively. It never calls the walk handler (`stopPropagation` on pointerdown/click). Moving focus to it automatically is not needed; the sheet returns focus to this button on close, and if the button has vanished, falls back to `[data-map-kiosk]` (existing logic).
- Buying pose: key off `buySheetOpen` state held in CheckinPage; the old panel buy mode is removed.

**Buy sheet (GAM-05; AC2, AC4)**
- Use the native `<dialog>` like the panel. Reuse the shell code via a small shared `LotteryDialog` wrapper so the scrim, Escape and focus-return code is not duplicated. Mobile: full-width, `max-h-[100dvh]`, with the body scrolling and a **sticky footer** holding total, balance and Buy.
- Top strip: jackpot (large), "Draw #N", live countdown. Reuse `JackpotBlock` and `DrawCountdown` in a compact variant. The countdown stays `aria-hidden` with the sr-only static line, as now.
- Three large balls (hundreds/tens/units): 56 px each at 390 px, 72 px on desktop. Empty = dashed circle with "–". Filled = pixel-style ball with a CSS radial-gradient highlight (the "3D" look) and a bold digit. Show these as `aria-hidden` visuals; one sr-only live line reads "Your number: 1 2 4".
- Three rows of ten balls: `role="radiogroup"` with `aria-labelledby` "Hundreds / Tens / Units". Each ball is a `role="radio"` with `aria-checked` and a roving tabindex. Arrow keys move and select (Left/Right, Up/Down), Home/End jump. Or use native visually-hidden `<input type=radio name=...>` with the ball as the `<label>`; this gives the arrow keys for free, which is simpler and safer. Ball size at 390 px: ten balls plus gaps must fit about 342 px, so 30 px balls with 4 px gaps is too small for touch. Use **two rows of five** in a 5-column grid per group (36–40 px balls), or keep one row of 10 with 32 px balls and 44 px hit areas via padding and negative margin. Default: 5×2 grid per group, labelled; reading order stays 0–9.
- Selected ball: green fill plus a ring (not colour alone); focus ring `outline-pixel-primary`.
- Actions row: **Random** (tonal) and **Add ticket** (pixel). Add is disabled until all three digits are set. Duplicates (held or already on the slip) show an inline `role="alert"` message under the balls, and the picker is kept.
- Slip: a list of ticket chips (3 small balls or "042" tabular text, leading zeros kept), each with a remove IconButton labelled "Remove ticket 042". Empty state: "Add a ticket to start your slip." Footer: "N tickets · X cookies", "Balance: Y cookies", then **Buy**.
- Buy uses `aria-disabled` plus the visible reason text via `blockText`, as in the old form. Refusals (`draw_closed` → next draw, `too_far`, `number_taken`, `ticket_cap`, short balance) are `role="alert"` above the footer and **keep the slip**. On `too_far`, also close or disable the sheet because the button disappears. Success: replace the body with "Bought: 042, 117" (a `role="status"` line), the balls cleared, and a Done button.
- Copy goes in `src/ui/copy/lottery.ts`. Reduced motion: no ball pop or bobbing animation under `motion-reduce`.

**Info panel (AC3)**
- Order: header with a "Just for fun" caption under the title. Then a **hero card**: jackpot big (use `text-title`), with the draw no. and the countdown as a pill beside it ("Draw #1 · 17 Dec 00:00" / "20:53"). Price as small text on the card.
- "My tickets" as ball-style chips. Results as a bordered list.
- Commitment collapsed in a `<details>` ("Fairness: commitment hash"), with `truncate` and a copy button, so it does not take 3 lines.
- Use `bg-surface-variant`-type token cards with a 1 px `border-border`, `rounded-xl` and 16 px gaps; no new hex values.
- When the member is not near, keep the line "Walk up to the kiosk to buy" as a muted info row with an icon.
- `buyArea`, `BuyArea` and `LotteryBuyForm` leave the panel. The dead `gate.show` branch goes; keep the `gate.reason` text for the non-near case.

## Risks
- Pixel-art style guide (docs/art/style-guide.md) fit: I did not read it, so the radial-gradient "3D" balls may conflict with its flat-pixel rules. The implementer should check §8b and use hard-edged highlights if needed.
- The sheet and the panel can both be open. Define that opening Buy closes the panel (the Buy button is on the map, which the modal panel covers, so this is unlikely).
- A 401/403 retry can repeat a write (R7). The existing requestId flow already covers this; keep it.
- Balls inside the radiogroup need a 24 px minimum target (WCAG 2.2). The 5×2 layout satisfies this.
- If the member walks away while the sheet is open, the button is hidden but the sheet could still buy. The server returns `too_far`, so the sheet must show that refusal and keep the slip.

## Open questions (defaults)
1. One row of 10 balls or 5×2 per digit at 390 px? Default 5×2 grid.
2. Gradient 3D balls or flat pixel balls? Default CSS gradient with a hard highlight, subject to the style guide check.
3. Does Escape or close with a non-empty slip warn? Default no warning; the slip is discarded on close (state is not persisted).
4. After a successful buy, stay open for more? Default: show the success view with "Buy more" (clears the slip) and "Done".
5. Where does the sheet get its own state? Default: a `useLotteryPicker` pure reducer in `src/lib/lottery/picker.ts` (tests there), with `useLotteryBuy` submit reused for the slip.

Files: /home/user/wt-SIM-223/src/ui/gaming/LotteryPanel.tsx, /home/user/wt-SIM-223/src/ui/gaming/LotteryBuyForm.tsx, /home/user/wt-SIM-223/src/ui/gaming/LotteryParts.tsx, /home/user/wt-SIM-223/src/ui/gaming/useLotteryBuy.ts, /home/user/wt-SIM-223/src/ui/roomlayout/KioskOverlay.tsx, /home/user/wt-SIM-223/src/ui/Button.tsx.
