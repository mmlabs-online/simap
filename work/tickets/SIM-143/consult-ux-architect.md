# Consult — ux-architect — SIM-143 (2026-12-07)

## Findings
- Existing z-values (no shared scale): sticky header z-5 (z-35 with the notification panel open), HelpFab z-30, RoomSwitcher z-40, nav aside md:z-[45], NavGroup flyout z-50, DevGate banner z-50, skip link z-70. Map name tags/bubbles/seat overlays z-10..30 inside the map's own stacking context. No toast component (only inline role="status" text). Native dialogs and popover are top layer.
- `html[data-season-snow]` not yet present (SIM-142). christmas.css is tokens only. Tokens: dark canvas #14161c, light canvas #f8f9fb, text #272931 / #eceef2, border #e1e4de, text-secondary #475569, px-outline #2a3140.
- `useReducedMotion` is in `src/ui/roomlayout/useReducedMotion.ts` (used by RoomMap); prefer moving it to `src/ui/useReducedMotion.ts` and updating RoomMap's import and test rather than a sibling-folder import.
- Spec numbers: 2/3/4 px whole-pixel squares, opacity ≤ 0.8, ~1 flake / 15,000 px², cap 120 (390×844 → 22; 1440×900 → 86; 1920×1080 → 120 capped), 20–60 px/s, slow sideways drift, ≤ 30 fps, ~2 ms/frame (OQ-131), no static snow with reduced motion.

## Recommendations
Flake look (OQ-130):
- Size mix weighted small: 2 px 50 %, 3 px 35 %, 4 px 15 %; integer x/y at draw. Speed correlates with size (2 px ~20–35 px/s, 4 px ~45–60 px/s); drift per flake within ±8 px/s or a slow sine (period 6–12 s, amplitude 6–10 px). Pure model: fixed dt 1/30 with an accumulator; clamp dt (e.g. max 0.1 s) after tab return.
- Dark mode: white, opacity 0.6 (2 px) to 0.8 (4 px); no edge.
- Light mode: 1 px pale slate ring (fillRect size+2 in rgba(100,116,139,0.45)) then a white inner at 0.8; ~1.5:1 against canvas; check on white cards (#fff). State that the edge is outside the size (a 2 px flake has a 4 px footprint) and keep total opacity ≤ 0.8.
- Mode from `html[data-theme]` via MutationObserver (data-theme, data-season-snow); check how "system" resolves into the attribute. Put the flake colours on the season entry in `src/lib/season.ts` as data.
- Legibility: no glow/shadow; never above 0.8.

Density:
- `count = min(120, round(w*h/15000))` from innerWidth/innerHeight, recomputed on resize (rAF/ResizeObserver debounce), adding/removing flakes (new ones at random y). Mobile URL-bar resizes: reallocate only on > 1 px change; `fixed inset-0 w-full h-full`; backing store = CSS px at DPR 1 with `image-rendering: pixelated`.

Layer order (OQ-129):
- Mount `<SeasonEffects/>` as a direct child of `<body>`, `fixed inset-0 pointer-events-none`. Recommend `z-[48]` (above nav 45, header 35, RoomSwitcher 40, HelpFab 30; below flyout 50, banner 50, skip link 70), documented next to the shell's z-values in `AppShellView.tsx`. Ensure no wrapper creates a stacking context that traps it.
- `print:hidden`.
- Attribute absent → no canvas at all; render null on server and first client render.
- Sign-in/pre-org: layout-level mount covers them if the attribute is set there (OQ-104).

Motion:
- rAF with a fixed 1/30 s accumulator, draw only when a step ran; hidden tab → cancel rAF, reset the clock on resume; reduced motion and forced colours → tear down and remove the canvas, restore on change; `clearRect` per frame.
- Wrap: y > h + size → respawn at −size with a new random x; x modulo w.
- Feel: slow and sparse; no twinkle.

Tests: pure `src/lib/snow.ts`: `snowCount(w,h)` (min/cap/zero for 0 or negative), `createFlakes(count, w, h, rng)`, `stepFlakes(flakes, dt, w, h)` (speed 20–60, wrap, size in {2,3,4}, opacity ≤ 0.8), `resizeFlakes`. Hidden-tab stop and reduced-motion gate as a small controller testable with fake matchMedia/document; stub canvas `getContext`.

## Manual verification (impl-log)
- Check-in map with 8 walkers + ambient, desktop (snow task ≤ ~2 ms, no long tasks) and 390 px (4× CPU), light and dark.
- Click, hover tooltips/name tags, drag/pan, wheel zoom, text selection through snow; focus rings visible; HelpFab, nav flyout, notification panel, native dialog and scrim above snow; name tags readable in light mode.
- Flake visibility on #f8f9fb, white cards, floor #e2c8a7 and dark floor; live theme toggle.
- OS reduced motion toggled while open; forced-colors emulation; background tab (no frames); resize/rotate (≤ 120); print preview; sign-in screen.

## Risks
- Light-mode visibility vs legibility: keep the edge ≤ 0.5.
- z-order drift around the magic 48; add a test or comment listing it with the shell z-values.
- Conflict: at z-48 snow covers the notification panel (header z-35 context), RoomSwitcher dropdown (z-40), HelpFab menu (z-30) and chat pickers (z-10) — against "below menus and popovers". Either raise those contexts while open (e.g. header z-[49] with the panel open) or put snow low (e.g. z-20: above the map context, below header 35 / nav 45 / RoomSwitcher 40 / HelpFab 30), which makes "above nav" false. Planner must pick.
- Mobile 100vh vs dynamic viewport: use `fixed inset-0`.
- Battery: 30 fps with ~25 flakes is cheap.

## Open questions
1. Snow above the nav yet below menus/popovers conflicts with the popover-hosting contexts below nav z-45: which wins, and may the plan raise those contexts (touches shell tests)?
2. Is a 1 px edge outside the 2–4 px size acceptable?
3. How does "system" theme resolve into `html[data-theme]`?
4. Does the sign-in screen get `data-season-snow` (OQ-104)?
5. Where should the shared reduced-motion hook live, and may RoomMap's import/test be touched under R4?
