## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2753 files, no violations
- `pnpm test` — exit 0, 1081 files passed / 1 skipped, 11765 tests passed / 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI only; no server or database change)

### Acceptance criteria
- [x] At least three styles, easy to tell apart, no repeat in a row — evidence: `attack-style.test.ts`; own run on 4000 random UUIDs x 10 rounds: no repeat, shares 33.0 / 33.4 / 33.6%; browser, step by step at zoom 2 (small/small, small/large, large/small, large/large) and at 390 px zoom 1.
- [x] Same style after reload, late or elsewhere; tells nothing early — evidence: `attackStyle(battleId, no)` has no move input and is only computed once the phase is `reveal`; `useArenaScene.test.ts`; two separate browser contexts, one reading 600 ms late, gave pixel-identical arenas at steps 8, 10 and 12.
- [x] The pets touch at the hit in every pairing, both sides, no face hidden — evidence: own temporary scan of 21 x 21 pets (19 bundled, 2 made-up uploads), all styles, both sides, tie, wing frames, steps 4-13: always 1 px overlap at the hit, never more in any step, always inside the bounds. Browser: contact visible at 1250 ms and both faces free at that step. See Issue 1 for the step after it.
- [x] Loser thrown and stays inside; tie; missed choice; both missed — evidence: `arena-painters.test.ts`; browser `guard-guard`, `none-attack`, `none-none`; deciding hit in `map-play`: hit, throw, back in place, lies down with the result.
- [x] Hearts, "-1" and board readable, change at the hit, over before the next round — evidence: browser log, hearts and board change between step 9 and step 10; at rest from 1750 ms; top row, zoom 0.4, 1, 3; reads 600, 1300 and 1800 ms late.
- [x] No injury, at most 3 flashes a second, reduced motion still — evidence: one spark, steps 10 and 11 only; browser with reduced motion: steps 4-14 look the same, no spark, no "-1".
- [x] Repaint cap — evidence: "at most 13 repaints in a reveal"; it counts key changes, which is stricter than the old set of keys.

### Issues
#### Issue 1 — 🟡 should-fix, does not block (follow-up) — readability
- **Where**: `src/lib/sprites/arena-painters.ts` (`THROWN`, `placePets` lift cap) with the "-1" of `ArenaBoard.tsx`
- **Expected**: the thrown pet's face stays visible at the default phone zoom.
- **Actual**: at zoom 1 with a large loser, step 11 (1375-1500 ms) lifts the head behind the "-1" pill. The pill covers the eyes of chibi_girl and magician for 125 ms. Before this ticket the pill covered only the hat or hair, so this is new. Steps 10, 12 and 13 leave the face visible; at zoom 2 and 3 it only touches the hat.
- **Why it is not a failure**: criterion 3 is about the hit (step 10), where both faces are free; criterion 5 asks for a readable "-1", which it is.
- **Fix instruction**: limit the lift of a thrown pet whose visible height is above 32 px to 4 px (measured on the screenshots: magician has about 4 px, chibi_girl about 5 px before the pill reaches the face). Attackers, ties and small pets stay as they are. Below zoom 1 the pill is larger than the head anyway, as before.

### Deviations
1. Inverted spark: accepted. It can be told apart from the hands on ties and large pairs.
2. `SPARK_ASIDE`: accepted. It stays behind both pets; at least 38 px of the burst are visible at the hit in all pairs scanned.
3. Test window of rounds 1-9: accepted and confirmed. With plain `fnv1a` 0% of 4000 ids show three styles in 9 rounds, but 100% do in 10, so the plan's window could not catch the fault. The new test is stricter.

### Other points checked
- **Pixel reads**: each frame is read once (6 reads for cat_black against magician), none at rest or with reduced motion. A sheet that arrived during a reveal was measured then and the pets touched. Images key the cache, so a changed sheet is read again. Unreadable pixels fall back to 3/4 of the cell: no error, but in 376 of 441 pairs the pets then stop short, and in others overlap by up to 5 px (accepted by the plan).
- **Frame key**: covers hands, both poses, turn and wings; order and spark change only on steps that also change a pose. Atlas or stage changes repaint through the layer's effect.
- **Layering**: `baseY` and kind are unchanged for all arena painters, so people behind sort before and people in front after (code and existing depth tests; no person was walked past the arena in the browser).
- **Tests**: changed as the plan lists. Two small losses, see Nits.

### Rules (CLAUDE.md)
No violations found. All changed files are in the plan.

### Blockers from review agents
None

### Nits (do not block)
- No test checks any more that the shadow follows the body in x, or that a flier keeps its 6 px hover during a reveal.
- "touch for every pair" covers only bundled pets. A Butterfly against a 5-row upload shares 2-3 rows, not 4; they still touch.
- `placePets` handles a lying pet, but no reveal has a loser yet (`arenaScene` sets the result after it), so that branch is only a safeguard.
- `docs/spec-v1.md`: the edited GAM-11 lines are not re-wrapped.

### Ming verification after merge
- One match on a real phone: the three styles are easy to tell apart and no frames are dropped (with the open part of M-266).

### Follow-ups (out of scope)
- Issue 1, if not fixed before the merge.
- At zoom 0.4 name tags cover much of the arena (existing).

## After review — 2026-12-23
Verdict: PASS

Short confirmation of the fix for Issue 1 (commit `2af30d34`) and of the merge of `origin/main` (`8d42566d`).

- **Diff**: only the limit suggested in Issue 1 (a pet that lost the round and is over 32 px high is lifted at most 4 px), its test, the two tests lost in the nits, new GIFs and the impl-log.
- **New test**: with the limit removed in a separate copy it fails ("expected 10 to be 4"); the other 30 tests of the file pass.
- **Browser**, 390 px, zoom 1, headbutt, steps 10-13: the eyes of chibi_girl and magician are free in every frame, as losers on the left and on the right. The "-1" touches only hat or hair. The throw still reads as up and back: the pet leaves its shadow at step 11 and is furthest back at step 12.
- **Merge**: no source file of this ticket changed in it, and the diff against `origin/main` holds only this ticket's files, with the GAM-11 text intact.
- **Checks**: `pnpm typecheck` exit 0; `pnpm test` exit 0, 1082 files passed / 1 skipped, 11776 tests passed / 7 skipped. format:check, check:layers and build were not run again by the reviewer.

Issue 1 is closed; no open issues.
