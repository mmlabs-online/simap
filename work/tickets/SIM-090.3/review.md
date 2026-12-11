Verdict: PASS

## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2151 files, no violations".
- `pnpm test`: exit 0, "Test Files 842 passed | 1 skipped (843); Tests 8671 passed | 7 skipped (8678)". This matches impl-log exactly.
- `pnpm build`: exit 0.
- `pnpm test:db`: CI only. No DB or server change in this ticket.

### Acceptance criteria
- [x] A seated character in the front view plays the 2-frame seated wave for about 1.2 s, then returns to its normal seated pose, and every viewer sees the same phase. Evidence: `wave.test.ts` covers "turns a seated front pose (sit or type) into the seated wave and keeps blink" and "after 1.2 s a seated pose is returned unchanged, typing frame included". `idle.test.ts` covers desk_chair and chair seats facing s, which show sitwave.s.0 at 0 ms and sitwave.s.1 at 300 ms, then sit/type at 1200 ms. `depth.test.ts` covers the remote sitting rest facing s. The phase still comes from `wavesFrom`, which is unchanged, and its tests are green. `wave.ts:31-39` holds the gate.
- [x] Back-view seats show the badge only, and this choice is stated in the plan, the spec and the decision log. Evidence: plan "Decision taken by this plan"; `docs/spec-v1.md` PRE-11 AC 2 and VIS-02 amended, plus a §12 change-log row; `work/decisions.md` D193. D193 is still free on origin/main. Tests: `wave.test.ts` "seated poses facing n, e or w keep the base pose"; `placement.test.ts` chair.office at 180 keeps `sit.n`; `idle.test.ts` covers n and e seats.
- [x] Standing behaviour from SIM-090.2 is unchanged. Walking characters and looks without the seated art show the badge only. Evidence: the standing branch of `wavingPose` does the same as before. `wave.test.ts` covers "returns the base pose for walk and trans…" and "gates standing and seated waves separately by their own art". `character.test.ts` checks that `hasWave(…, "sitwave")` is false for a wardrobe top, a hand item and an empty or undefined manifest, and that the default argument still means the standing wave. The SIM-090.2 tests for the desk-only seat, standing rest and own walking character still pass.
- [x] Reduced motion shows frame 0 still, with no alternation. Evidence: `wave.test.ts` "reduced seated wave is sitwave frame 0 at 0, 1200 and 4999 ms". `placement.test.ts` checks that the static layer draws sitwave.s.0 with `headY` unchanged.
- [x] The frames are original art, packed into the atlas with keys registered, and the sprite and pose tests are updated. Evidence: the grids are shifted copies of the hand-written SIM-090.2 grids in `scripts/sprites/metrocity.mjs:306-321`. The 4 keys are in `keys.json` and the atlas has 422 frames. In `committed-atlas.test.ts`, "every pre-SIM-090.3 frame is unchanged" passes against a 418-frame fixture, and the sitwave frames match `sit.s` in size, anchor and head, with pixels changed only inside SIT_WAVE_RECT. `metrocity.test.ts` checks that the sit cells keep identical steps through the `seatedSteps` refactor. The registry, contact-sheet and golden snapshot are updated; the snapshot diff only adds `sitwave` lines. I looked at the D138 crop `contact-sim-090-3.png`: the arm reads clearly for all 6 hair styles and the hand stays clear of the head. Ming's approval of the sheet is still pending; see below.

Ming verification after merge (carry into the PR):
- D138 sheet review of `work/tickets/SIM-090.3/contact-sim-090-3.png`. Ming should also confirm "badge only" for back and side seats.
- Feel check on the deployed app. Use a real front-facing desk seat (Standard plus one other desk type) at 1x, 2x and minimum zoom to confirm the desk never hides the raised hand. Also check on a device with reduced motion turned on.

### Issues
None blocking.

#### Issue 1 — 🟡 should-fix — verification gap (accepted, moved to Ming)
- **Where**: plan.md, AC 1 and AC 2 "Local run", and Approach step 2 "Desk check".
- **Expected**: a two-browser local run and a desk-overlap check at 1x, 2x and minimum zoom, recorded in impl-log.
- **Actual**: not done because no browser was available (impl-log Follow-ups). The logic is fully covered by unit tests. Only the visual occlusion at the desk is unverified.
- **Fix instruction**: no code change. List it under "Ming verification" in the PR body. If Ming finds the desk covering the hand, open a follow-up to hand-tune `SIT_WAVE_GRIDS` as plan Approach 2 describes.

### Rules (CLAUDE.md)
No violations found. R1: all logic is in `src/lib/sprites/**`, and check-layers is clean. R2, R3, R6 and R7: not touched. R4: every changed file is in the plan's file list. The two deviations are justified in impl-log:
- the head-attach test covers only `sitwave.s.0`, and `s.1` shares the same head through the sitwave frame test;
- the placement test uses `chair.office` at rotation 0 as the front seat.

R5: new logic has tests.

### Blockers from review agents
None. No review-trigger paths were changed.

### Nits (do not block)
- The branch is several commits behind origin/main (SIM-119.1, SIM-203). Rebase before the PR, and if another ticket takes D193 first, bump the number in the spec and decisions.
- The test name "sitwave pose resolves … head at the sit.s head spot" uses a hand-written manifest head `[8, 4]`. The real head equality is covered in `committed-atlas.test.ts`.
- `docs/spec-v1.md` VIS-02 line 2211 is now longer than the wrap width of the surrounding lines.

### Follow-ups (out of scope)
- Back-view (`n`) seated wave art, only if Ming asks after the D138 review (D193).
- Seated wave art for wardrobe tops and hand items. Members wearing a top currently see the badge only.
