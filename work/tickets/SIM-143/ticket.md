# SIM-143: Snowfall overlay

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | M |
| Areas | ui, ux, architecture |
| Gate | none |
| Depends on | SIM-142 |
| Needs Ming | [x] AC5 busy-room perf → Ming post-merge verification (2026-12-07) |
| Attempts | 2 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/PRNUM |

## Goal
When the org's Snowfall is on, light pixel snow falls over every page and the room map without getting in the way or slowing the app.

## Scope reference
Spec SHL-06 *Snowfall*, *Snow stays light*, *Reduced motion*, *Accessibility*; OQ-129, OQ-130, OQ-131, OQ-134 (D153); VIS-05 performance bar. Decision D153.

## Scope
- One fixed full-viewport canvas (`SeasonEffects`) mounted in the root layout `<body>`, shown only while `html[data-season-snow]` is set; pointer-events none, aria-hidden, not printed.
- Above page content, map, name tags and nav; below menus, flyouts, tooltips, toasts and modal dialogs (top layer); z-value documented beside the shell's.
- Square pixel flakes 2–4 px, opacity ≤ 0.8, white in dark mode and white with a pale slate edge in light mode.
- About 1 flake per 15,000 px², hard cap 120; 20–60 px/s; ≤ 30 fps on a fixed time step; backing store at DPR 1; no frames or timers while the tab is hidden; nothing at all with reduced motion or `forced-colors: active`; live reaction to OS setting changes.
- Pure flake model in `src/lib/` with tests.

## Out of scope
- The cursor (SIM-144).
- Other effects or decorations (§10).

## Acceptance criteria
- [ ] With Snowfall on, flakes fall on signed-in pages, the sign-in screen and over the room map; every click, hover, drag, wheel, focus and text selection under the snow works as without it.
- [ ] Dialogs, menus and toasts draw above the snow; text and name tags stay readable.
- [ ] Flake count follows the viewport and never exceeds 120; a hidden tab runs no frames.
- [ ] Reduced motion or forced colours: no snow layer; turning reduced motion on while open removes it without reload.
- [ ] A busy room (8 walkers + ambient) with snow meets the VIS-05 bar on desktop and at 390 px (measured, recorded in impl-log).

## Technical notes
- Files: `src/ui/shell/SeasonEffects.tsx`, `src/lib/snow.ts`, `src/app/layout.tsx`, `useReducedMotion` (move to a shared ui hook if needed).
- Risks: legibility over name tags; z-order drift; 4K screens (DPR capped at 1).

## Test plan
- Unit: flake model (count/cap, step, wrap), hidden-tab stop, reduced-motion gate.
- Manual: check-in map with walkers, light and dark, 390 px.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-1). Ming: "duyệt hết; cho merge SIM-142, SIM-143; câu hỏi theo mặc định" (batch questions 1–5 at their defaults).
- Merge approved (2026-12-07, batch 2026-12-07-1).
- 2026-12-07 (batch question 6): "Ming kiểm sau merge" — the busy-room part of AC5 moves to Ming verification after merge; plan.md AC5 amended.

## Handoff

### 2026-12-07 — claude — BLOCKED (waiting for Ming)
- Agent calls: 7 in total (PLAN phase: frontend-developer×1 33k, ux-architect×1 40k, planner×1 opus 116k; build: implementer×2 62k + 35k, reviewer×2 64k + 40k).
- Done: attempt 1 (snow overlay) → reviewer REWORK (AC5 unmeasured, MutationObserver path untested); attempt 2 (cc5520e3) fixed the test and nits and measured AC5 on the sign-in screen: mean ≤ 0.21 ms per frame, p95 ≤ 0.7 ms, 30 fps, 0 long tasks at 1440×900, 390×844 4× CPU, 3840×2160. Reviewer attempt 2: code OK, REWORK only on AC5's busy-room part.
- Blocker: the signed-in check-in view needs `pnpm dev:token` with real Identity credentials, which this environment lacks; `/dev/roommap` has no walkers. Only Ming can move the busy-room run to post-merge verification (wording in review.md).
- Next: Ming answers; if "move it", update plan.md AC5 and re-review (PASS expected with no code change), then PR and merge; then SIM-144.

### 2026-12-07 — claude — DONE
- Agent calls: 8 in total (PLAN phase 3; build: implementer×2 62k + 35k, reviewer×3 64k + 40k + ~10k).
- Done: Ming moved the busy-room perf run to post-merge verification; plan AC5 amended; reviewer attempt 3 PASS (no code change since cc5520e3); PR https://github.com/mmlabs-online/simap/pull/PRNUM (Medium, merge approved).
- Next: CI, squash-merge under the batch merge rule; then SIM-144. Ming's post-merge checks are in plan.md "Ming verification after merge".
- Follow-up idea: a dev-only busy-room demo page so perf can be measured without Identity sign-in.
