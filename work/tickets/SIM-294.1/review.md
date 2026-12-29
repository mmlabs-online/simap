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
