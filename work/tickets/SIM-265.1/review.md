## Attempt 1 — 2026-12-23
Verdict: REWORK

Two wiring faults that the unit tests cannot see: the key handler loses the modifier and repeat flags, and the late
short-screen edit does not do what it says. Both fixes were tried in a throwaway copy and work.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2847 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2701 files, no violations
- `pnpm test`: exit 0, 1060 files passed, 1 skipped; 11494 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: not run (CI-only; the diff changes no server code or SQL)

### Acceptance criteria
- [x] 1. Match sheet contents and **Give up** with a confirmation — evidence: `MatchView.test.tsx`, `Hearts.test.tsx`,
  `phase.test.ts`, `play-flow.test.ts` pass; the browser probe and the screenshots show every item.
- [x] 2. Result, cookies, return after a reload — evidence: `ResultView.test.tsx`, `sheet.test.ts` pass; probe: all outcomes
  from both sides, reload mid-round, with a move chosen, and after the end.
- [ ] 3. Keys, announcements, icon and word, 390 px, reduced motion — FAILED, see Issues 1 and 2. The announcements, the icons
  and words, and reduced motion are met.

### Browser probe (Chromium, `next dev`, Strict Mode)
Real `usePetBattle`, `PetBattleHost` and `createBattleApi` on a fake server built from the real `match.ts` and `view.ts`.
- Moves: an answer held into round 2, a lost answer, a dropped request, a hung request, a refusal (404, `already_picked`,
  `round_closed`) and a move already stored on the server. No move went to a wrong round, re-sends carried the same move, and
  the server's move was shown.
- Give up: keys work beside the question; Escape closes only the question; a lost answer is sent again; a match decided first
  shows the win.
- Focus stayed inside the dialog in every state sampled. No round start or result was announced twice.
- Hidden match: a press beside the sheet is ignored, the result opens once and stays closed.
- Client `Date.now` at 0 and the server 90 minutes ahead: the countdown is right.
- SIM-265 issue 5: the sheet closes, one cancel is sent, and a new challenge works.
- SiLoteri card and panel with the changed `useServerNow` and a new clock every 3.3 s: steady one-second steps, one
  "Draw in 1 minute." cue, no page error.
- "Ready" shows only while choosing; the opponent's move shows only for resolved rounds.
- Text contrast at least 4.5:1 in both themes (unavailable moves not counted). All controls at least 44 px. No animation with
  reduced motion.
- Production build: `/dev/pet-battle` answers 404 and the build output has no demo code.

### Issues
#### Issue 1 — 🔴 blocker — correctness
- **Where**: `src/ui/pet-battle/PetBattleHost.tsx:105`
- **Expected**: `moveForKey` ignores a repeated key and Ctrl, Alt and Meta (plan, Tests to write; `keys.ts:23`).
- **Actual**: `{ ...e.nativeEvent }` copies own properties only. `repeat`, `ctrlKey`, `altKey`, `metaKey` and `isComposing` are
  getters on the prototype, so they are always undefined. In the browser, Alt+1 sent Attack. Holding 1 sent Attack in
  round 1 and again in round 2; holding 2 during "Get ready" chose Guard as the round opened. A choice is final and
  cookies are at stake.
- **Fix instruction**: pass the event itself: `moveForKey(e.nativeEvent)`. Add a test that goes through a real event object whose
  flags are prototype getters (for example a small class with getters), so that a spread fails it. With this change in the
  copy, Alt+1, Meta+2 and Ctrl+3 sent nothing and a held key sent one move.

#### Issue 2 — 🟡 should-fix — layout, out-of-plan file
- **Where**: `src/app/globals.css:26-27`; `src/ui/gaming/LotteryDialog.tsx:82,91`
- **Expected**: the footer scrolls with the body only under 480 px of height (plan, Approach 8); the moves stay pinned on
  phones.
- **Actual**: `short` already exists at `globals.css:43` (720 px, SIM-086, used by `AppShellView.tsx:115`) and the later
  definition wins. The built CSS has `@media (max-height:720px)` for the dialog, so the whole sheet scrolls on small phones and
  on a 1280x720 screen. At 390x667 the reveal scrolls by 97 px and cuts off the moves and **Give up**; at 360x640
  **Give up** is cut off while choosing. If the order changed, the nav rail would break instead.
- **Fix instruction**: delete the new variant and its comment, and use the existing `tight:` variant (480 px,
  `globals.css:46`) for the three classes in `LotteryDialog.tsx`. `globals.css` then leaves the diff. In the copy this kept the moves
  and **Give up** visible in every state at 390x667 and 360x640, and 844x390 still scrolled as a whole. Correct the impl-log
  entry and re-check at 390x667.

### Rules (CLAUDE.md)
- R4: the out-of-plan change to `globals.css` is not justified, because `tight` already does this (Issue 2).
- `PastRounds.tsx` and `round-text.ts` are not in the plan; impl-log justifies them (shared by both views and the
  announcements). Accepted.
- Size: +1107 / -58 non-test lines against 650 to 750 planned. Accepted: every part serves a planned item, and the plan explains
  why the match and its result stay together.

### Blockers from review agents
None (no trigger matches the changed paths).

### Ming verification after merge
The three steps of the plan (a full match with two members, one on a phone; a reload during a round; one give-up).

### Nits (do not block)
- When every try to send a move fails until the round ends, "Your choice" turns into "No move" with no reason given
  (`play-flow.ts:95-101`). The "Couldn't send your move" note would explain it.
- Escape while "Giving up…" is shown hides the sheet. The request goes on, so nothing is lost.
- The demo's win and loss show 2 hearts on both sides, which a real win cannot.

### Follow-ups (out of scope)
- `LotteryDialog` is now a shared shell under a lottery name (also in impl-log).

## Attempt 2 — 2026-12-23
Verdict: PASS

Reviewed: `git diff HEAD~1 HEAD` (c7d86bde) and the whole diff against `origin/main`.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2702 files, no violations
- `pnpm test`: exit 0, 1061 files passed, 1 skipped; 11507 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0; the build output has no demo code
- `pnpm test:db`: not run (CI-only; the diff changes no server code or SQL)

### Acceptance criteria
- [x] 1. Match sheet contents and **Give up** with a confirmation — evidence: as in attempt 1; all scenarios rerun.
- [x] 2. Result, cookies, return after a reload — evidence: as in attempt 1; six outcomes from both sides and the reloads rerun.
- [x] 3. Keys, announcements, icon and word, 390 px, reduced motion — evidence: `keys.test.ts`, `MoveButtons.test.tsx`,
  `announce.test.ts`, `MatchView.test.tsx` pass; probe below.

### Issues of attempt 1
- [x] Issue 1: `moveForKeyDown` passes the browser's event on (`src/lib/pet-battle/keys.ts:34`), with a test on prototype
  getters. Alt+1, Meta+2 and Ctrl+3 send nothing.
- [x] Issue 2: `LotteryDialog.tsx` uses `tight:`, and `globals.css` is out of the diff. The moves and the give-up controls
  are inside the sheet in every state sampled at 390x720, 390x667, 360x640 and 1280x720. 844x390 scrolls as a whole. No scrolling at
  390x844.
- [x] Nits: the unsent note, Escape while giving up, the demo's hearts.

### Browser probe (Chromium, `next dev`, real key events, real hooks on a fake server)
- 1, 2, Enter and Space, each held from "Get ready" into round 1 and from a reveal into round 2: nothing sent. A new press
  after release sends one move. Held on into round 3, it sends nothing more.
- One press of each key, a mouse press, `element.click()` and a click event with no key event each choose once.
- Enter held on **Give up** never confirms.
- All tries dropped: "Couldn't send your move in time." shows from about 0.1 s after the deadline until the next round opens. When the
  server did record the move, the note never showed.
- Escape during "Giving up…" keeps the sheet; after a failure it closes the question.
- Rerun with the same good result: late, lost, dropped, hung and refused answers, a stale read, a give-up that races the round or
  the end, a hidden match, polling only, a wrong client clock, SIM-265 issue 5. No announcement was repeated and no page error
  occurred.
- Not tried: Firefox, a real screen reader.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. No out-of-plan product file except `PastRounds.tsx`, `round-text.ts` and `MoveButtons.test.tsx`, which
impl-log justifies.

### Blockers from review agents
None (no trigger matches the changed paths).

### Ming verification after merge
The three steps of the plan (a full match with two members, one on a phone; a reload during a round; one give-up).

### Nits (do not block)
- `MatchView.tsx:86-87`: the comment "A note belongs to its round" now sits above `recorded`; it describes `noteShown`.

### Follow-ups (out of scope)
- At 360x640 the outcome line of the reveal needs a scroll (also in impl-log).
- `LotteryDialog` is a shared shell under a lottery name.
