# Consult — ux-architect (SIM-152, 2026-12-08)
(Estimates from standard Tailwind hex values; renderers not read.)

## Findings
- White text contrast (AA 4.5:1): red-600 ~4.8 pass; blue-600 ~5.2 pass; green-600 ~3.3 fail → green-700 #15803d (~5.0); amber + white ~2:1 fail → dark text/icon on amber (>9:1). Per-status bg/fg pairs in one table + Vitest contrast check.
- Size: `TAG_H` 22, `GAP` 2, `CHAR_W` 7 estimate; "need help" ≈ 90 px pill; fixed pill height 16–18 px, per-status width constant; laid out in the tag stack.
- `STATUS_W = 16` becomes unused; remove with `extra` if nothing else uses it.
- Zoom: overlay pixels, zoom-independent; min 11 px label.
- Stacking: pill at tag top − `GAP`; block height `TAG_H + GAP + PILL_H` in `layoutTags` (`slots`, `base`, `step`), else row 0's pill hits row 1's tag. Obstacles (bubble, badge) checked against the whole block.

## Recommendations
- `PILL_H`, per-status width, `pill?: boolean` on `TagSeat`; `PlacedTag` returns the pill rect; tests vs bubble/badge/neighbour, seated and off-seat.
- Crowded: drop the label first (icon-only, `aria-label`/`title`); never hide a neighbour's tag; cap 2 rows.
- Icons: original pixel art (D45), 12×12, 1 px strokes, solid shapes, 1 px margin; check at 100% and 50%; drawn in fg colour (CSS `mask-image`).
- Copy lower-case labels in `src/ui/copy/presence.ts`; decide dropdown casing.
- Icon + text, `aria-label` on the pill.

## Risks
- `layoutTags` change shifts existing tag tests (`FollowTags.test.tsx`, `SeatOverlay.test.tsx`).
- Migration High path → Ming approves the plan.

## Open questions
- Exact mock-up colours vs AA (suggest darker green, dark text on amber, show Ming).
- Dropdown/list casing.
- Icon-only fallback when crowded.
