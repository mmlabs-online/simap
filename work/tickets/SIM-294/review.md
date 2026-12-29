## Attempt 1 — 2026-12-29
Verdict: REWORK

One blocker, a small one: during and after a match against a beaten opponent the sheet says it pays. The match engine,
input and timing held up under everything tried below.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0
- `pnpm test` — `Test Files 1135 passed | 1 skipped (1136)`, `Tests 12397 passed | 7 skipped (12404)`; same as impl-log
- `pnpm build` — exit 0
- `pnpm check:dev-bundle` — `no dev-token strings in .next/static`
- `pnpm demo:tug` — exit 0, `.cache/tug-demo.html (1032 KB)`
- `pnpm test:db` — not run: `src/server` is untouched

### Acceptance criteria
- [ ] 1 Opponent states; a beaten one says before paying that it pays nothing — the rows and the line above Pay are right
  (`?state=ladder`, `TugChoose.test.tsx`), but the sheet contradicts itself once paid. FAILED, see Issue 1
- [x] 2 Space and button; key repeat is not a tap — played by touch at 390 px (5 opponents) and by keyboard at 1280 px;
  `input.test.ts`, `runner.test.ts`
- [x] 3a The result shown is the server's — DOM log: "Checking the result…" with match poses, the result words and poses
  only 300 ms later, with the answer; `play-flow.test.ts`
- 3b, 4 — slice 2 (SIM-294.1), not judged
- [x] 5 Hold to play — won the monkey by touch in hold mode; the switch survives a reload and "Play again"; `runner.test.ts`
- [x] 6 Reduced motion and announcements — transition 0 s, no slide, no scale, no running animation, no leg step; the live
  region says each text once (see Issue 4 for the focus move on top of it)
- [x] 7 390 px, one thumb — after each touch match: scale 1, scroll 0, empty selection
- [x] 8 One file — every run from `file://` with the context offline: no request, no console error. The sandboxed iframe
  was not repeated; that evidence is impl-log's
- [x] 9 Numbers after each match — seen after every match; `match-stats.test.ts`

### Reviewer's own tests
- **Live match against `tugReplay`**: 20,000 random matches (5 opponents, both modes) with timer gaps from 20 ms to 6 s,
  events delivered late, several in one tick, three input sources, blur, and a press held at Go; 6,259 ended inside a
  catch-up. Winner, end tick and position always equal, the list always valid, never sent too early.
- **Warnings**: 100,000 schedules, no warning cut or covered by another; "Go" announced once. Measured on screen: 700 ms
  of a nominal 700 ms, six times out of six. With five browsers running at once a warning appeared up to about 60 ms late.
- **Press time**: a 40 ms tap made while the main thread was blocked for 400 ms counted as a pull, 4 of 4.
- **Input**: Space released with the mouse still down stays braced; blur, `touchcancel` and lifting release; a finger that
  slides off stays braced; another pointer's cancel changes nothing.
- **Result**: 49 Space presses, then 10 Enter, over and after the result: no new start, no close, one match recorded.
- **Production**: `/dev/tug` is 404 on the built server (200 under `next dev`); no sheet or demo code in `.next/static`;
  only `src/app/dev/tug` imports `TugHost`.
- **Small screens**: 320x568, 375x667 and 844x390 show scene, track, warning and button without scrolling.

### Issues
#### Issue 1 — 🔴 blocker — false statement about the reward
- **Where**: `src/ui/tug/TugMatch.tsx` `TugHeading`, used by `TugMatch` and `TugResult.tsx`
- **Expected**: GAM-20 *Reward*: a beaten opponent pays nothing, and the sheet never says otherwise.
- **Actual**: the heading always shows `copy.pays(play.reward)`. The server returns the opponent's normal reward for a beaten
  one too (`src/server/tug/plays.ts:224`). So after "This match pays nothing." the match shows "Pays 50 cookies" (seen with
  `?state=ladder`, cat), and a won result would show it above "No cookies: you already beat the sleepy cat this week."
- **Fix instruction**: fix at Pay whether the chosen opponent was `beaten` (for example a field on `TugGame`) and show
  "Pays nothing" in the heading of match and result. Add a test for both views. Make the demo's `ladder` server answer
  `rewardPaid: false` for the cat, so this path can be seen; today it pays +50.

#### Issue 2 — 🟡 should-fix — Pay is off without a reason
- **Where**: `src/ui/tug/TugChoose.tsx` `TugChooseFooter`
- **Expected**: when Pay is off, the sheet says why.
- **Actual**: with all five beaten nothing is preselected, so Pay is grey with no reason (rendered: only the how-to line and
  a disabled button). Focus is not moved to the list either, because no radio is checked.
- **Fix instruction**: when `selected` is null and nothing blocks, show a line such as "You beat all five this week. Choose
  one to play for nothing." and focus the first enabled radio. Add a test.

#### Issue 3 — 🟡 should-fix — contrast of the countdown
- **Where**: `src/ui/tug/TugMatch.tsx`, the countdown overlay
- **Expected**: at least 3:1 for large text.
- **Actual**: white on `bg-scrim` (32 %) over the tile is about 2.3:1. "Get ready" also lies across the rope and the
  opponent. The 3-2-1 is shown nowhere else.
- **Fix instruction**: put number and words on an opaque or much darker plate, clear of the rope.

#### Issue 4 — 🟡 should-fix — result probably spoken twice
- **Where**: `src/ui/tug/TugHost.tsx` live region and `TugResultFooter` heading focus
- **Expected**: GAM-21: the result is announced once.
- **Actual**: the assertive live region gets "You won! +100 cookies" and focus moves to a heading with the same words at the
  same moment. Read from the code and the DOM; no screen reader was run.
- **Fix instruction**: keep the focus move, let it carry title and detail (`aria-describedby`), and leave the live region
  empty in the result and failed phases. Adjust `announce.test.ts`.

#### Issue 5 — 🟡 should-fix — focus lost after a refused start
- **Where**: `src/ui/tug/TugChoose.tsx` `TugChooseFooter`
- **Expected**: a keyboard user stays on Pay.
- **Actual**: Pay is disabled while paying, and after the refusal `document.activeElement` is `body` (`?state=refused`).
- **Fix instruction**: focus Pay again when a start comes back refused.

### Look: what a player would notice
- **The hump in the slack rope**: yes, on every win and loss. The rope rises from the floor to chest height in mid-air and
  drops again; on a loss it is a free-standing arch. It comes from the SIM-291 frames, so it does not block this PR, but
  show it to Ming in the PR body and give it a ticket.
- The rope climbs steeply from the small member to the opponent and bends sharply before it. Readable, slightly odd.
- While an opponent naps the rope has the same peak, smaller.
- Good: warnings are clear by word, icon, border and pose; bracing is obvious; the sheet does not jump at the result.

### Rules (CLAUDE.md)
No violations found. High paths: none changed. Out-of-plan files, all justified in impl-log:
- `globals.css`: two variants that produce CSS only where used, and only `src/ui/tug` uses them. No other screen changes.
- `sprites/tug.ts`: one constant, required by the token guard.
- `tug-fixtures.ts`: test data, imported by tests only.

### Blockers from review agents
None. No review trigger matches this diff.

### Nits (do not block)
- 💭 844x390: the result footer is taller than the match's and cuts the rope track in half.
- 💭 Space held on after the result scrolls the page behind the sheet on a low window (46 px at 1280x300): the capture ends
  with the answer. Keeping it through the 1 s guard would help.
- 💭 In Hold to play, a click from Enter or assistive technology is a press and release in one tick: it pulls nothing and
  drops the brace for 0.2 s.

### Follow-ups (out of scope)
- Slack rope: win and lose frames whose rope lies on the floor at the left edge (`sprites:tug`, SIM-291 art).
- Second Escape and the leave question: SIM-294.1.
- Not covered here: real phones, iOS Safari, screen readers. Difficulty and warning time are Ming's to judge (OQ-383).

## Attempt 2 — 2026-12-29
Verdict: PASS

Reviewed `b512f18e` and `115ee2df` on top of attempt 1. All five issues are closed and nothing checked before broke.

### Checks (run by reviewer, final code)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0, `2911 files, no violations`
- `pnpm test` — `Test Files 1135 passed | 1 skipped (1136)`, `Tests 12405 passed | 7 skipped (12412)`
- `pnpm build` — exit 0; `pnpm check:dev-bundle` — `no dev-token strings in .next/static`
- `pnpm demo:tug` — exit 0 (1033 KB)
- `pnpm test:db` — not run: `src/server` is untouched

### Issues of attempt 1
- [x] 1 🔴 False reward — touch match against the beaten cat (`?state=ladder`) and keyboard match against the beaten buffalo
  (`?state=beaten`): the heading said only "Pays nothing" from countdown to result, and the win says "No cookies: you already
  beat …". Open opponents still say "Pays 100/500 cookies". Tests in `play-flow`, `TugMatch`, `TugResult`, `demo-server`.
- [x] 2 Pay off without a reason — "You beat all five this week. Another match costs 50 cookies and pays nothing."; focus is
  on the first radio, an arrow key chooses one and turns Pay on. Fits at 390 px and 320x568.
- [x] 3 Countdown contrast — white on an opaque `#272931` plate, about 14:1, clear of both figures and the rope at 390x844,
  320x568, 844x390 and 1280x800.
- [x] 4 Result spoken twice — the live region is empty for a result and a failure. In Chromium's accessibility tree the focused
  heading is "You won!" with the description "No cookies: …"; a loss is described by "50 cookies spent."
- [x] 5 Focus after a refused start — back on Pay, twice in a row by keyboard.

### Acceptance criteria
- [x] 1 — closed by issues 1 and 2
- [x] 2, 3a, 7, 8, 9 — played again by touch at 390 px and by keyboard at 1280 px (matches listed below);
  scale 1, scroll 0, no selection, no request, no console error, a row after every match
- [x] 5 — not replayed by hand; the code is unchanged since attempt 1 and its tests pass
- [x] 6 — a reduced-motion match was played; each warning is announced once and the result only by its heading
- 3b, 4 — slice 2 (SIM-294.1), not judged

### Regression
- **Rules, timing, difficulty**: no change under `src/lib`, `src/server`, `useTug.ts`, `TugHost.tsx` or `TugStage.tsx` since
  attempt 1. The 20,000-match comparison with `tugReplay` was run again: all equal.
- **Matches played**: by touch the beaten cat and the dragon; by keyboard the beaten buffalo and the buffalo; two left alone
  to lose or fail.
- **Space over the result**: 57 presses, then 8 Enter, in both keyboard matches: one start, one match recorded, sheet still
  on the result with focus on the heading. Tab then reaches "Play again".
- **Production**: `/dev/tug` 404 on the built server; no sheet or demo code in `.next/static`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. No High path changed. No new file outside the plan; `?state=beaten` is a small addition to the demo.

### Blockers from review agents
None. No review trigger matches this diff.

### Nits (do not block)
- 💭 The three nits of attempt 1 stand (844x390 result footer, Space scrolling a low window after the result, Enter in Hold
  to play).

### Follow-ups (out of scope)
- For the PR body: the hump in the slack rope on every result. A player will notice it; it needs new SIM-291 frames, so Ming
  decides.
- Ming before the merge: difficulty, warning time and feel on his phone (OQ-383). Real phones, iOS Safari and screen readers
  are untested.
