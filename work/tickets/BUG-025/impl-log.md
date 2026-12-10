## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| src/ui/checkin/WhosHere.tsx | li becomes the full-width card, Thanks inside it, nowrap seat code, "Checked-in" chip replaced by dot + sr-only text, "Self" dropped |
| src/ui/checkin/WhosHere.test.tsx | New regression block "WhosHere layout (BUG-025)"; adjusted the card test, the "Self" assertion and the "w-full" assertion for moved markup |
| docs/spec-v1.md | Online-tab card line amended (source only for third-party, dot + sr-only marker, Thanks inside card) |

### Tests added / changed
- WhosHere.test.tsx › WhosHere layout (BUG-025): 4 tests (card/thanks inside li, seat code nowrap, no chip/Self but Third-party, present marker with sr-only text). Written first: against the old WhosHere.tsx (stashed) the file shows 6 failed | 9 passed (the 4 new plus 2 adjusted); on the fix 15 passed.
- Adjusted: "each row is a card", "one button per row" (Self removed), "without thank ... flex-1".

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: no violations
- format:check: all matched files use the correct format
- test: after the fix, WhosHere.test.tsx 15 passed; the full run had 1 failure (a bug in my own new test, fixed), 8329 others passed; full suite not re-run after that fix
- build: exit 0

### Out-of-plan files
None. presence.ts unchanged.

### Follow-ups (noticed, not done)
- Screenshot at ~300 px (plan AC 6) NOT taken: needs an authenticated dev server and browser. Ming/reviewer to check visually. Nothing saved in the scratchpad.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +90 / -35 lines

## Attempt 2 — 2026-12-10 (REWORK: review attempt 1)

### Files touched
| File | Required because |
|---|---|
| docs/spec-v1.md | Issue 2 nit: the amended Online-tab line rewrapped to at most 120 columns (max 117 in the amended lines) |
| src/ui/checkin/WhosHere.tsx | Screenshot showed the meta line clipped ("Third-..."): `truncate` removed from the meta line so it wraps; "Third-party" kept in a `whitespace-nowrap` span |

### Screenshot (Issue 1)
- `/tmp/claude-0/s/972799141425/scratchpad/online-300.png` (300 px container, DPR 1, Chromium, built app CSS, WhosHere rendered with react-dom/server, throwaway scripts in the scratchpad only).
- Rows: thankable member, third-party at THEATER-07, not on the map, long name + third-party + not on the map, plain row.
- Before the fix: the meta line was clipped with an ellipsis ("THEATER-07 · 09:05 · Third-…", "… · N…"), hiding "Third-party" and "Not on the map".
- After the fix: all rows are the same width; the meta wraps to a second line at spaces; seat code and "Third-party" never break; long names truncate with an ellipsis. No clipping of the source or not-on-map text.
- Caveats: the Material Symbols font is not available offline, so the Thanks icon is blank (its 44 px button still takes space); the pixel heads are empty circles (atlas null). Layout, wrapping and truncation are what was checked.

### Checks
- format:check: all matched files use the correct format
- typecheck: exit 0; check:layers: 2082 files, no violations
- vitest src/ui/checkin: 25 files, 212 tests passed

### Out-of-plan files
None.

### Scope self-check
Fixes only the two review items (and the visible clipping the screenshot found).
