# BUG-007: Collapsed nav rail pushes the icons out of the rail (state-layer overrides absolute / sr-only)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | XS |
| Areas | ui |
| Gate | plan-approval |
| Found in | v0.2.6 (production) |
| Introduced in | v0.2.6 (SIM-086, 0e913ac7; the root rule `.state-layer > *` is older, the rail exposes it) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/200 |

## Report
Ming, 2026-12-01: "bug in collapse sidebar". Screenshot (described, not committed): check-in view at about
1267 × 893 with the nav collapsed to the rail. The nav icons are cut off at the left edge of the window, only a few
pixels of each icon show; a "Home" tooltip box sits to the right of the rail over the chat panel. The rest of the page
(chat panel, room map) renders normally.

## Environment
- v0.2.6, production; desktop browser at about 1267 × 893 (rail is the default below 1280 px, or when collapsed).
- Reproduced locally in Chromium (Playwright) with the built CSS (`pnpm build`) and `<html data-nav="collapsed">`.

## Steps to reproduce
1. Sign in on a desktop browser 800–1279 px wide (rail by default), or click "Collapse sidebar" at any width ≥ 800 px.
2. Look at the nav rail.

## Expected
- Each nav icon is centred in the 72 px rail; the text label is visually hidden (screen-reader only).
- The tooltip floats to the right of the rail only on hover / keyboard focus and takes no space in the row.
- The active-item indicator is a thin bar on the rail's left edge.

## Actual
- Icons sit at x ≈ −17…−37 px (left of the link, clipped by the window); measured with `getBoundingClientRect`.
- The label (`md:rail:sr-only`) and the tooltip (`absolute`) compute to `position: relative` and stay in the flex row.

## Root cause
**Confirmed** (reproduced in Chromium). `src/app/globals.css:194` `.state-layer > * { position: relative; z-index: 1; }`
is unlayered CSS, so it beats every Tailwind v4 utility (utilities live in `@layer utilities`, and unlayered styles
win over layered ones). The nav link in `src/ui/AppShellView.tsx` (~line 85) has `state-layer`; its direct children
`md:rail:sr-only` label and `data-slot="nav-tooltip"` (`absolute`) therefore become in-flow relative boxes. The row is
32 (icon) + 12 (gap) + 1 (label) + 12 (gap) + 52 (tooltip) px wide in a 64 px link with `justify-center`, so the icon
is pushed out to the left. The same rule makes the active `nav-indicator` (`absolute`) relative.

## Scope
- Fix the cause above so positioned / sr-only direct children of a `.state-layer` element keep their utility position
  (e.g. move the state-layer rules into a cascade layer below `utilities`, or exclude positioned children); nothing
  else. The planner checks the other `state-layer` users (8 files under `src/ui`) for regressions.

## Out of scope
- Rail design, widths, tooltip style or any other SIM-086 behaviour change.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test).
- [ ] The expected behaviour above holds: in the collapsed rail each icon is inside the rail and centred, the label is
      sr-only, the tooltip is absolutely positioned and the active indicator sits on the left edge.
- [ ] Other `state-layer` controls (buttons, tabs, list rows) look and behave as before.
- [ ] All checks pass.

## Technical notes
- Files: `src/app/globals.css` (state layer block, lines ~172–197); possibly `src/ui/AppShellView.tsx`.
- Test level: Vitest cannot see computed CSS; add a one-off scripted check (Playwright on the built CSS, markup from
  `AppShellView` rendered with `renderToStaticMarkup`, `data-nav="collapsed"`, viewport 1267 × 893) recorded in
  impl-log, plus a Vitest test if a source-level guard is possible (e.g. the state-layer rules sit in a layer).

## Notes / answers from Ming
2026-12-01 Plan approved (Ming, in session: "Duyệt plan"; P1 under the `high-paths+P1` gate). MapItemCard edit button pinning goes to a separate bug.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 3, tokens ~79k total (planner×1 sonnet 27k, implementer×1 29k, reviewer×1 sonnet 23k)
- Done: recorded with confirmed root cause; Ming approved the plan in session (P1 gate); fix layers `.state-layer > *` in `@layer components`; regression test written first (failed before, passes after); review PASS; orchestrator re-ran the Chromium probe on real `AppShellView` markup with the fresh build (icons centred). Fix PR #200 (one PR with the record, per /bug option C).
- In progress / next: Ming checks the collapsed rail, expanded sidebar (icons 16 px further left, intended) and mobile bar, then merges.
- Gotchas: root `.state-layer { position: relative }` is still unlayered; it breaks `MapItemCard.tsx:63` edit button pinning — separate bug to record.
