## Attempt 1 — 2026-12-29

Slice 1 of plan.md: the sheet, the match, Hold to play, the dev demo and the single file. Slice 2 (SIM-294.1) is not
in it; its seams are: `TugPlayApi`, one `send()` in `play-flow.ts`, the start body built once, the `newId` option,
`busyUntil` already gating Pay.

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/{runner,input,hold-pref}.ts` + tests | plan: clock driver, merged input, remembered Hold to play |
| `src/ui/tug/{play-flow,useTug,TugHost,TugChoose,TugMatch,TugStage,member-figure,TugResult,announce}.ts(x)` + tests | plan: the sheet |
| `src/ui/copy/tug.ts` | plan: `tugSheetCopy`; also `tugDemoCopy`, because the copy guard refuses literals in the demo page |
| `src/lib/icons.ts` | plan: `back_hand`, `bedtime`, `touch_app` |
| `src/app/dev/tug/{page,TugDemo,demo-server,match-stats}` + tests | plan: demo |
| `scripts/tug-demo.mjs`, `scripts/tug-demo/{main.tsx,assets.d.ts,html.mjs,html.test.ts}` | plan: single file |
| `package.json`, `README.md` | plan: `demo:tug` script, two lines |
| `work/tickets/SIM-294/screenshots/*` | UI PR rule |

### Out-of-plan files
- `src/app/globals.css` — two variants, `squat` (height up to 600 px) and `narrow` (width up to 359 px). Without them
  the button covered the rope track on small phones; the token guard refuses arbitrary media queries in components.
- `src/lib/sprites/tug.ts` — `TUG_ROPE_COLOURS`: the token guard allows art colours only under `lib/sprites`.
- `src/ui/tug/tug-fixtures.ts` — shared made-up state for the view and flow tests.

### Choices not in the plan
- Both sides move up to 18 px with the rope (not with reduced motion), so a pull can be seen in the scene.
- Result words and buttons sit in the footer and the result body keeps the match's rows, so the sheet does not jump when
  the match ends.
- The demo opens its sheet on **Play**, not on load: opening on load moved focus without a tap, which Chromium logs as a
  console error in a sandboxed iframe.
- `open()` takes an optional opponent to preselect (the demo passes the cat). `preselect` keeps the last choice while
  it is open, else the highest open one.
- Closing a result is ignored for the same 1 s as its buttons (close button and scrim too).

### Tests added / changed
- `lib/tug/runner.test.ts` (seeded live match against `tugReplay`: 5 opponents x 2 modes x 50 seeds, irregular gaps and
  stalls; both winners occur; bots; bounds), `input.test.ts`, `hold-pref.test.ts`.
- `ui/tug/{play-flow,announce,TugChoose,TugMatch,TugResult,member-figure}.test.*`.
- `app/dev/tug/{page,demo-server,match-stats}.test.*`, `scripts/tug-demo/html.test.ts`.

The agreement test can fail (runner broken on purpose, then restored):
- record `t + 1` instead of `t`: `Tests  23 failed | 8 passed (31)`, first failure
  `live match equals tugReplay: cat, tap mode, 50 seeds`.
- play a tick before it has passed: `Tests  5 failed | 26 passed (31)`, among them
  `never sent too early at zero latency`.

### Checks (actual output summary, final code)
- format:check: `All matched files use the correct format.` exit 0
- typecheck: `✓ Types generated successfully` exit 0
- check:layers: `check-layers: 2911 files, no violations`
- test: `Test Files  1135 passed | 1 skipped (1136)`, `Tests  12397 passed | 7 skipped (12404)`
- build: `✓ Compiled successfully`, exit 0
- check:dev-bundle: `check-dev-bundle: no dev-token strings in .next/static`
- test:db: not run, `src/server` is untouched.

The first full `pnpm test` failed 4 tests (token guard and copy guard) that the targeted runs did not include; fixed
before the runs above.

### Demo evidence
- `pnpm demo:tug`: `/home/user/simap/.cache/tug-demo.html (1032 KB)`, not committed. The icon font request answered 200
  with the three new names.
- Played with Playwright (Chromium) from `file://` with the context offline: all five opponents in both modes, by touch
  at 390 x 844 and by keyboard at 1280 x 800 (deviceScaleFactor 2). The scripted player reacts to a warning at once and
  won all 20; a player who does nothing lost. Logged in every run: `{"requests":[],"errors":[]}`.
- `<iframe sandbox="allow-scripts">` (origin `null`, `localStorage` throws `SecurityError`): a full match,
  `{"requests":[],"errors":[]}`.
- After 30 fast taps and a 2 s press: scale 1, scroll 0, empty selection.
- Held Space with repeats: 1 brace, 0 pulls. Held Enter: 1 pull. 5 x Space, mouse, Enter: 5 pulls. Space on the result
  does nothing.
- Reduced motion: no scale, no slide, no leg step, no animation. Announced: "Get ready", "Go. 15 seconds.", each warning,
  "You won! +100 cookies".
- Small screens (375x667, 360x640, 320x568, 844x390): the whole match is above the footer. In landscape the heading,
  time bar and labels are hidden and the scene is half size.
- `/dev/tug` under `next dev`: Space and a tap each moved the marker by 22, Hold to play survived a reload, no console
  error. The server was stopped.

### Not verified
- No real device and no iOS Safari: double-tap zoom, long-press callout and the feel are for Ming's try (OQ-383).
- Screen reader timing (plan default 5).

### Follow-ups (noticed, not done)
- Name `pnpm demo:tug` in the CLAUDE.md command list.
- The SIM-291 win and lose frames draw their rope starting at rope height on the left edge, so the slack rope of a result
  has a hump between the two sides. A frame whose rope lies on the floor at the left edge would remove it.
- The member is about half as tall as the opponents, so the rope slopes down to their hands.
- SIM-294.1: until it lands, a second Escape can close the dialog by itself while the match goes on unseen (plan).

### Scope self-check
- Could the diff be smaller? no: what is added beyond the plan is listed above, each for a fault seen on screen or a repo
  guard.
- Diff size: 40 files changed, 3230 insertions(+), 1 deletion(-) (without `work/`)

## Attempt 2 (rework of review attempt 1) — 2026-12-29

### Files touched
- `src/ui/tug/play-flow.ts`, `tug-fixtures.ts`: required because of issue 1. `TugGame.beaten` is fixed at Pay from the ladder.
- `src/ui/tug/TugMatch.tsx`: required because of issue 1 (`TugHeading` says "Pays nothing", also used by the result) and issue 3 (countdown on an opaque dark plate at the top left of the stage, over the member's side).
- `src/ui/tug/TugResult.tsx`: required because of issues 1 and 4 (the focused heading is described by the line under it).
- `src/ui/tug/announce.ts`: required because of issue 4. The live region is empty for a result and a failure.
- `src/ui/tug/TugChoose.tsx`: required because of issue 2 (reason line, focus on the first choice) and issue 5 (focus back on Pay with the refusal).
- `src/ui/copy/tug.ts`: required because of issues 1 and 2 (`paysNone`, `allBeaten`).
- `src/app/dev/tug/demo-server.ts`: required because of issue 1 (a beaten opponent is not paid) and to show issue 2: new demo state `?state=beaten`. `page.tsx` and `README.md` list it.
- Screenshots: `countdown-390.png` and `match.gif` replaced; added `countdown-1280`, `state-ladder-match-*`, `state-ladder-result-*`, `state-beaten-*` (390 and 1280).
- Wording of the all-five line (coordinator, before the re-review): it now says another match costs the fee (from `TUG_FEE`) and pays nothing; `state-beaten-*` screenshots replaced.

### Tests added
`play-flow` (beaten fixed at Pay), `TugMatch` (heading, countdown plate), `TugResult` (heading while checking and won, description of the h3), `TugChoose` (all five beaten), `demo-server` (ladder cat pays nothing, `beaten` state). `announce` adjusted: nothing said for a result.

### Check results (real output)
- `format:check`: "All matched files use the correct format." exit 0
- `check:layers`: "check-layers: 2911 files, no violations" exit 0
- `typecheck`: exit 0
- `test`: "Test Files 1135 passed | 1 skipped (1136)", "Tests 12405 passed | 7 skipped (12412)" exit 0
- `build`: "Compiled successfully in 2.5s" exit 0
- `check:dev-bundle`: "no dev-token strings in .next/static" exit 0
- `demo:tug`: `.cache/tug-demo.html` (1033 KB)
- `test:db`: not run, `src/server` untouched.

### Playwright (demo file from file://, offline, 390 and 1280 px)
- Ladder cat: match and result say "Pays nothing"; result line "No cookies: you already beat the sleepy cat this week."
- Result: live region empty, focus on the h3, `aria-describedby` resolves to the line under it. No screen reader was run.
- All five beaten: the reason shows, focus on the first radio, Space chooses it and turns Pay on.
- Refused start by keyboard, twice: focus is on Pay again.
- Countdown: the plate ends left of the opponent's box and above the rope at that box; looked at cat, dragon (390, 320x568) and elephant (844x390).
- No requests, no console errors.

### Out-of-plan files
None. `?state=beaten` is a small addition to the plan's demo states.

### Follow-ups
Unchanged: the slack-rope hump and the rope slope (need the SIM-291 art, Ming decides); the review's three nits (844x390 result footer, Space after the result, Enter in Hold mode).

### Scope self-check
Only the five listed issues. No change to rules, timing, difficulty or `src/server`. No new dependency.
- Could the diff be smaller? No.
- Diff size (code, tests and README): +141 / -38 lines.
