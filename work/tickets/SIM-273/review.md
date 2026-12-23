## Attempt 1 — 2026-12-23
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — pass (2891 files).
- `pnpm typecheck && pnpm check:layers` — pass (2745 files, no violations).
- `pnpm test` — pass: 1077 files passed, 1 skipped; 11712 tests passed, 7 skipped. No timeouts. Matches impl-log.
- `pnpm build` — pass.
- `pnpm test:db` — not run (CI only; no database or server change).

### Acceptance criteria
- [x] Nine pairs and a missed choice, over before the next round — evidence: `arena-painters.test.ts` "who lunges and who recoils in all 16 pairs", "steps: ..."; GIF (sampled frames); browser: last canvas change of the fight at about 1.68 s, "-1" gone at about 1.89 s, next phase at 2.0 s.
- [ ] Hearts above both pets during the whole match, readable at zoom 0.4 to 3 — FAILED for a viewer near an arena in the top rows, see Issue 1. Otherwise met: the hearts change once, at 1.25 to 1.27 s.
- [x] Board without hearts, smaller (92 to 64 px), hides no pet at SIM-266's positions — evidence: `ArenaBoard.test.tsx` "the board has no hearts"; phone table in `arena-board.test.ts` (0 cover, stricter than before).
- [x] Nothing before the round resolves; late viewers see the end state — evidence: browser, real `useRoomBattle` with faked reads (below).
- [x] Reduced motion — evidence: unit tests; browser: new hearts at once, no floating number, one repaint; also when switched on during a reveal.
- [x] Screen readers as today — evidence: SIM-266 announcer and state line tests unchanged; browser: one announcement each for opened, started and result. See the nit on timing.
- [x] Time per frame — the measurement was dropped by Ming (ticket notes). Judged on the repaint cap only: "at most 10 frames in a reveal" passes. Not measured.

Browser probe (`next dev`, Strict Mode, own port, a copy of the tree):
- Reads every 60 ms with round trips of 0 to 520 ms: one hit, hearts never go back.
- Third hit: hearts at 1.26 s; loser lies down, winner line and announcement at 2.02 s. Next challenge and match in the same room animate again.
- Give up at 700 ms: result at once. Round read 1.1 s late: hit still at 1.25 s; 1.6 s late: new hearts at once. Loss by a second missed choice: reveal, then the result.
- Hidden page (emulated visibility, and a frozen page through CDP; a real hidden tab was not tested), unmount and remount with the timer pending, overlay canvas failure: correct, no page errors seen.
- Layout: zoom 0.4, 1 and 3, six arena places, wide and 390 px: no cut text; board, pills and "-1" do not overlap each other. Only the button does (Issue 1).

Tests: the SIM-266 tests the plan lists as unchanged are not in the diff. Changed expectations are as planned and not weaker (the phone table is stricter). 11 of 13 deliberate breakages made a test fail; the two that did not are in Nits.

### Issues
#### Issue 1 — 🟡 should-fix (criterion 2 not met) — layout
- **Where**: `src/lib/sprites/arena-board.ts:51` (`below = over < 0`) and the `lift` at the end of `arenaBoardRect`.
- **Expected**: the arena button stays off the hearts (plan, *Place*: "so the button also stays off the hearts"). The plan's accepted leftover is the button over the *art*, not over the hearts.
- **Actual**: `lift` cannot raise the button past the top of the map. When the pills fit above the arena but the button does not fit above the pills, the button covers them. `arenaButton` returns "battle" as soon as the match is finished, so a member near the arena loses the hearts from the deciding round's reveal to the end of the result. At zoom 1 with the arena on row 1, four of the six hearts and most of the floating "-1" are hidden at the deciding hit. By calculation the button's label also covers part of the pills at phone fit zoom in all six sizes tried (8 x 6 to 20 x 12) on some of rows 0 to 3, up to the full 18 px. The test "the button stays off the hearts" only uses rows where everything fits.
- **Fix instruction**: pass `o.button` to `arenaHeartsPlace`. With a button, put the pills below the arena when `over < BUTTON_H + ARENA_BOARD_GAP`, and place them at `max(BUTTON_H + ARENA_BOARD_GAP, foot bottom + ARENA_BOARD_GAP)`. `RoomMap` already reserves the button's room for the whole match for viewers who can walk, so their hearts do not jump. Tried in a copy: `arena-board.test.ts` stays green, including the phone table, and no overlap is left in the same calculation. On maps zoomed out below fit it adds board overlaps (for example 16 x 10 at 0.4), so keep the pills above when the board would not fit below them. In the phone table, for "near the arena", also assert that the button does not touch the pills. Update the spec sentence "Without room above the arena" to include the button.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `ArenaBoard.tsx` `stateLine`: the hidden text line gives the new HP and "-1" at the start of the reveal, about 1.25 s before the hearts change. That is SIM-266's behaviour and the plan keeps it; it is not a live region.
- 💭 No test fails when `RoomMap` stops passing `reveal` to `ArenaBoard`, or when the timeout in `useHitLanded` is removed. Both work in the browser. A `RoomMap.test.tsx` case with a round just resolved (old hearts expected) would cover the first.
- 💭 Very uneven round trips (over 1 s one way): the reveal can come back for the rest of its time after "Choosing" was shown, with the floating number again for about 0.3 s. Hearts did not go back in the probe.
- 💭 On a 16 x 10 room zoomed out to 0.4 (below its phone fit zoom) the board can overlap the pets or the pills in rows 4 and 5.
- 💭 At zoom 0.4 a seat's name tag and speech bubble can cover the right pet and part of the board (`zoom-0.4.png`); known from the plan.
- Split: not better. The non-test diff is +443 / -145 with demos and docs, and the hearts and the hit share `t0`.

### Follow-ups (out of scope)
- The fighters' sheet says "loses 2 hearts" for a round stored before D247.
- Re-run the 390 px layout check once SIM-272 is merged in.

## Attempt 2 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — pass (2891 files).
- `pnpm typecheck && pnpm check:layers` — pass (2745 files, no violations).
- `pnpm test` — pass: 1077 files passed, 1 skipped; 11716 tests passed, 7 skipped. No timeouts. Matches impl-log.
- `pnpm build` — pass.
- `pnpm test:db` — not run (CI only; no database or server change).

### Acceptance criteria
- [x] Nine pairs and a missed choice — evidence: as attempt 1; short browser re-run gives the same timings.
- [x] Hearts above both pets during the whole match — evidence: Issue 1 fixed. Browser, last hit and result, arena rows 0 to 3, near and far, at zoom 1, 1.1 (390 px), 0.6 (16 x 10, 390 px), 0.4 (24 x 16) and 3: in all 40 cases the button touches no heart, and hearts and board do not move when it appears. By calculation (10 room sizes, every arena position) nothing overlaps at or above phone fit zoom. In the top rows they are below the arena, as D248 allows.
- [x] Board without hearts, smaller, hides no pet at SIM-266's positions — evidence: the phone table, which now also keeps the button off the hearts.
- [x] Nothing before the round resolves; late viewers see the end state — evidence: re-run with repeated, late (1.1 s, 1.6 s) and give-up reads.
- [x] Reduced motion — evidence: re-run, new hearts at once.
- [x] Screen readers as today — evidence: one announcement per event in the re-run.
- [x] Time per frame — measurement dropped by Ming (ticket notes); judged on the repaint cap test only. Not measured.

Rework details:
- `z-30` on pills below the arena: harmless. They take no pointer events, and a click on the button worked in all 20 near cases, also under the "-1". The map's scroll region is `isolate`, so they cannot rise above the lights-off cover, the zoom control or sheets. Seat bubbles have the same z and come later in the page, so they stay on top.
- The stay-above fallback works and is tested.
- Each new test fails when its behaviour is broken: `reveal` not passed, `button` not passed, fallback removed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 Below phone fit zoom, some small rooms (for example 16 x 10 at 0.4, 8 x 6 at 0.8) still have the button over the pills, or the board over pills or a pet. Accepted: the viewer has zoomed out past the fit, there is no better place on so low a map, the button only comes back at the deciding round, and the board then still shows "-1" and the winner.
- 💭 A walking member's speech bubble (`z-20`) can now go under a pill that is below the arena.
- 💭 Still open from attempt 1: the hidden text line is about 1.25 s ahead of the hearts; no test covers the timeout in `useHitLanded`; very uneven round trips can show the end of a reveal again.

### Follow-ups (out of scope)
- Re-run the 390 px layout check once SIM-272 is merged in.
- At small zoom in the top rows the button hides most of the arena, pets included, from the deciding round on (accepted in the plan). Worth a look together with M-266.
