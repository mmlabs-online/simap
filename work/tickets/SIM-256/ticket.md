# SIM-256: Falling blossoms effect for the Tết season (SHL-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui |
| Gate | plan-approval |
| Depends on | SIM-254 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/559 |

## Goal
With Tết on, yellow mai and pink đào blossoms drift down over every page instead of snowflakes.

## Scope reference
- `docs/spec-v1.md` SHL-07 *Effects → Falling blossoms* and *Art*; SHL-06 Snowfall rules (OQ-129, OQ-131,
  OQ-134, D153).
- D229 (OQ-331, OQ-332, OQ-339 defaults).

## Scope
- Blossom art: a five-petal mai blossom, a đào blossom and loose single petals, original and code-drawn (in
  `scripts/sprites/tet.mjs` or `scripts/seasons/`), served from `public/seasons/tet/`.
- The snow engine (`src/lib/snow.ts`, `src/ui/shell/snow-loop.ts`) takes a per-season look: sprites, size 12–22 CSS px,
  opacity 0.7–0.9, a slow sway and a slow turn, about 1 piece per 22,000 px² with a cap of 80, fall speed as OQ-131.
- Christmas snow is unchanged.

## Out of scope
- A new effect kind or stored key (stays `snowfall`), fireworks (OQ-334), sound, member opt-out (D153).

## Acceptance criteria
- [ ] With Tết on and Falling blossoms on, blossoms fall on one canvas above the map and below dialogs; with it off,
      nothing is drawn.
- [ ] Piece count follows the Tết density and never exceeds 80; frames are capped at 30 fps and nothing runs on a
      hidden tab.
- [ ] No layer is drawn with reduced motion or forced colours; the canvas never takes input.
- [ ] Christmas snowfall looks and behaves exactly as before (existing tests unchanged).
- [ ] Ming approves the blossom review sheet / GIF before merge (OQ-339).

## Technical notes
- Files: `src/lib/snow.ts` (+ test), `src/ui/shell/snow-loop.ts`, `snow-gate.ts`, `SeasonEffects.tsx`, art script and
  `public/seasons/tet/*`.
- Risks: CPU with rotating sprites (pre-render rotations or cap); petal contrast on light backgrounds.

## Test plan
- Unit: per-season density and cap; sway and turn stay within bounds; gate rules for Tết.
- Manual: dev page or `/dev/roommap-busy` with Tết on; a GIF in `work/tickets/SIM-256/screenshots/`.

## Notes / answers from Ming
Ming accepted every SHL-07 default (OQ-328 to OQ-342) on 2026-12-18: "Chốt mặc định" (D229).
Waiting for Ming: plan approval (P1 gate)
Plan approved (2026-12-18): Ming "Duyệt cả hai plan" — decisions G1–G6 accepted; G1 recorded as D231.

Art approved (2026-12-18): Ming "Duyệt hình cả hai" — review sheet and screenshots accepted (OQ-339).

## Handoff
### 2026-12-18 — claude — BLOCKED
- Agent calls: 2 (frontend-developer×1, planner×1; default models)
- Done: consult-frontend-developer.md; plan.md Status READY (no High path, no migration).
- In progress / next: Ming approves plan.md and its decisions (P1 gate); then build, review, screenshots, PR.
- Gotchas: SIM-255 (other session) owns scripts/sprites/tet.mjs and `sprites:tet`; SIM-256 and SIM-257 both add files under public/seasons/tet/ (no shared file).
### 2026-12-18 — claude — DONE
- Agent calls: 4 (frontend-developer×1 60k; planner×1 113k; implementer×1 105k; reviewer×1 75k; default models)
- Done: attempt 1 PASS; checks green (test 10946, build); review sheet, screenshots and GIF; PR #559.
- In progress / next: Ming approves the blossom look (OQ-339) and merges #559.
- Gotchas: Turbopack cannot follow a symlinked node_modules in a worktree; follow-up G6 (DPR canvas scaling).
