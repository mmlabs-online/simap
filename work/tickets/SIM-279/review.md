## Attempt 1 — 2026-12-29
Verdict: PASS

The code and the table are correct. The second sentence of the reading in impl-log.md is not supported by the table: correct it before it goes in the PR body (Issue 1).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2910 files
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2760 files, no violations
- `pnpm test` — exit 0, 1084 files passed, 1 skipped; 11864 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, no database change)
- `pnpm xidach:sim` — run twice, exit 0, 15 s and 16 s, identical output, same table as impl-log.md

### Independent verification (reviewer's own scripts, outside the repo)
- Hand value, `draw` and `stand` against a separately written oracle: all 2,652 ordered two-card and all 132,600 ordered three-card hands, plus 300,000 random hands each of four and five cards. 0 mismatches.
- `compareHands` and `settle` (result, multiplier, delta, no `-0`): every disjoint pair of two-card hands plus 1,500,000 random pairs of 2 to 5 cards. 3,124,350 settlements, 0 mismatches.
- Exact enumeration of the simulated game, without the ticket's code: the simulated cells agree with the exact values within sampling error. Exact fixed-against-fixed cells: 16/17 +2.73, 16/18 +1.25, 16/19 -4.81, 17/18 +0.46, 17/19 -3.72, 18/19 -2.10, equal numbers 0.00. Exact counting row: -4.33, -2.08, -2.16, -7.61, reader -0.14.

### Acceptance criteria
- [x] Ace 1, 10 or 11 with 2 or 3 cards, 1 with 4 or 5 — evidence: `rules.test.ts` › "ace by hand size" (23 cases), independent check above
- [x] Ranking, every pair of kinds in both directions, ties move nothing — evidence: `rules.test.ts` › "ranking matrix" (25 ordered pairs, higher/lower/equal points, unequal ngũ linh and quắc ties)
- [x] 1 × with points, 2 × with ngũ linh, xì dách, xì bàng, both directions — evidence: the same matrix asserts result, multiplier and delta; independent check above
- [x] Under 16 cannot stand; five cards, over 21 or special cannot draw — evidence: `rules.test.ts` › "allowedActions"; independent check above
- [x] Timeout rule is a pure function of hand and deck — evidence: `rules.ts` `playTimeout`; `rules.test.ts` › "playTimeout" (inputs unchanged, repeat equal, consecutive cards)
- [x] Seeded simulation, average per bet for several strategies — evidence: two identical runs above, `scripts/xidach-sim.test.ts`. The PR is not open yet, so the orchestrator must put the table in its body.

### Issues
#### Issue 1 — 🟡 should-fix (text only, before the PR is opened) — simulation reading
- **Where**: `work/tickets/SIM-279/impl-log.md`, "Reading (for the PR body)", second sentence
- **Expected**: statements that follow from the table.
- **Actual**: the first sentence and the overall conclusion (no built-in banker advantage) are supported. The second is not:
  - "worth 1.7% to 8.0%" is the banker's whole result in the count-reading column, not what seeing the counts adds. Against the best fixed banker number in the same row it adds about 0.2, 1.3, 2.8 and 3.2 points (players standing at 16, 17, 18, 19). For example, against "stand at 19" a banker at 16 already has +4.86.
  - "nothing against the counting player" is wrong: the result is about zero, but the best fixed number loses about 2%, so seeing the counts recovers about 2 points.
  - The counting player in that column plays its answer to a banker standing at 16, not to a count-reading banker. With the exact best answer the banker gets -0.56%, not -0.16%. The printed limits do not say this.
- **Fix instruction**: replace the reading with: "Being the banker is not an advantage in itself: when both sides stand at the same number the result is zero within the interval, and against a player who counts the cards and knows the banker's number, a banker with a fixed number loses 2.1% to 7.7% per bet. A banker who also adapts to how many cards the player holds is ahead by 1.7% to 8.0% against fixed-number players, of which 0.2 to 3.2 points come from seeing the counts, and is about even with the counting player (-0.16% ± 0.22%). That player is not tuned against a count-reading banker; the reviewer's exact calculation for one that is gives the banker -0.56%." No code change needed.

### Rules (CLAUDE.md)
No violations found. R1: `rules.ts` has no imports and `check:layers` passes. R4: src, scripts and `package.json` changes are exactly the five planned files. R5: tests present. No High path touched.

### Blockers from review agents
None

### Nits (do not block)
- 💭 `scripts/xidach-sim.mjs` `main()`: `--rounds` is not validated, so `--rounds abc` or `--rounds 0` prints a table of NaN.
- 💭 The "Limits" line could also say that the counting player uses its stand-at-16 answer in the count-reading column.

### Follow-ups (out of scope)
- List `pnpm xidach:sim` in `CLAUDE.md` → Commands (already in impl-log.md).
- The branch also carries `work/` files of the batch and of SIM-280 to SIM-284 and SIM-288. Not reviewed here; the orchestrator decides whether they belong in this PR.
