## Attempt 1 — 2026-12-23

Scope: acceptance criteria 1 to 3 of SIM-265.1, the approved plan with its defaults, and the two items of the ticket's
Technical notes. Not committed, as instructed.

### SIM-264 and SIM-265 as merged, compared with the plan
- API, `BattleView`, `match.ts`, `rules.ts`: as the plan says.
- The stake views are functions returning `{body, footer}`, so `MatchView` and `ResultView` follow that shape
  (`matchView()`, `resultView()`), not components.
- `mergeAnswer` exists beside `mergeBattle`. Move and give-up answers go through it, only when they are about the
  followed match.
- `FIGHTER_POLL_MS`, `ownPollMs`, `createEndReader` are in `battle-sync.ts`; unchanged.
- `Sheet` had `started`; replaced by `match` and `result`. `EndedReason` lost `finished`.
- `battle-api` moves and give-up had no abort signal; added.

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/{phase,keys,announce}.ts` (new) | AC 1, 2, 3 |
| `src/lib/pet-battle/sheet.ts` | match and result sheets; `resumeIntent` for a running or just-ended match; `endedIntent`; `withoutCancelled` (review issue 5) |
| `src/lib/icons.ts` | `bolt`, `favorite`, `shield`, `swords` |
| `src/ui/pet-battle/play-flow.ts` (new), `battle-api.ts` | choose and give up |
| `src/ui/pet-battle/usePetBattle.ts`, `PetBattleHost.tsx` | wiring, clock, keys, focus, live region |
| `src/ui/pet-battle/{MatchView,ResultView,FighterCard,Hearts,MoveIcon,MoveButtons}.tsx` (new) | AC 1, 2, 3 |
| `src/ui/pet-battle/PastRounds.tsx`, `round-text.ts` (new) | shared by both views and the announcements (not named in the plan) |
| `src/ui/pet-battle/{StakeViews.tsx,battle-fixtures.ts}` | `startedView` removed; fixtures |
| `src/ui/gaming/{LotteryDialog.tsx,useServerNow.ts}` | `onKeyDown`, focusable wrapper, short screens; interval |
| `src/app/globals.css` | `short:` variant (see Out-of-plan files) |
| `src/ui/copy/pet-battle.ts` | `moves`, `match`, `result`, `announce` (D36) |
| `src/app/dev/pet-battle/{page,PetBattleDemo}.tsx` | nine match states |
| `work/tickets/SIM-265.1/screenshots/*` | UI PR rule |

### Tests added / changed
- New: `phase.test.ts`, `keys.test.ts`, `announce.test.ts`, `play-flow.test.ts`, `MatchView.test.tsx`,
  `Hearts.test.tsx`, `ResultView.test.tsx`
- Extended: `sheet.test.ts` (resume, hidden result, *a cancelled challenge closes its match sheet (SIM-265 review,
  issue 5)*), `copy/pet-battle.test.ts`
- Changed expectation: a finished match on the first own read now opens (reload within 10 s, plan assumption 3).

### Checks (actual output summary)
- format:check: exit 0
- typecheck: exit 0
- check:layers: exit 0
- test: 1060 files passed, 1 skipped; 11494 tests passed, 7 skipped
- build: exit 0
- test:db: not run (no server code changed)

### Browser check (Chromium, `next dev`)
A temporary page (removed afterwards) ran the real hooks with `createBattleApi` over `fetch`; Playwright answered
`/api/pet-battles/**` from a fake server built on the real `match.ts` and `view.ts`, with late, lost, hung and refused
answers. Every scenario also checked that no round start or result and no end was said twice, and no page errors.
- Keys 1 to 3 over five rounds, after a press on the title and with a clicked button focused.
- A move answer held until round 2 started; a lost answer re-sent; a hung request aborted after 4 s and re-sent.
- Move refused (404; `round_closed` early and late); poll and signal together, with a stale read.
- Give up: Keep fighting focused, Escape closes only the question, keys work beside it, lost answer while the round
  resolves, round deciding the match before the give-up arrives.
- Reload mid-round (only the current state is said); accepted while waiting.
- Hidden sheet: scrim ignored, result opens once, **Done** stays closed; also found through `/[id]` after it left `/me`.
- Issue 5: the script fails ("Loading battle…") with `withoutCancelled` bypassed and passes with it.
- Demo screenshots: nine states at 1100 px and 390 px (deviceScaleFactor 2, reduced motion at 390 px), all viewed. No
  body scroll at 390x844; moves and Give up fit at 390x667; at 700x390 the sheet scrolls as a whole.
- Fixed after viewing: "Your choice" wrapped (check moved to the corner); chosen border now pixel green.
- Not done: two real members against a database (Ming verification after merge); a real screen reader.

### Differences from the plan
- A match found finished on the page's first own read opens its result (assumption 3).
- Besides `sheetFor`, the pure helpers `endedIntent` and `withoutCancelled` decide what opens and closes.
- `useServerNow` now ties a tick to its clock, so a new read is never shown with an older read's time (this was a
  SIM-265 follow-up; needed so a phase or an announcement is not computed from a stale time).
- `give up`: after five lost answers the question shows "Couldn't give up. Try again.".
- The demo keeps its server time still by re-reading every 100 ms.

### Out-of-plan files
`src/app/globals.css`: one `@custom-variant short`, because `scripts/check-tokens.mjs` (run by `pnpm test`) refuses an
arbitrary media query with a unit in a class name.

### Follow-ups (noticed, not done)
- `LotteryDialog` is now a shared shell under a lottery name and folder.

### Scope self-check
- Could the diff be smaller? No: every part serves a planned item.
- Diff size: +1107 / -58 non-test lines, +781 / -9 test lines (plan estimated 650 to 750 non-test).

## Attempt 2 — 2026-12-23 (rework of review attempt 1)

Corrections to attempt 1: `src/app/globals.css` is no longer changed (there is no out-of-plan file now); the `short:`
variant it added collided with the existing 720 px `short`, so the sheet scrolled on small phones. "Moves and Give up
fit at 390x667" was not true for that build in the reveal.

### Fixes
| Review item | Change |
|---|---|
| Issue 1 | `moveForKeyDown` in `keys.ts` passes React's `nativeEvent` on as it is; the host uses it |
| Issue 2 | `LotteryDialog.tsx` uses the existing `tight:` variant (480 px); the new variant and comment are deleted |
| Nit: unsent move | When every try fails until the round ends, "Couldn't send your move in time." shows at that round's reveal (also the final one); hidden when the server has the move after all |
| Nit: Escape while giving up | Escape does nothing while "Giving up…" shows; the X still closes |
| Nit: demo hearts | Win and loss add a third round; the loser has 0 hearts. `win-*.png`, `lose-*.png` retaken |

### Tests, written first
`keys.test.ts` *moveForKeyDown* with an event whose fields are prototype getters (the wiring was first moved out of the
host unchanged); `play-flow.test.ts` *stops sending once the round is over* (note); `MatchView.test.tsx` *an unsent move
is explained*. Before the fixes: 7 failed, 28 passed in the three files.

### Checks (actual output summary)
- format:check: exit 0
- check:layers: exit 0
- typecheck: exit 0 (after removing `.next/dev`, which still listed the removed harness page)
- test: 1060 files passed, 1 skipped; 11501 tests passed, 7 skipped
- build: exit 0
- test:db: not run (no server code changed)

### Browser check (Chromium, `next dev`, real key events)
- All scenarios of attempt 1 again, plus: holding 2 through "Get ready" sends nothing; Alt+1, Meta+2, Ctrl+3 send
  nothing; a held 1 sends one move and nothing in round 2; the unsent note; Escape while giving up. No failures.
- Reveal, choose, give-up: moves and **Give up** (or **Keep fighting**) fully visible at 390x667, 360x640 and 1280x720;
  844x390 scrolls as a whole. At 360x640 the body scrolls in the reveal and the outcome line is below the fold.

### Held Enter or Space (same defect as Issue 1, added within this attempt)
Confirmed with real key events before the fix: held on a focused move button, Enter chose as round 1 opened and again in
the next round; Space chose on release after the round had opened. `MoveButtons.tsx` now prevents the browser's click
for both keys and chooses on the first keydown only; mouse, touch and screen-reader clicks are unchanged.
`MoveButtons.test.tsx` (new): 4 failed, 2 passed before the fix.
After it, in the browser: held through "Get ready" and across rounds sends nothing more; one Enter, one Space and a
mouse press each choose; all earlier scenarios pass. Firefox and a screen reader were not tried.
Checks rerun: format:check, typecheck, check:layers, build exit 0; test: 1061 files
passed, 1 skipped; 11507 tests passed, 7 skipped.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- At 360x640 the reveal's outcome line needs a scroll (it is still announced).
