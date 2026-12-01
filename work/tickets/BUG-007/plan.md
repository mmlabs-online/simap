Status: READY

# Plan — BUG-007: Collapsed nav rail pushes the icons out of the rail (state-layer overrides absolute / sr-only)

## Scope summary
Ticket Scope: "Fix the cause above so positioned / sr-only direct children of a `.state-layer` element keep their
utility position (e.g. move the state-layer rules into a cascade layer below `utilities`, or exclude positioned
children); nothing else. The planner checks the other `state-layer` users (8 files under `src/ui`) for regressions."
Out of scope: "Rail design, widths, tooltip style or any other SIM-086 behaviour change."
Spec/decisions: no conflict found (CLAUDE.md R4: stay inside the ticket).

Root cause confirmed: `src/app/globals.css:194-197` `.state-layer > * { position: relative; z-index: 1; }` is
unlayered, so it beats Tailwind v4 utilities (`@layer utilities`). In `src/ui/AppShellView.tsx:86` the link has
`state-layer`; its direct children are the `md:rail:sr-only` label (line 110), the `absolute` tooltip (line 113-117,
`data-slot="nav-tooltip"`) and the `absolute` `nav-indicator` (line 93-97). All become `position: relative` and stay in
the flex row, pushing the icon out of the 64 px link.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test reproduces the bug, fails on `main`, passes after | Vitest `src/lib/color/tokens.test.ts › state layer child rule sits in a cascade layer` (fails before: `.state-layer > *` is top-level) plus the scripted Playwright check recorded in impl-log (run on the stashed pre-fix CSS = fail, post-fix = pass) |
| 2 | Collapsed rail: icon inside and centred, label sr-only, tooltip absolute, indicator on left edge | Scripted check at 1267x893, `<html data-nav="collapsed">`, built CSS: icon box centre within 1 px of link centre and `left >= 0`; label computed `position: absolute` and width/height 1px; tooltip computed `position: absolute`, `opacity: 0`, left of tooltip >= link right edge; `nav-indicator` computed `position: absolute`, left == link left |
| 3 | Other `state-layer` controls look and behave as before | Reviewer reads the 8 users (Button, Chip, HelpFab, TabBar, MapItemCard, EditorViews, RoomMapSection, AppShellView): direct children of those with no position utility still get `relative; z-index: 1` (rule kept, only layered); root `.state-layer` rule and `::after` rules untouched. Scripted check also asserts a plain `Button`-like child span keeps `position: relative` and `z-index: 1` |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
In production (v0.2.7+), collapse the sidebar and check the rail at about 1267 px: icons centred, "Home" tooltip appears
only on hover/focus. Also confirm the expanded sidebar and mobile bottom bar look unchanged.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/globals.css` | Wrap only the `.state-layer > *` rule (lines 194-197) in `@layer components { ... }` with a one-line comment why (unlayered CSS beats utilities) | The fix | No |
| `src/lib/color/tokens.test.ts` | Add the guard test next to the `globals.css` tests (~line 214) | Regression test (source-level) | No |

No product component change is needed (`AppShellView.tsx` stays as is). The one-off Playwright script lives in the
scratchpad, not in the repo; its output is pasted into impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| FIRST: scripted Playwright check (one-off, not committed; result in impl-log) | Bug reproduction on built CSS: render `AppShellView` with `renderToStaticMarkup`, wrap in `<html data-nav="collapsed">` with `.next/static/chunks/*.css` inlined, Chromium 1267x893, measure nav link children via `getBoundingClientRect` / `getComputedStyle`. Run once against pre-fix CSS (must fail: icon x < 0, label/tooltip `relative`), once after (must pass). Also run once with `data-nav="expanded"` and with a 400 px viewport (mobile bar) to show no change |
| `src/lib/color/tokens.test.ts › state layer child rule sits in a cascade layer` | Source guard: the `.state-layer > *` rule in `globals.css` is inside an `@layer components { }` block (regex: the rule is preceded by an open `@layer components {` and not top-level), and that `.state-layer:not(:disabled):hover::after` is still present (existing test) |

Pure-logic edge cases: none (CSS only; domain focus items not applicable).

## Approach
1. Reproduce first: `pnpm build`, write the scratchpad Playwright script, run it on current CSS, record the failing numbers.
2. Edit `globals.css`: `@layer components { .state-layer > * { position: relative; z-index: 1; } }`. Tailwind v4 emits
   `@layer components` below `@layer utilities`, so `absolute`, `sr-only` and `z-20` utilities win, while unpositioned
   children keep `relative; z-index: 1` (above the `::after` overlay, which has `z-index: 0`).
3. Add the Vitest guard (fails before, passes after).
4. `pnpm build`, rerun the script (collapsed, expanded, mobile), record results in impl-log; run all checks.
Rules: R4 (only these two files); R5 (green checks, test added); no stack change.

## Specialist input used
None (fast lane: Size XS, Gate none, no consult files).

## Assumptions
- Layered rule does not need `!important` or a selector change; the implementer confirms against the built CSS that
  the layer order is `theme, base, components, utilities` (check the first `@layer` line of the built CSS).
- Latent adjacent issue, deliberately not fixed here: the root `.state-layer { position: relative }` (line 174) is also
  unlayered and so overrides `absolute` on the element itself. `src/ui/mapItems/MapItemCard.tsx:63` has
  `state-layer absolute bottom-1 right-1` and so computes `relative` (offset by 4 px instead of pinned bottom-right).
  Layering that rule would change its look, which the ticket forbids ("look and behave as before"), so it goes to
  follow-ups for Ming (proposed: a new BUG for MapItemCard). The implementer should note it in impl-log.
- Hotspots: `globals.css` and `tokens.test.ts` may be touched by other open tickets; none known to be IN_PROGRESS for the state-layer block. A rebase conflict is unlikely.

## Blocking questions
None.

## Split proposal
None.
