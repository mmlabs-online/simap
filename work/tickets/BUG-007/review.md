# Review — BUG-007

## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- format:check, typecheck, check:layers: exit 0.
- test: Test Files 451 passed | 1 skipped; Tests 4482 passed | 7 skipped (matches impl-log).
- build: exit 0. Built CSS has `@layer components{.state-layer>*{z-index:1;position:relative}` at offset 12167, before `@layer utilities{` at 12229, so utilities win.

### Acceptance criteria
1. Regression test: `src/lib/color/tokens.test.ts > globals.css > state layer child rule sits in a cascade layer`. On `origin/main` globals.css has no `@layer components` (count 0), so the regex cannot match and the test fails there. impl-log also records 1 failed before the fix. Met. The Playwright before/after numbers in impl-log are the implementer's own scripted check (not re-run; markup was hand-copied, not `renderToStaticMarkup`). This is acceptable because the CSS cascade logic is confirmed in the built CSS.
2. Collapsed rail behaviour: the root cause is removed (layer order verified above). Impl-log reports icon centred, label/tooltip/indicator `absolute`. Met on the evidence given; Ming confirms in production.
3. Other `state-layer` users: the rule is kept as-is, only layered. Plain children keep `relative; z-index: 1` (impl-log check). Met.
4. Checks: green.

### Scope and rules
- Changed files in src: `src/app/globals.css`, `src/lib/color/tokens.test.ts`. Both are in the plan, no High path touched, no out-of-plan files. R4, R5 OK.

### Findings
- No blockers.
- Nit: the expanded sidebar icon moves 40 px to 24 px because the indicator no longer takes row space. This is the intended layout, but Ming should look at it.

### Ming verification after merge
Collapse the sidebar at about 1267 px in production: icons centred, "Home" tooltip only on hover/focus. Check the expanded sidebar (icon x shifts to the intended padding) and the mobile bottom bar.

### Follow-ups
- New BUG: root `.state-layer { position: relative }` is unlayered and overrides `absolute` on `src/ui/mapItems/MapItemCard.tsx:63` (Ming already decided: separate bug).
