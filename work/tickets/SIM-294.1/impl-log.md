## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/ui/tug/play-api.ts` + test | plan: `TugPlayApi` over `apiFetch`, 10 s per try |
| `src/ui/tug/result-sender.ts` + test | plan: module-level sender of results (AC1, 4) |
| `src/ui/tug/play-flow.ts` + test | plan: start re-send, leave, sender, busy countdown, drop |
| `src/ui/tug/useTug.ts` | plan: `owner` and `sender`, new actions, timer phases, key capture, `beforeunload` |
| `src/ui/tug/TugHost.tsx` | plan: question, scrim rule, forced close |
| `src/ui/tug/TugLeave.tsx` + test | plan: the question |
| `src/ui/tug/refusals.ts` + test | plan: code to words |
| `src/ui/tug/{TugChoose,TugResult}.tsx` + tests | plan: new states, Try again, Reload, Close while sending |
| `src/ui/tug/announce.ts` + test | plan: new states |
| `src/ui/copy/tug.ts` | plan: new words, demo "Connection" |
| `src/ui/gaming/LotteryDialog.tsx` | plan: optional `onForcedClose` |
| `src/ui/gaming/dialog-close.ts` + test | plan: the native `close` handler |
| `src/app/dev/tug/{demo-server.ts,demo-server.test.ts,TugDemo.tsx,page.tsx}`, `README.md` | plan: demo network states |
| `work/tickets/SIM-294.1/screenshots/*` | UI PR rule (390 and 1280 px) |

`tug-fixtures.ts` (in the plan) needed no change. No file outside the plan. No change under `src/server`, `src/app/api`
or `src/lib`.

### Choices where the plan was silent
- In `sending`, "Play again" is shown off until a try has failed and is then removed, so the longer words fit; "Done"
  reads "Close".
- Space is captured after the match only until the 1 s guard ends (before: for all of `sending`), so it can press
  "Close" later.
- A busy member counts down at least 1 s whenever `payBlock` would block, so a block is always read again.
- A start that is confirmed while the question is up keeps the question up, with the match's words.

### Tests added / changed
- New: `play-api`, `result-sender` (fake timers), `refusals`, `TugLeave`, `dialog-close`.
- Added cases: `play-flow` (lost start, late start, leaving, reopened while sending, busy), `TugChoose`, `TugResult`,
  `announce`, `demo-server`.
- Changed expectations, because the behaviour changed as planned: a result `unavailable` is now retried (flow test uses
  `play_closed`); "We could not send the result" is now "We could not confirm the result."; demo `failed` answers 409.
- `LotteryDialog` without the new prop: the existing tests pass, but none of them fires a native `close` event. The
  proof for that path is `dialog-close.test.ts` (no handler: `onClose`, no `showModal`).

### Checks (actual output summary, final code)
- format:check: `All matched files use the correct format.` exit 0
- typecheck: exit 0
- check:layers: exit 0
- test: `Test Files  1160 passed | 1 skipped (1161)`, `Tests  12703 passed | 7 skipped (12710)`
- build: `Compiled successfully`, exit 0
- check:dev-bundle: `no dev-token strings in .next/static`, exit 0
- demo:tug: `.cache/tug-demo.html (1046 KB)`
- test:db: not run, `src/server` is untouched.

### Playwright (demo file from `file://`, context offline, deviceScaleFactor 2)
Touch at 390 x 844 and keyboard at 1280 x 800, mostly on Playwright's fake clock. Across the main run:
`{"requests":[],"errors":[]}`.
- Lost start answer: "We could not confirm the start", then the match starts.
- Lost result answer: "No answer yet", then the server's result.
- Result never answered: closed, reopened (still sending, no choose list), after 2 minutes "We could not confirm the
  result."
- Keyboard: Escape asks, a second Escape keeps playing; three and six in a row without a click leave the sheet open
  (Chromium force-closed it, the `close` events were counted, and it was opened again). Space and Enter on the question
  keep playing; close asks; Shift+Tab and Enter on "Leave" closes.
- Touch: a press beside the sheet does nothing; X on the question keeps playing; "Leave" closes.
- Machine busy, "Last match not over" (countdown, then Pay), late start, "Old version" with Reload (the page reloaded).
- A reload during a match raised the browser's `beforeunload` prompt.
- Question at 320 x 568 and 844 x 390: both buttons in view.

### Not verified
- No real device, no iOS Safari, no Android Back button, no screen reader.
- The real server and `apiFetch` with a real token: nothing opens the sheet in the app yet (SIM-295).
- The "stuck" start ("Try again: you pay only once.") was not seen in a browser: no demo state loses all four answers.
  Flow and view tests cover it.
- The `online` and visible-page triggers only in unit tests.
- xì dách, SiLoteri and pet battle dialogs were not opened in a browser.

### Seen on screen, left as is
- At 320 x 568 the question covers the rope track under the scene; at 844 x 390 it covers most of the scene. The match
  goes on behind it, as planned.
- After a forced close the sheet's opening animation plays again.
- A late start shows only the title bar and the words (the plan: no scene without a match).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- While paying and in the first moments of sending, keyboard focus falls to the page body (as before this ticket).

### Scope self-check
- Could the diff be smaller? No: every change maps to a plan row.
- Diff size: see the commit; about 560 lines of product code, the rest tests.

## Attempt 2 (rework of review attempt 1) — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/ui/tug/TugResult.tsx` | Issue 1: the footer's height is a minimum (`min-h-(--tug-footer)`, `tight:min-h-0`) |
| `src/ui/copy/tug.ts`, `src/ui/tug/TugLeave.tsx` + test | nit: "Stop trying?" offers "Keep trying" |
| `src/ui/tug/play-flow.ts` + test | nit: `pay()` does nothing while the sender holds an unsent result of this owner |
| `work/tickets/SIM-294.1/screenshots/unconfirmed-result-360.png` | asked by the review (360 x 640) |

The third nit (a held Space or Enter answers the question) is left: it fails to the safe side. "What is spoken" needed
no other change: the question is read from its own title, text and focused button.

### Checks (actual output summary, final code)
- format:check: exit 0; typecheck: exit 0; check:layers: `2959 files, no violations`
- test: first run beside the three checks above had one timeout, `runner.test.ts > cat, hold mode, 50 seeds` (5 s limit;
  the file is not touched here). Run again alone: `Test Files  1160 passed | 1 skipped (1161)`,
  `Tests  12704 passed | 7 skipped (12711)`.
- build: exit 0; check:dev-bundle: exit 0; demo:tug rebuilt (1046 KB)

### Playwright
- Measured the real sheet over a scripted API (temporary bundle in `.cache/`, removed): 13 states (checking, sending
  again, three results, unconfirmed, late start, six refused results) at 320x568, 360x560, 360x640, 375x553, 375x667,
  390x844, 844x390 and 1280x800, 104 in all. No text overlaps a button or the rope track, and every button is in view.
- No jump between match and result at 390x844. One case moves 1 px up and grows 2 px: 375x667, unconfirmed.
- Where the words make the footer higher, the sheet's body gets shorter and the rope track under the scene is scrolled
  partly or wholly out of view: up to 48 px (360x640, unconfirmed), 24 px at 320x568, 360x560, 375x553 and 844x390.
  Nothing is drawn over it.
- The earlier Playwright run again on the rebuilt demo: "Keep trying" shows and has the focus; no request, no error.
- Screenshots: the older ones differ from a new run only in the match's timing (scene and time bar), so they are kept.

### Out-of-plan files
None.
