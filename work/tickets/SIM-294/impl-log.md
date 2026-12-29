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
