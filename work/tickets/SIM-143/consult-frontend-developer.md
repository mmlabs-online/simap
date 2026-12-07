# Consult — frontend-developer — SIM-143 (2026-12-07)

**Findings**
- `layout.tsx`: `<body>{children}</body>` in a server component; head scripts set `data-theme` and `data-season` before paint. SIM-142's `data-season-snow` is not built yet.
- Dialogs (`EntityFormDialog`, `MapItemEditor`, `SeatDetailPanel`) use `<dialog>.showModal()`: top layer, always above any z-index.
- Z-values in use: header `z-[5]` (`z-[35]` with the notification panel open); nav `z-10 md:z-[45]`; HelpFab `z-30`; RoomSwitcher `z-40`; NavGroup flyout `z-50`; nav tooltips `z-20` inside the nav's stacking context; dev banner `z-50`; skip link `z-70`; map internals (tags, bubbles) `z-10`–`z-30` inside the map's stacking context. No toast component with its own z-index found.
- Z-order conflict: the ticket says snow above page content, map and nav, but below menus, flyouts, tooltips and toasts. Popover-like surfaces (HelpFab z-30, RoomSwitcher z-40, notification panel z-35) sit below the nav (z-45). `z-[44]` (just under the nav) or anything above 45 would put snow over them. Needs an explicit decision.
- Reduced motion: `src/ui/roomlayout/useReducedMotion.ts` is a `useSyncExternalStore` hook on `matchMedia` with a live `change` listener and a false server snapshot; fits "live reaction". Moving it to a shared location (e.g. `src/ui/useReducedMotion.ts`) is optional; update imports and mocks if moved.
- `globals.css` reduced-motion rule only kills CSS animation/transition; a canvas rAF loop needs JS gating.
- WalkLayer shows the project's rAF pattern: `visibilitychange` subscription, a loop re-requesting while `draw()` returns true, `cancelAnimationFrame` in cleanup.
- `SeasonController` is mounted only inside AppShell; SeasonEffects must go in the root layout and read `html[data-season-snow]` itself with a `MutationObserver` (`attributeFilter: ["data-season-snow"]`).

**Recommendations**
1. **Component** `src/ui/shell/SeasonEffects.tsx` (`"use client"`): renders the `<canvas>` only when the attribute is present (no node when off). In `layout.tsx` after `{children}`; initial render null (no hydration mismatch, no layout shift). Canvas: `aria-hidden="true"`, `className="pointer-events-none fixed inset-0 print:hidden"`, the decided z-index, no `tabIndex`. Size from `innerWidth`/`innerHeight` at DPR 1; resize via a debounced listener or `ResizeObserver`, calling `resizeFlakes()`.
2. **Z-value documentation:** a named constant or `--z-snow` next to the shell's z-values (comment block in `AppShellView.tsx` or globals.css); `AppShellView.test.tsx` already asserts z-strings, so add a test against the constant.
3. **Pure lib `src/lib/snow.ts`** (no DOM):
   - `targetCount(w, h)` = `Math.min(120, Math.round(w*h/15000))` (390×844 ≈ 22).
   - `createFlakes(w, h, rng)`: integer size 2/3/4, speed 20–60 px/s, x drift.
   - `step(flakes, dt, w, h)` with fixed dt (1/30 s), y wrap to −size, x modulo w.
   - `resize(flakes, w, h, rng)` adds/removes to the new target.
   - `STEP_MS = 1000/30`, `advance(acc, deltaMs)` returning the step count, clamped to 1–2 so a hidden-tab gap does not fast-forward.
   - Flake colour constants per mode; `MAX_OPACITY = 0.8`. Inject `rng`.
4. **rAF loop:** fixed 33.3 ms accumulator; `clearRect` then `fillRect` with integer coordinates (crisp, no AA). Light-mode edge: `fillRect` size+2 in slate, then the white `size` rect (cheaper than `strokeRect`).
5. **Hidden tab:** on `visibilitychange` hidden cancel rAF and reset `last`; restart when visible. No `setInterval`/`setTimeout` anywhere; resize debounce via rAF or `ResizeObserver`.
6. **Gating:** snow only when the attribute is present, `!useReducedMotion()` and not `(forced-colors: active)` (a `useMediaQuery`-style hook with the same `useSyncExternalStore` pattern). Gated off → no canvas.
7. **Light/dark:** read `documentElement.dataset.theme` per frame or observe it with the same `MutationObserver`; a theme switch needs no restart.
8. **Perf measurement (impl-log):** Chrome Performance trace on the VIS-05 busy room (8 walkers + ambient), snow on vs off; 1440×900 and 390×844 with 4× CPU throttle; targets: snow draw < 1 ms/frame, no long tasks, WalkLayer frame time unchanged; a 4K viewport at DPR 1 (cap 120); check the Layers panel.
9. **Tests (Vitest):** `snow.test.ts` (count at several viewports and the 120 cap; fixed-step advance, wrap, resize add/remove; sizes 2..4; speed bounds; accumulator clamp). Component tests (jsdom, mocked `matchMedia`, `requestAnimationFrame`, stubbed `getContext`): no canvas without the attribute; none with reduced motion or forced colours; a live `change` removes it; hidden → `cancelAnimationFrame`, nothing scheduled; visible restarts. `pnpm check:layers` (ui → `@/lib/snow`).
10. **Print and selection:** `print:hidden` or `@media print`; `pointer-events-none` covers selection and hit testing.

**Risks**
- Z-order drift (guard with a test on documented constants).
- Hydration: a root-layout client component reading `document` must start as null.
- Legibility over name tags at opacity up to 0.8: keep flakes small and sparse; check light and dark.
- Backgrounded-tab catch-up without the accumulator clamp.
- White flakes on white surfaces need the slate edge; verify on `bg-surface` and the map floor.
- `MutationObserver` on `<html>`: use `attributeFilter`.
- Moving `useReducedMotion` touches WalkLayer, useCameraEase and others; keep it mechanical or import across ui folders (allowed).

**Open questions**
1. Snow above or below the nav rail (OQ-129 vs ticket)? Exact z-value, and is snow over HelpFab, RoomSwitcher and the notification panel acceptable?
2. Where do toasts live and at what z-index?
3. Do sign-in/sign-up/reset/org-picker render in the root layout `<body>`, and does SIM-142's init script set `data-season-snow` there?
4. 390 px count: does the 15,000 px² rule (~22 at 390×844) match "about 25"?
5. Move `useReducedMotion` to a shared hook now, or leave it in `roomlayout/`?
