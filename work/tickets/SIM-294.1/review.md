## Attempt 1 — 2026-12-29
Verdict: REWORK

One blocker, a one-line layout fix (Issue 1). The money, sender and leave-question logic held in every check below.

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0
- lint / typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` exit 0
- test: `pnpm test` — `Test Files 1160 passed | 1 skipped (1161)`, `Tests 12703 passed | 7 skipped (12710)`; same as impl-log
- build: `pnpm build` — exit 0; `pnpm check:dev-bundle` exit 0
- `pnpm demo:tug` — exit 0
- `pnpm test:db` — not run (CI-only; `src/server` is untouched)

Own checks, from scratch scripts outside the repo:
- **Simulation**: 360 simulated sessions of the real flow and sender over a fake of `plays.ts` (stores the play by request id,
  replays with `tugReplay`, applies `sentTooEarly`). Requests or answers were lost at random, hung for more than 10 s, or
  answered 429 / 500 / 502 / 503 / unreadable 200 after the write, with random close, reopen, leave, drop and "Try again".
  About 5,000 starts, 4,700 paid, 2,200 re-sent. No request id or play id ever had two bodies; never two tries at once; no
  match whose result was being sent was closed by a new start; no choose list while a job waited; no job pending for ever.
  Every result shown matched the server's replay, and no input was refused.
- **Browser (Chromium)**: the demo page over the real `createApiFetch` and `createTugPlayApi`, with a scripted server.
- **Shared dialog**: `next dev` of this branch and of origin/main side by side.

### Acceptance criteria
- [x] Same input for up to 2 minutes, server's result shown — evidence: `result-sender.test.ts`; browser: 16 tries with one body,
  waits 1, 2, 4, 8, 10 s, last try at the deadline, then "could not confirm" and no further call. A server clock months away and
  a device clock set to 2031 mid-match changed nothing.
- [x] Lost start re-sent with the same request id, paid once — evidence: `play-flow.test.ts` (lost start); browser: 5 starts, 1
  body, 50 cookies taken. The server looks up the request id before every check that can refuse an active member
  (`plays.ts:146-148`).
- [x] Leaving asks and names the fee; Escape twice does not close — evidence: 12 quick Escapes without a click, and Escape held:
  the sheet is open each time and the match goes on. "Leave" does nothing for 1 s and then sends nothing.
- [x] No new start while a result is being sent, also after closing — evidence: simulation; browser: closed, reopened, still sending.
- [ ] Every refusal has fitting words; `tug_rules_changed` offers a reload — FAILED on small phones, see Issue 1. The words
  themselves are right: all 23 start codes and 9 result codes were opened in the browser, and none says something false about
  the fee.

### Issues
#### Issue 1 — 🔴 blocker — UI: the sentence about the fee is cut off on small phones
- **Where**: `src/ui/tug/TugResult.tsx`, `TugResultFooter`, the outer `div` with `h-(--tug-footer) … tight:h-auto`
- **Expected**: after 2 minutes without an answer the member can read "If it did not reach us, the match did not count and the
  fee is not returned. Check your cookie history." The plan (step 9) asks for a look at 320x568.
- **Actual**: the footer has a fixed height and the new words are longer than it. The text runs under "Play again" by 35 px at
  320x568, 36 px at 360x560, 28 px at 360x640 and 10 px at 375x553; the heading runs up over the rope track. At 360x640 "Check
  your cookie history." is hidden completely, and at 320x568 also most of "the fee is not returned". `member_deactivated` is
  13 px over at 320x568. 375x667, 390x664, 390x844, 844x390 and desktop are fine.
- **Fix instruction**: make the height a minimum: `min-h-(--tug-footer)` instead of `h-(--tug-footer)`, and `tight:min-h-0`
  instead of `tight:h-auto`. Tried in the browser as inline styles: 8 px of space above "Play again" at 320x568, 360x640 and
  375x553, both buttons in view, the sheet's height unchanged at six sizes. Check 320x568 and 360x640 again with
  `unconfirmed`, and add a 360x640 screenshot.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` green. R4: every changed file is in the plan, no High path. R7: the client relies on it
correctly (a 401/403 on a first try is a refusal, because nothing was written). D36: words are in `src/ui/copy/tug.ts`.

### What was looked at closely
- **Codes against `plays.ts`**: a 429 comes from the gate before any write, so on a first try it is a plain refusal; after a lost
  try it keeps the start unconfirmed. 5xx and an unreadable 2xx count as "maybe paid". `play_closed` cannot hide a stored win:
  won and lost are answered first (`plays.ts:281`).
- **Sender**: 20 `online` and visible events during a hanging try made no second call; every `online` and `beforeunload` listener
  was removed at the end. A finished job shows once, and "Done" or "Play again" clears it.
- **Late answers**: leaving an unconfirmed start stops its re-sends, and nothing opens afterwards.
- **Match ending under the question**: the question goes, the result is sent once; Enter, Space and four Escapes in the next
  second do nothing.
- **LotteryDialog**: 9 sheets (SiLoteri 2, xì dách 4, pet battle 3) with Escape, two, four, Escape after a click, scrim and the
  X: 54 of 54 the same as origin/main in open state, focus and event counts.
- **"Stuck" start**: seen at 390, 320x568, 844x390 and 1280. "Try again" has the focus, and pressing it starts the match with one fee.
- **Question**: both buttons in view at ten sizes. The orange start warning has a contrast of 5.9:1.
- **Match (SIM-294)**: still agrees with `tugReplay`; a real-time win in the demo: 34 pulls, won in 4.0 s.

### What a player would notice
- A dropped connection costs nothing but a wait: the match starts or the result arrives by itself, and the fee is taken once.
- Pressing Escape repeatedly flips between the question and the match; it never ends the match.
- If the very first answer hangs, the sheet says "Starting…" for up to 10 s and the X does nothing (as planned).
- On a small phone, the advice after a result that could not be confirmed is partly hidden (Issue 1).

### Blockers from review agents
None.

### Nits (do not block)
- Holding Space to pull, pressing Escape and then releasing Space answers the question with "Keep playing", so it vanishes
  unread; the same with Enter held, also on the X. It fails to the safe side. Fix if cheap: in `TugLeave`, ignore a key press
  that did not start on the button.
- An unconfirmed start asks "Stop trying?" but offers "Keep playing" and "Leave". "Keep trying" would fit.
- `pay()` does not look at the sender. Two sheets of one member open at once in one tab could start a second match while the
  first result is being sent (shown with two flows; not reachable today, as there is one modal sheet). `if
  (o.sender.job(o.owner)) return;` in `pay()` closes it.

### Follow-ups (out of scope)
- SIM-295: mount one `TugHost` only, and give it a `key` of `owner`, since `useTug` reads its options once.
- SIM-295: check Android Back, iOS Safari and a screen reader on real devices; not tested here.
- Keyboard focus falls to the page body while starting and while sending (as before this ticket).

## Attempt 2 — 2026-12-29
Verdict: PASS

Reviewed at a720b346. The blocker of attempt 1 is closed, and the two nits that were taken are right.

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0
- lint / typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` exit 0
- test: `pnpm test` — first run 1 failed, 12703 passed: a 5 s timeout in `src/app/api/routes-guarded.test.ts` (not in this diff)
  while the build and my browser runs used the same 4 cores. Second run of the whole suite with nothing beside it: exit 0,
  `Test Files 1160 passed | 1 skipped (1161)`, `Tests 12704 passed | 7 skipped (12711)`.
- build: `pnpm build` exit 0; `pnpm check:dev-bundle` exit 0; `pnpm demo:tug` exit 0
- `pnpm test:db` — not run (CI-only; `src/server` is untouched)

### Acceptance criteria
- [x] Same input for up to 2 minutes, server's result shown — unchanged since attempt 1.
- [x] Lost start re-sent with the same request id, paid once — run again in the browser through "Keep trying" and "Try again": 5
  starts, 1 body, one fee.
- [x] Leaving asks and names the fee; Escape twice does not close — unchanged; only a label differs.
- [x] No new start while a result is being sent, also after closing — now also from a second sheet (`play-flow.test.ts`, "starts
  nothing from a second sheet").
- [x] Every refusal has fitting words; `tug_rules_changed` offers a reload — Issue 1 closed, see below.

### Issue 1 of attempt 1: closed
The code before and after the rework, compared in Chromium: 11 states (checking, sending again, three results, six failures) at 12
sizes, 132 pairs.
- **Small phones**: the unconfirmed text now ends 8 px above "Play again" at 320x568, 360x560, 360x640 and 375x553 (before: 35, 36,
  28 and 10 px under it). At 360x740, a size not measured in attempt 1, it was 19 px under and is now clear too.
  `member_deactivated` at 320x568 went from 13 px under to 8 px above. Every sentence can be read and both buttons are in view.
- **Larger screens**: 390x844, 844x390, 768x1024 and 1280x800 are pixel for pixel the same in all states. At 375x667, 390x664 and
  412x732 only "unconfirmed" changed, by 2 to 8 px.
- **SIM-294's own results** (checking, won, won without cookies, lost): the same except at 320x568, 360x560, 360x640 and 375x553,
  where lost or won without cookies gained up to 11 px of room for their words. The sheet itself keeps its size.

### The two changes beside it
- **"Keep trying"**: shown only for an unconfirmed start, has the focus and returns to the stuck or retrying start.
- **`pay()`**: it returns only while this owner's job has no outcome. A settled result does not block (tested), another owner's
  job is not looked up, and a re-send goes through `retry()` or `tick()`, never through `pay()`. It runs before a request id is made.

### Rope track under the footer on small phones: acceptable
The match is over, so the track carries no choice any more, the scene above shows who pulled whom, and the body can still be
scrolled to it by touch. The words about the fee matter more there. It is more than impl-log says: with "unconfirmed" the
track is wholly out of view at 320x568, 360x560 and 360x640, and at the first two the bottom of the scene is cut as well.
Nothing is drawn over anything.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. All changed files are in the plan.

### Blockers from review agents
None.

### Nits (do not block)
- `pay()` returns without a word. Only a second open sheet could show that, and there is none today.
- From attempt 1, left as is: releasing a held Space or Enter answers the question with "Keep playing". It fails to the safe side.

### Follow-ups (out of scope)
- **`src/lib/tug/runner.test.ts` can fail CI on a slow or busy runner** (it came with SIM-294, #618). Its "50 seeds" cases took 2 to
  3 s of the 5 s limit in the full suite here, with nothing beside it. With 12 busy processes on 4 cores, 6 of 10 timed out at
  about 6 to 10 s. CI runs `pnpm test` as a step of its own, so it should normally pass, but a runner about twice as slow would
  not. The limit is the only thing that failed, never a comparison. Smallest fix: a timeout of its own on that `it.each`, `},
  30_000)`; the 50 seeds stay.
- `src/app/api/routes-guarded.test.ts` has the same weakness under load; it failed once here.
- The SIM-295 notes of attempt 1 still stand.
