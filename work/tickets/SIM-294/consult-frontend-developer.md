## SIM-294 frontend consult

### Findings
- **Replay reads press or release from list position** (`src/lib/tug/match.ts:153`), while `tugStep` ignores a repeated state (`:78`). The browser must record only state changes.
- Several events per tick replay correctly (`match.ts:130-134,153`). Entries must be 0-299 and at most 1000.
- The server refuses a send before `startedAt + 3000 + endTick*50` (`src/lib/tug/play.ts:24-26`).
- `GET /api/tug/me` returns only `busyUntil`, no play id or seed (`play.ts:84-95`), so a found open play cannot be resumed.
- A repeated `requestId` returns the first play and seed (`src/server/tug/plays.ts:146-148`).
- `LotteryDialog` can be closed natively by a second Escape or close request (`src/ui/gaming/LotteryDialog.tsx:63-67`). If `onClose` only opens a "Leave?" question, the dialog stays closed while the match runs.
- Dev pages 404 unless `NODE_ENV === "development"` (`src/app/dev/xidach/sheets/page.tsx:11-15`), so there is no hosted demo.
- Vitest runs in `node`, with no jsdom or testing-library (`vitest.config.ts:16`).

### Recommendations

**1. Loop (AC2, AC3)**
- Pure `src/lib/tug/runner.ts` with `press(down, at)` and `advance(now)`; `t0` = start answer received + 3000 ms, on the `performance.now` base.
- An event's tick is `floor((event.timeStamp - t0)/50)`, never below the next unplayed tick or the previous event's tick. Before `t0` counts as tick 0; 300 or more is dropped.
- Play tick `t` only once `now >= t0 + (t+1)*50`. Record its transitions as they are fed to `tugStep`; stop at a winner, and stop accepting at 1000.
- This also guarantees the send is never "too early".
- For instant feedback, draw a preview `tugStep(committed, pending)`. Never commit it or show its winner.
- Drive `advance` from a timer (about 25-50 ms) and from rAF; rAF draws. rAF stops in a hidden tab, while a throttled timer still finishes the match and sends it. Catch-up is at most 300 steps.
- Write rope position through a ref, not React state each frame. Positive `pos` moves towards the member, on the left. Cue and pose come from `tugCue`/`tugPose` at `match.tick`; `win`/`lose` are the opponent's.

**2. Input (AC2, AC5, AC7)**
- `down` = any of {Space, pointer ids} is held; emit only when that changes.
- Window keydown/keyup on `code === "Space"`: `preventDefault` both and ignore `repeat`. No `onClick` for pointer or Space.
- Treat a `click` with `detail === 0` as a tap for assistive technology, and block repeated Enter so holding it cannot auto-tap.
- Button: `pointerdown` + `setPointerCapture`; release on `pointerup`, `pointercancel`, `lostpointercapture`. Release everything on `blur`, hidden, `pagehide` and when "Leave?" opens. In Hold to play that release braces.
- CSS: `touch-action: none` on the button and match area; `user-select: none`, `-webkit-touch-callout: none` and `preventDefault` on `contextmenu` (long press is the brace). Set `overscroll-behavior: none` during a match to stop pull-to-refresh. Do not change the viewport meta.
- Put the button in the dialog footer, outside the scrolling body, and focus it at countdown, not the X.
- A button held through the countdown counts as pressed at tick 0.
- Hold to play lives in `localStorage` (try/catch), and is fixed from Pay until the send ends.

**3. States (AC1, AC3, AC4)**
`choosing → paying → countdown → playing → sending/retrying → result | refused | unfinished`
- **Paying:** on a lost answer, retry the same body and `requestId`. If the returned play is not `running`, or too little of `resultUntil` remains, do not count down.
- **Result send:** build the body once. Time out each attempt (about 10 s), back off 1, 2, 4, 8, 10 s, and retry at once on `online` or visible. Deadline = `resultUntil - serverNow` (`src/lib/lottery/clock.ts`).
- Retry network errors, 429 and 5xx. Stop on 404, `play_closed`, 422 (D261), and also 400 and `forbidden`/`member_deactivated`/`org_required`. I would keep retrying `unauthenticated`.
- **Open play on load:** show "a match of yours is on until X" and disable Pay until then.
- **Reload:** persist no play, seed or input. Resuming would contradict GAM-20 *Leaving*.
- **Leaving:** guard countdown and playing with an in-dialog question (match keeps running, focus on "Keep playing") plus `onBeforeUnload` (`src/ui/roomlayout/leave-guard.ts:43`). If the match ends meanwhile, drop the question and send.
- Fix the Escape hole with a small optional `LotteryDialog` change that reopens it.
- Keep the sender in the hook, not the dialog, so closing the sheet while sending does not stop it. Guard unload and links while sending. Never send after an org or account change.

**4. Files**
- `src/lib/tug/{runner,input}.ts`.
- `src/ui/tug/{play-api.ts, play-flow.ts, useTug.ts, TugHost.tsx, TugChoose.tsx, TugMatch.tsx, TugStage.tsx, hold-pref.ts}`.
- Extend `src/ui/copy/tug.ts`.
- Reuse `LotteryDialog`, the result and `Timed` pattern of `createBattleApi` (`src/ui/pet-battle/battle-api.ts:92-120`; `gaming/tug-api.ts` is settings only), `useReducedMotion`, `TUG_SHEET_URL` and `onBeforeUnload`.
- SIM-295 mounts `const tug = useTug(api, …)` and `<TugHost tug={tug} />`, and calls `tug.open({roomId, x, y})`. Do not touch `CheckinPage` or `RoomMap` in SIM-294.
- Likely SIM-286 to 288 edits (inferred from their titles): `src/ui/xidach/**`, `src/lib/xidach/**`, `copy/xidach.ts`, `app/dev/xidach/**`, `CheckinPage.tsx`, `RoomMap.tsx`, points history and Cookie rules, `work/backlog.md`. `LotteryDialog` could overlap.

**Accessibility (AC6):** warnings are always icon plus word. Announce the time once at the start and the result once; the visible countdown is not live. No shake or smoothing under reduced motion.

**5. Demo (`/dev/tug`, OQ-383)**
- Same page gate and page test as xì dách. Real `TugHost` and flow over an in-memory API: random seed, `tugReplay` for the result, all five opponents open after every play, no sign-in and no game fee. `?state=` for beaten, locked, retrying and refused screenshots.
- Inject `newId`. `crypto.randomUUID` does not exist on `http://<LAN-IP>`, and `useXidach` calls it directly (`useXidach.ts:104`).
- Desktop: `pnpm install --frozen-lockfile && pnpm exec next dev`. Phone: same Wi-Fi, `pnpm exec next dev -H 0.0.0.0`, open `http://<LAN-IP>:3000/dev/tug`. Next may block dev assets from a LAN origin unless `allowedDevOrigins` is set (`next.config.ts` has none). Not verified; try it before telling Ming.
- If Ming cannot run it, a standalone private build of the same modules is a possible extra; ask him first.

**6. Tests (no real waiting)**
- Runner: a seeded fuzz over opponents, seeds, both modes, irregular `advance` gaps, stalls and several events per tick. After JSON and `validatePlayResult`, `tugReplay` must equal the live winner, `endTick`, `pos` and every position. `sentTooEarly` is false at zero latency.
- Feed the `TUG_BOTS` inputs (`src/lib/tug/bots.ts`) through the runner as timestamps.
- Input: repeat, two sources, blur while held, pointercancel, 1000 cap.
- Flow with fake clock and API: identical body on retry, each stop code, deadline, same `requestId`, no new start while sending, leave.
- Views with `renderToStaticMarkup`: three rung states, "pays nothing" before Pay, reduced motion, live regions.
- Playwright (390 px, touch): no scroll or zoom after rapid taps and long press, double Escape, screenshots and GIF.

### Risks
- iOS Safari generally ignores `beforeunload`, and back-swipe cannot be guarded, so the fee can be lost unasked.
- A stalled main thread moves input to later ticks. Replay still matches, but the feel can suffer, especially under `next dev` on a phone.
- `performance.now` may pause during device sleep, so a match can outlast the window and get `play_closed`.

### Open questions
1. Can Ming run a local dev server and reach it from his phone?
2. Should warnings also be announced to screen readers? GAM-21 only requires time and result once; I suggest yes, the word only.
3. After leaving, the server marks the play `unfinished` or leaves it `running`, not `lost`. The money is the same; confirm the sheet may still say "the fee is lost".
