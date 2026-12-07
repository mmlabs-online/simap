Status: READY

# Plan — SIM-143: Snowfall overlay

## Scope summary
Spec `docs/spec-v1.md` SHL-06:
- *Snowfall* (line 1168): "Pixel-style flakes (OQ-130) fall over the whole viewport, including over the room map on the
  check-in view, room detail and layout editor. The snow layer never takes clicks, taps, hover, focus, drag, wheel or
  text selection (pointer-events none), is hidden from assistive technology, is never focusable and never changes
  layout or scrolling. It draws above page content and the map (OQ-129) and below dialogs, menus, popovers, tooltips and
  toasts. Flakes are small and partly transparent, so text, name tags (PRE-06), chat bubbles (PRE-08), seat-state
  overlays and focus rings stay readable. Snow is not printed."
- *Snow stays light* (line 1174): "The flake count scales with the viewport area and has a hard cap (OQ-131); one canvas
  for the whole viewport, no DOM node per flake. When the tab is hidden it draws no frames and holds no timers, and it
  resumes when the tab is visible again. With the switch off, or no season, there is no snow layer at all. With snow on,
  a busy room still meets the VIS-05 performance bar (8 walkers plus ambient animation stay smooth) on desktop and at
  390 px."
- *Reduced motion* (line 1179): "With `prefers-reduced-motion: reduce` no snow is drawn at all (no static flakes).
  Changing the OS setting while the page is open applies without a reload."
- *Where and when* (line 1162): "Effects show on every signed-in page and on the sign-in, sign-up, password-reset and
  org-picker screens … Effects are not required at first paint (unlike the colours) but must not shift the layout when
  they start."
- *Accessibility* (line 1189): "Effects are decorative: no text, no announcements, never the only carrier of any
  meaning (§8). Focus rings and the focus colour (`--color-focus`) are unchanged. Forced colours: OQ-134."

Answered defaults (D153, all "dùng mặc định"):
- OQ-129 (line 2269): "one fixed full-viewport layer above page content, the room map and its name tags, bubbles and
  overlays, and below dialogs, menus, popovers, tooltips, toasts and the nav rail tooltips (SHL-03)."
- OQ-130 (line 2273): "square pixel flakes everywhere (one style; 2, 3 or 4 CSS px, snapped to whole pixels), at most
  0.8 opacity; the season entry sets the flake colour per mode: dark mode white, light mode white with a 1 px pale slate
  edge so flakes show on light surfaces."
- OQ-131 (line 2277): "about 1 flake per 15,000 CSS px² of viewport, at most 120 (about 25 at 390 × 844); fall speed 20
  to 60 px/s with a slow sideways drift, drawn at up to 30 fps; snow work at most about 2 ms per frame on the reference
  laptop, measured … with the VIS-05 busy room."
- OQ-134 (line 2290): "with `forced-colors: active` (Windows high contrast) no snow is drawn".
- §8 Accessibility (line 1830): "Decorative motion (VIS-05 ambient frames, SHL-06 snow) honours
  `prefers-reduced-motion`, never takes pointer or keyboard input and never carries meaning."
- `work/decisions.md` D153: "Snow falls on every signed-in page and the pre-org screens (OQ-104 rule), including over the
  room map, above content and below dialogs and menus, never taking input, capped (about 1 flake / 15,000 px², max 120,
  30 fps) and stopped on a hidden tab. … forced colours show no snow".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With Snowfall on, flakes fall on signed-in pages, the sign-in screen and over the room map; every click, hover, drag, wheel, focus and text selection under the snow works as without it. | `SeasonEffects.test.tsx › "SnowCanvasView: aria-hidden canvas, pointer-events-none fixed inset-0, z-[SNOW_Z], print:hidden, no tabindex, no text"`; `› "server render is empty (no node before hydration)"`; `snow-gate.test.ts › "on only with data-season-snow=on and no reduced motion / forced colours"`; mount is in the root layout `<body>` (read `src/app/layout.tsx` diff: one element after `{children}`), so it covers every route incl. sign-in (SIM-142 sets the attribute there). Manual, impl-log: `pnpm dev`, set `simap.season:<org>=christmas` + `simap.effects:<org>=snowfall` (or Save on the Theme page once SIM-142 is in), check-in map with walkers: click a seat, hover a name tag, drag-pan, wheel-zoom, Tab focus ring, select text in a table; sign-out → sign-in screen shows snow. |
| 2 | Dialogs, menus and toasts draw above the snow; text and name tags stay readable. | `snow-z.test.ts › "SNOW_Z sits above header z-5, mobile nav z-10, check-in slot z-20 and the isolated map; below HelpFab z-30, chat pickers z-30, header with panel z-35, RoomSwitcher z-40, nav md:z-45, flyout/banner z-50"`; `RoomMap.test.tsx › "scroll region is isolate in every placement"`; dialogs are `<dialog>.showModal()` (top layer, above any z-index). Manual, impl-log: open HelpFab menu, nav flyout + rail tooltip, notification panel, RoomSwitcher, emoji picker, a native dialog: all over the snow; name tags readable in light and dark. No toast component exists (assumption 5). |
| 3 | Flake count follows the viewport and never exceeds 120; a hidden tab runs no frames. | `snow.test.ts › "snowCount: 390x844 -> 22, 1440x900 -> 86, 1920x1080 -> 120 (cap), 3840x2160 -> 120, 0/negative/NaN -> 0"`, `› "resizeFlakes adds/removes to the target, never above 120"`; `snow-loop.test.ts › "setVisible(false) cancels the pending frame and requests none while hidden"`, `› "setVisible(true) resumes with one request and no fast-forward"`, `› "resize applies on the next frame: canvas width/height and flake count follow"`, `› "stop: no frame requested afterwards; a stale callback draws nothing"`. No `setTimeout`/`setInterval` in the new files (reviewer greps). |
| 4 | Reduced motion or forced colours: no snow layer; turning reduced motion on while open removes it without reload. | `snow-gate.test.ts › "SNOW_OFF_QUERY matches reduced motion or forced colours"`, `› "a media change notifies the subscriber; unsubscribe removes the listener and disconnects the observer"`, `› "attribute change (MutationObserver, attributeFilter data-season-snow) notifies"`; the component reads the gate through `useSyncExternalStore`, gate false → returns `null` (no canvas). Manual, impl-log: DevTools Rendering → emulate `prefers-reduced-motion: reduce` while open (canvas removed from the DOM), then off (back); emulate `forced-colors: active` (no canvas). |
| 5 | Snow meets the OQ-131 bar on desktop and at 390 px (measured, recorded in impl-log); the busy-room part (8 walkers + ambient) is a Ming post-merge check (Ming, 2026-12-07). | impl-log section "Performance": snow on vs off on a reachable screen at 1440×900 light and dark, 390×844 with 4× CPU throttle, and 3840×2160 (backing store at DPR 1). Recorded: snow JS time per frame (target ≤ ~2 ms, OQ-131), long tasks (none added), draw rate ≤ 30 fps. Reviewer reads the numbers. The busy-room run needs real Identity credentials (`pnpm dev:token`), not available to agents; it moved to "Ming verification after merge" (Ming, 2026-12-07, batch question 6). |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` (outputs in impl-log).

## Ming verification after merge
- On a real phone (about 390 px) with an org whose Christmas + Snowfall are saved: snow falls on the check-in map,
  tapping seats and scrolling work, the bottom bar and check-in button stay usable; turning on the phone's Reduce
  Motion removes the snow without reload.
- Optional: on a Windows PC with a high-contrast theme, no snow.
- Check-in room with about 8 walkers + ambient, Christmas + Snowfall on: walkers stay smooth on desktop and phone; Chrome Performance shows no long tasks from the snow canvas (moved from AC5, Ming 2026-12-07).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/snow.ts` (new) | Pure flake model, clock, draw, looks, constants (`SNOW_Z`, `SNOW_OFF_QUERY`). | Ticket "Pure flake model in `src/lib/` with tests"; R1 lib. | No |
| `src/lib/snow.test.ts` (new) | Unit tests (below). | R5. | No |
| `src/ui/shell/snow-loop.ts` (new) | `createSnowLoop(deps)`: rAF loop, fixed 30 fps step, visibility stop/resume, coalesced resize. DOM injected (testable in Vitest's node environment). | Hidden-tab stop, ≤ 30 fps, no timers. | No |
| `src/ui/shell/snow-loop.test.ts` (new) | Fake rAF / ctx tests. | R5 (hidden-tab stop). | No |
| `src/ui/shell/snow-gate.ts` (new) | `snowGateOn`, `subscribeSnowGate` (media query + `MutationObserver` on `<html>`). | Attribute + reduced motion + forced colours, live. | No |
| `src/ui/shell/snow-gate.test.ts` (new) | Fake root / matchMedia / observer tests. | R5 (reduced-motion gate). | No |
| `src/ui/shell/SeasonEffects.tsx` (new) | `"use client"` component: gate via `useSyncExternalStore`, renders `SnowCanvasView` only when on, wires the loop in an effect. | The overlay. | No |
| `src/ui/shell/SeasonEffects.test.tsx` (new) | Static-markup tests. | R5. | No |
| `src/ui/shell/snow-z.test.ts` (new) | Z-order drift guard reading the class strings of the shell files. | Ticket risk "z-order drift". | No |
| `src/app/layout.tsx` | Import `SeasonEffects` from `@/ui/shell/SeasonEffects`; `<body>{children}<SeasonEffects /></body>` (line 63). | Root-layout mount: every route incl. sign-in. | No |
| `src/ui/AppShellView.tsx` | Comment block only, above the component (after line 23): the app's z scale incl. snow `z-[25]` (`SNOW_Z` in `src/lib/snow.ts`). No class change. | Ticket "z-value documented beside the shell's". | No |
| `src/ui/roomlayout/RoomMap.tsx` | Line 276: the scroll region gets `isolate` in every placement (today only `corner`). | Keeps the map's internal z-10..30 (name tags, bubbles, seat overlays) inside the map so the snow at 25 draws above them on room detail and the layout editor too (OQ-129). | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | One case in `describe("RoomMap tint")`. | R5. | No |
| `src/ui/checkin/EmojiPicker.tsx` | Line 43: `z-10` → `z-30`. | Chat popover must draw above the snow (z-25). | No |
| `src/ui/checkin/MentionList.tsx` | Line 37: `z-10` → `z-30`. | Same (listbox popover). | No |

Not touched: `src/lib/season.ts`, `globals.css` (SIM-142 / SIM-144 hotspots), `useReducedMotion.ts` (assumption 7).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/snow.test.ts` › "snowCount: 390x844 -> 22, 1440x900 -> 86, 1920x1080 -> 120 (cap), 3840x2160 -> 120, 0/negative/NaN -> 0" | AC3 density + cap |
| `src/lib/snow.test.ts` › "createFlakes: count flakes; size in {2,3,4}; positions inside [0,w)x[0,h); speed 20..60 with size bands; |vx| <= 8; opacity <= 0.8" | OQ-130/131 bounds; seeded rng (`(seq) => () => …`) incl. rng returning 0 and 0.999999 |
| `src/lib/snow.test.ts` › "size weights: rng below 0.5 -> 2, below 0.85 -> 3, else 4" | Look mix |
| `src/lib/snow.test.ts` › "stepFlakes: moves by v*dt; below h respawns at y = -size with a new x; x wraps modulo w (both sides)" | Step + wrap |
| `src/lib/snow.test.ts` › "resizeFlakes adds/removes to the target, never above 120; existing x outside the new width wraps; new flakes get a random y in [0,h)" | AC3 resize |
| `src/lib/snow.test.ts` › "advanceClock: 33.3 ms -> 1 step; 16 ms twice -> 0 then 1; 5000 ms gap clamps to 3 steps; remainder carried" | ≤ 30 fps, no fast-forward |
| `src/lib/snow.test.ts` › "drawFlakes dark: clearRect once, one fillRect per flake at rounded coordinates, no edge" | Draw (fake ctx recording calls) |
| `src/lib/snow.test.ts` › "drawFlakes light: four 1 px edge strips around each flake (none under the white square), then the white square" | OQ-130 light edge, opacity never stacked above 0.8 |
| `src/lib/snow.test.ts` › "snowLook: christmas dark/light; null season, unknown season, unknown theme -> null; every alpha in the colour strings <= 0.8" | Look data, OQ-130 |
| `src/lib/snow.test.ts` › "every season that defines snowfall has a SNOW_LOOKS entry" | Uses SIM-141's `SEASONS[].effects`; drift guard for later seasons |
| `src/lib/snow.test.ts` › "SNOW_OFF_QUERY is '(prefers-reduced-motion: reduce), (forced-colors: active)'" | AC4 |
| `src/ui/shell/snow-loop.test.ts` › "start sizes the canvas at DPR 1 (CSS px) and requests one frame" | Backing store |
| `…snow-loop.test.ts` › "frames at 0/16/33/50/67/100 ms draw at most 30 times per second (clearRect count)" | ≤ 30 fps |
| `…snow-loop.test.ts` › "setVisible(false) cancels the pending frame and requests none while hidden" | AC3 hidden tab |
| `…snow-loop.test.ts` › "setVisible(true) resumes with one request and no fast-forward (first frame after resume moves nothing)" | Resume |
| `…snow-loop.test.ts` › "resize applies on the next frame: canvas width/height and flake count follow; a 1 px change is ignored" | AC3 + mobile URL-bar jitter |
| `…snow-loop.test.ts` › "look() null -> clears and draws no flake" | Season without look |
| `…snow-loop.test.ts` › "stop: caf called, no frame requested afterwards; a stale callback draws nothing" | Teardown |
| `src/ui/shell/snow-gate.test.ts` › "on only with data-season-snow=on and no reduced motion / forced colours" | AC1/AC4 (fake root `{dataset}`, fake mq `{matches}`) |
| `…snow-gate.test.ts` › "a media change notifies the subscriber; unsubscribe removes the listener and disconnects the observer" | AC4 live |
| `…snow-gate.test.ts` › "observer is created on <html> with attributeFilter ['data-season-snow'] and notifies on change" | Attribute live (SIM-142 updates) |
| `src/ui/shell/SeasonEffects.test.tsx` › "server render is empty (no node before hydration)" | No hydration mismatch, no layout shift |
| `…SeasonEffects.test.tsx` › "SnowCanvasView: aria-hidden canvas, pointer-events-none fixed inset-0, z-[SNOW_Z], print:hidden, no tabindex, no text" | AC1, a11y, print |
| `src/ui/shell/snow-z.test.ts` › "SNOW_Z sits above header z-5, mobile nav z-10, check-in slot z-20 and the isolated map; below HelpFab z-30, chat pickers z-30, header with panel z-35, RoomSwitcher z-40, nav md:z-45, flyout/banner z-50" | AC2 drift guard: reads the files with `fs`, asserts each literal class is present (`AppShellView.tsx`: `z-[5]`, `has-[[data-slot=notification-panel]]:z-[35]`, `z-10 md:z-[45]`; `HelpFab.tsx`: `z-30`; `RoomSwitcher.tsx`: `relative z-40`; `CheckinView.tsx`: `fixed right-4 z-20`; `EmojiPicker.tsx` / `MentionList.tsx`: `z-30`; `NavGroup.tsx`: `fixed z-50`) and the numeric order against `SNOW_Z` |
| `src/ui/roomlayout/RoomMap.test.tsx` › "scroll region is isolate in every placement" | AC2 (inline placement, `role="region"` class contains `isolate`) |

## Approach
1. **`src/lib/snow.ts`** (pure, no DOM, R1 lib → lib; imports `Season`, `SEASONS`, `EffectKey` from `./season`):
   ```ts
   export const SNOW_AREA_PER_FLAKE = 15_000; export const SNOW_MAX = 120;
   export const SNOW_STEP_MS = 1000 / 30; export const SNOW_MAX_ELAPSED_MS = 100;
   export const SNOW_Z = 25; // app z scale: AppShellView.tsx comment
   export const SNOW_OFF_QUERY = "(prefers-reduced-motion: reduce), (forced-colors: active)";
   export type Flake = { x: number; y: number; size: 2 | 3 | 4; vy: number; vx: number };
   export type Rng = () => number; // [0,1)
   export function snowCount(w: number, h: number): number; // finite & >0 ? min(120, round(w*h/15000)) : 0
   export function createFlake(w: number, h: number, rng: Rng, y?: number): Flake;
   export function createFlakes(count: number, w: number, h: number, rng: Rng): Flake[];
   export function stepFlakes(flakes: Flake[], dt: number, w: number, h: number, rng: Rng): void; // in place
   export function resizeFlakes(flakes: Flake[], w: number, h: number, rng: Rng): void;       // in place
   export function advanceClock(acc: number, elapsedMs: number): { steps: number; acc: number };
   export type SnowLook = { flake: readonly [string, string, string]; edge: string | null }; // by size 2,3,4
   export const SNOW_LOOKS: Partial<Record<Season, { dark: SnowLook; light: SnowLook }>>;
   export function snowLook(season: unknown, theme: unknown): SnowLook | null;
   export type SnowCtx = { fillStyle: string | CanvasGradient | CanvasPattern; fillRect(x,y,w,h): void; clearRect(x,y,w,h): void };
   export function drawFlakes(ctx: SnowCtx, flakes: readonly Flake[], w: number, h: number, look: SnowLook): void;
   ```
   - Size by rng: < 0.5 → 2, < 0.85 → 3, else 4. Speed by size band: 2 → 20–35, 3 → 33–48, 4 → 45–60 px/s.
     Drift `vx` in [−8, 8] px/s. Opacity by size in the look strings (dark `rgba(255,255,255,0.6|0.7|0.8)`, light the
     same white plus `edge: "rgba(100,116,139,0.45)"`); no glow, no twinkle.
   - Step: `y += vy*dt; x += vx*dt`; `y > h` → `y = -size`, `x = rng()*w`; `x = ((x % w) + w) % w`. In place, no
     allocation per frame.
   - `advanceClock`: `acc += min(max(elapsed, 0), 100)`, `steps = floor(acc / STEP)`, `acc -= steps*STEP` (max 3 steps).
   - `drawFlakes`: `clearRect(0,0,w,h)`; if `edge`: `fillStyle = edge` once, four 1 px strips per flake around the
     rounded square (the edge sits outside the 2–4 px size, never under the white, so no pixel exceeds 0.8); then per
     size bucket set `fillStyle` once and `fillRect(round(x), round(y), s, s)`. Precomputed strings, no `globalAlpha`.
   - `SNOW_LOOKS = { christmas: {...} }`: OQ-130's "the season entry sets the flake colour per mode" kept as data keyed
     by season next to the model, not on `SEASONS` (assumption 6).
2. **`src/ui/shell/snow-loop.ts`**: `createSnowLoop({ canvas, ctx, raf, caf, rng, look })` returns
   `{ start(w, h, visible), setVisible(v), resize(w, h), stop() }`. `start` sets `canvas.width/height = w/h` (CSS px,
   DPR 1), creates `snowCount` flakes, requests a frame if visible. Frame: apply a pending resize (`canvas` size +
   `resizeFlakes`; ignored when both dims change ≤ 1 px); `last === null` → `last = t`, no step; else
   `advanceClock`, `stepFlakes` × steps with `dt = STEP/1000`; draw only when steps > 0 and `look()` non-null (null →
   one `clearRect`); request the next frame. `setVisible(false)`: `caf(id)`, no pending id, `last = null`.
   `setVisible(true)`: one request if none pending. `stop()`: `caf`, `stopped = true`; a late callback returns at once.
   No `setTimeout`/`setInterval`.
3. **`src/ui/shell/snow-gate.ts`**: `snowGateOn(root, mq)` = `root.dataset[EFFECT_DATASET.snowfall] === EFFECT_ATTR_ON && !mq.matches`.
   `subscribeSnowGate({ root, matchMedia, observe }, cb)`: `mq.addEventListener("change", cb)` and
   `observe(root, cb)` (default: `new MutationObserver(cb).observe(root, { attributes: true, attributeFilter: [EFFECT_ATTR.snowfall] })`);
   returns a cleanup that removes the listener and disconnects. Names from SIM-142's frozen contract.
4. **`src/ui/shell/SeasonEffects.tsx`** (`"use client"`, ui → lib only):
   - `const on = useSyncExternalStore(subscribe, getSnapshot, () => false)` with module-level `subscribe`/`getSnapshot`
     on `document.documentElement` and `window.matchMedia(SNOW_OFF_QUERY)`. Server and first client render → `null`.
   - `on` false → `return null` (no canvas). True → `<SnowCanvasView ref={ref} />` (exported for the test):
     `<canvas aria-hidden="true" data-slot="season-snow" className="pointer-events-none fixed inset-0 z-[25] block h-full w-full print:hidden" style={{ imageRendering: "pixelated" }} />`
     (literal `z-[25]`; the test ties it to `SNOW_Z`). No `tabIndex`, no text.
   - `useEffect` on mount of the canvas: `ctx = canvas.getContext("2d")` (null → do nothing); loop with `Math.random`,
     `requestAnimationFrame`, `look = () => snowLook(root.dataset.season, root.dataset.theme)` (read per frame, so a
     theme toggle needs no restart); `start(innerWidth, innerHeight, !document.hidden)`; listeners `visibilitychange`
     → `setVisible(!document.hidden)`, `resize` → `loop.resize(innerWidth, innerHeight)`; cleanup `stop()` + remove both.
     Gate off unmounts the canvas, so the effect cleanup tears the loop down.
5. **`src/app/layout.tsx`**: `<body>{children}<SeasonEffects /></body>`, a direct child of `<body>` so no ancestor
   stacking context traps it. Layer: pages → ui (R1).
6. **Z order** (assumption 2): snow `z-[25]` in the root stacking context. `RoomMap.tsx` scroll region always
   `isolate`; `EmojiPicker`/`MentionList` `z-10` → `z-30`. Comment in `AppShellView.tsx` lists the scale: map (isolated,
   0) < header 5 < mobile nav 10 / page sticky 10–20 / check-in slot 20 < **snow 25** < HelpFab 30 / chat pickers 30 <
   header with notification panel 35 < RoomSwitcher 40 < nav rail 45 (its tooltips 20 and flyout 50 inside it) <
   dev banner 50 < skip link 70 < native dialogs (top layer).
7. **Performance measurement** (AC5) as in the verification table; record numbers in `impl-log.md`.
8. Rules: R1 (lib pure, ui → lib, layout → ui; `pnpm check:layers`), R3 (no config), R4 (snow only; the RoomMap /
   picker z edits are required by AC2 and listed), R5 (tests above). No copy (decorative, no text; D36 n/a).

## Specialist input used
- frontend-developer: adopted the client component in the root layout reading `html[data-season-snow]` via
  `MutationObserver` with `attributeFilter`, null initial render, `aria-hidden` / `pointer-events-none fixed inset-0` /
  `print:hidden`, no tabIndex, DPR 1 backing store, the pure lib (`snowCount` formula, size 2–4, speed 20–60, wrap,
  resize add/remove, fixed 1/30 s step with an elapsed clamp), integer `fillRect`, `visibilitychange` stop with clock
  reset, no timers, theme read per frame, gating on reduced motion and forced colours with the `useSyncExternalStore`
  pattern, a z constant guarded by a test, the perf measurement method. Adjusted: the clamp is on elapsed time
  (100 ms, ≤ 3 steps) rather than "1–2 steps"; the light edge is drawn as four strips instead of a `size+2` rect under
  the white, so no pixel exceeds 0.8 opacity. Rejected component tests with jsdom (`vitest` runs in `node`, no jsdom
  installed): the loop and gate are injected-DOM modules tested with fakes, the component by static markup.
- ux-architect: adopted the size mix 50/35/15, speed by size band, drift ±8 px/s, dark white 0.6–0.8 without edge, light
  1 px slate edge `rgba(100,116,139,0.45)` outside the size, no glow/twinkle, respawn at −size with a new x, ignore
  ≤ 1 px resizes, `image-rendering: pixelated`, direct child of `<body>`, manual checks list. Rejected `z-[48]` (it would
  cover the HelpFab menu, RoomSwitcher, notification panel and chat pickers, against OQ-129); took its alternative (snow
  low, popover contexts above) with the map isolated and the chat pickers raised. Colours live in `src/lib/snow.ts`, not
  on the `SEASONS` entry (assumption 6).

## Assumptions
1. **SIM-141 / SIM-142 are planned, not built.** This plan uses their frozen contract exactly
   (`work/tickets/SIM-142/plan.md` assumption 2, approach 1; `work/tickets/SIM-141/plan.md` approach 1):
   `<html data-season-snow="on">` (dataset `seasonSnow`), exported as `EFFECT_ATTR.snowfall`, `EFFECT_DATASET.snowfall`,
   `EFFECT_ATTR_ON` from `src/lib/season.ts`; present only together with `data-season` (a listed season that defines
   snowfall, switch on), never `"off"`; set before hydration by `SEASON_INIT_SCRIPT` on every route including the
   sign-in, sign-up, password-reset and org-picker screens, and at runtime only via `applySeasonStateToRoot`; read here
   from `document.documentElement` (SeasonController lives only in the app shell). `SEASONS[].effects` and `EffectKey`
   come from SIM-141. SIM-143 branches after SIM-142 merges; if a name differs in the merged code the implementer
   follows the merged code and records it.
2. **Z-order conflict (both consults) resolved by the spec, not the ticket.** OQ-129 / D153 put the snow "above page
   content, the room map and its name tags, bubbles and overlays, and below dialogs, menus, popovers, tooltips, toasts
   and the nav rail tooltips". The nav tooltips (z-20) and flyout (z-50) live inside the nav's stacking context
   (`md:z-[45]`), so snow below them means snow below the desktop nav rail. The ticket line "above … nav" is not in the
   spec; the spec wins (CLAUDE.md) and the conflict is flagged here. Chosen: `SNOW_Z = 25` — above the page, the header
   (5), the mobile bottom bar (10, no tooltips), sticky table parts and the floating check-in slot (20); below every
   popover host (HelpFab 30, header with notification panel 35, RoomSwitcher 40, nav 45, dev banner 50, skip link 70)
   and native dialogs (top layer). Two gaps closed in code: the map's scroll region becomes `isolate` in every placement
   (today only the check-in "corner" placement), so name tags/bubbles/overlays (z-10..30) stay under the snow on room
   detail and the layout editor; the chat emoji picker and mention list go from `z-10` to `z-30`. The map's tags are
   clipped by its `overflow-auto` anyway, so isolating it changes nothing visible besides the snow. Not a product
   choice for Ming: OQ-129 already answers it.
3. **Toasts:** there is no toast component (only inline `role="status"` text). A future toast must sit above `z-[25]`;
   the AppShellView comment says so.
4. **Density at 390 px:** the formula gives 22 at 390×844; OQ-131's "about 25" is an approximation of the same rule.
   The rule wins.
5. **Sign-in screens** render through the root layout `<body>`, so the single mount covers them; their own z-values
   (`.aw-*` 1–2) are below the snow.
6. **Flake colours** are data in `src/lib/snow.ts` (`SNOW_LOOKS` keyed by season, test that every season defining
   snowfall has one). This meets OQ-130's "the season entry sets the flake colour" in spirit while keeping
   `src/lib/season.ts` out of this ticket (SIM-142 and SIM-144 edit it).
7. **`useReducedMotion` is not moved.** The snow gate uses one combined media query
   (`SNOW_OFF_QUERY`, reduced motion OR forced colours) in `snow-gate.ts`; moving the existing hook would only churn
   RoomMap and its test mocks.
8. **"system" theme** resolves into `data-theme="light"|"dark"` by `THEME_INIT_SCRIPT` (`src/lib/theme.ts:39`); an
   unknown value gives no look (no draw).
9. **Light-mode edge** is 1 px outside the 2–4 px size (a 2 px flake has a 4 px footprint); spec OQ-130 says "white
   with a 1 px pale slate edge" and the size refers to the white flake.
10. **Hotspots:** no ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. In batch 2026-12-07-1, SIM-142 edits the comment on
    `src/app/layout.tsx:46` (this ticket edits line 63; trivial rebase). SIM-144 (cursor) edits `src/lib/season.ts` /
    CSS; this plan touches neither. If SIM-144 also mounts something in `layout.tsx` or a shell component, expect a
    small rebase.
11. **Size:** about 300 product lines plus about 350 test lines; one cohesive slice (the overlay is useless without
    the loop, gate and z fixes).

## Blocking questions
None

## Split proposal
None
