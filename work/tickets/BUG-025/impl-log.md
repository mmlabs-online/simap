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
