# Review — SIM-158

## Attempt 1 — 2026-12-08
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1797 files, no violations".
- `pnpm test` — exit 0; "Test Files 712 passed | 1 skipped (713)", "Tests 7314 passed | 7 skipped (7321)". Matches impl-log.
- `pnpm build` — exit 0 (route table printed, no errors).
- `pnpm test:db` — not run: the diff has no SQL, migration or `src/server/**` change (CI runs it).

### Acceptance criteria
- [ ] AC 1 Audio off on first visit; top-right button turns it on; survives reload; never covers map controls; 44 px —
  partly met: `listen.test.ts` (missing key / throwing storage → off; round trip), `useMusicListening.test.ts`
  (`createListenStore` "first visit is off", "set writes storage ... survives a reload"), `MuteButton.test.tsx`
  (min-h-11/min-w-11), `RoomMap.test.tsx` "renders in the corner wrapper, top-right, apart from the zoom stepper"
  (`RoomMap.tsx:675-690`, stepper stays bottom-3 left-3). FAILED on the "Click to listen" path, see Issue 1.
- [x] AC 2 Two clients within about 1 s, offset from server time, unit-tested — `sync.test.ts` "two clients with
  different perf origins and RTTs land within 1 s of the true offset", "clamps the RTT to [0, 2000]", "never reads the
  client wall clock"; `player.test.ts` "offset computed after the download", "seeks only when drift is over 500 ms,
  and not twice within 3 s". Manual two-device check is in "Ming verification after merge".
- [x] AC 4 Room switch / leaving stops at once; hidden tab keeps playing — `player.test.ts` "dispose pauses, clears the
  source, aborts the fetch and revokes the URL"; dispose is the cleanup of the effect keyed `[api, roomId]`
  (`useMusicListening.ts:87-104`); `useRoomMusic` returns `null` for a snapshot of another room. `room-music-sync.test.ts`
  "a hidden tab makes no fallback poll but the track-end re-read still runs", "becoming visible re-reads once". Grep:
  no `visibilitychange` → `pause` path in `src/ui/music/` (only the re-read listener in `useRoomMusic.ts`). The
  hook-level render test from the plan is replaced by framework-free tests (no jsdom in the repo; impl-log deviation
  accepted, the effect cleanup is two lines of wiring).
- [x] AC 5 Button and now playing line keyboard-operable, labelled, `aria-pressed`, not colour alone —
  `MuteButton.test.tsx` (native `<button type="button">`, aria-pressed false/true, icon `volume_off` vs `volume_up`,
  visible text), `NowPlaying.test.tsx` (role=status, title/artist/playing-paused text, nothing without a track, no
  animation class).
- AC 3 (falloff) moved to SIM-165 by the approved plan split; not reviewed here.

Ming verification after merge (carry to the PR): iOS Safari and desktop Safari first tap after reload starts audio;
two real devices on different networks within about 1 s; 10 MB track on a slow link starts late but in sync;
production CSP shows no `media-src` violation on the check-in view.

### Issues
#### Issue 1 — 🔴 blocker — correctness (AC 1, spec PRE-13 *Listening*)
- **Where**: `src/ui/music/useMusicListening.ts:116-123` (first-gesture listener) together with `:51-63`
  (`toggleListening`) and `:125-133` (`toggle`); `src/ui/music/MuteButton.tsx:33`.
- **Expected**: With listening stored on and no gesture yet (or after `play()` was blocked, status `needs-gesture`), the
  button reads "Click to listen", and clicking it (or pressing Enter/Space on it) starts audio, as the spec says "the
  first click or key on the page starts audio".
- **Actual**: Clicking the "Click to listen" button turns listening OFF. The capture-phase `pointerdown`/`keydown`
  listener on `document` fires first and calls `player.unlock()` + `setUnlocked(true)`; then the button's `click`
  runs `toggle`, whose `on` is still `true`, so `toggleListening` computes `next = false`, writes the key off and calls
  `player.setListening(false)`, which releases the audio. The one control that tells the user to click it does the
  opposite of its label; only a click elsewhere on the page works. Same for keyboard (keydown unlocks, the
  activation click then toggles off).
- **Fix instruction**: Make a click on the mute button while the view is `needs-gesture` start audio and keep
  listening on. For example: (a) in `onFirstGesture` (or its caller) ignore events whose target is inside the mute
  button (e.g. `event.target.closest("[data-music-toggle]")`, with that data attribute on the `<button>` in
  `MuteButton.tsx`), so the button's own click handles it; and (b) give `toggleListening` the current view: when it is
  `needs-gesture`, call `player.unlock()` and `onUnlocked()` only, without writing storage or calling
  `setListening(false)`. Add framework-free tests: `toggleListening` with `view: "needs-gesture"` → calls are
  `["unlock", "unlocked"]` and no `store:false`; `onFirstGesture` does not fire for an event from inside the toggle
  button and still fires for any other target.

### Rules (CLAUDE.md)
No violations found. R1: `src/lib/music/*` pure, `src/ui/music/*` imports only `@/lib/*` and ui (check:layers green).
R3: no config. R4: all changed files are in the plan's file list (the `.test.ts` for `useMusicListening` replaces the
planned `.test.tsx`, logged in impl-log); `work/tickets/SIM-165/ticket.md` is the approved split. No High path changed
(`src/lib/security/headers.ts` matches no High glob; `src/proxy.ts` untouched). R6/R7: client only, existing GET routes.
D36: copy in `src/ui/copy/music.ts`.

### Blockers from review agents
None. (The plan asks the orchestrator to run `security-ai-generated-code-auditor` by hand for the CSP change; the
reviewer saw no issue: `media-src 'self' blob:` is the narrowest form and is pinned by `headers.test.ts` "media-src
allows only 'self' and blob:".)

### Nits (do not block)
- `MuteButton` visible name changes from "Music" to "Click to listen" in `needs-gesture`; the plan text says the name
  is constant "Music". Acceptable since the plan also asks for the visible "Click to listen", but an `aria-label` that
  keeps "Music" stable (with the hint in visible text) would be steadier for screen readers.
- `player.unlock()` on an element with no `src` calls `play()` that always rejects; harmless, but the comment could say
  it exists only to unlock Safari.

### Follow-ups (out of scope)
- From impl-log: next-track prefetch; cross-tab sync of the mute preference; `media-src` assertion in
  `scripts/check-headers.mjs`; a hook-level render test once the repo has jsdom.

### Findings from review agents (added by the orchestrator)
- 🟡 security-review.md (Attempt 1): retry loop when a track cannot be loaded or played (`player.ts` `apply()` restarts the failed track after each `onStale` re-read). Not a 🔴, but it breaks plan A13 ("One state re-read follows"), so it is included in the rework: remember the failed track (id + anchor), stay `unavailable` for it, clear on a different track / `setListening` / `unlock()`, test that one failure gives one fetch and one `onStale`.

## Attempt 2 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0; "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1797 files, no violations".
- `pnpm test` — exit 0; "Test Files 712 passed | 1 skipped (713)", "Tests 7318 passed | 7 skipped (7325)" (Attempt 1:
  7314; +4 new tests, matching the impl-log). `src/ui/music` + `src/lib/music`: 16 files, 136 tests passed.
- `pnpm build` — exit 0; "Compiled successfully".
- `pnpm test:db` — not run: no SQL, migration or `src/server/**` change (CI runs it).

### Attempt 1 issues
- [x] Issue 1 (🔴 "Click to listen" turned music off) — fixed. `MuteButton.tsx:31` adds `data-music-toggle`;
  `onFirstGesture` (`useMusicListening.ts:39-52`) skips events whose target is inside `[data-music-toggle]` and keeps
  its listeners; `toggleListening` (`:56-73`) with `on` + `view === "needs-gesture"` only calls `player.unlock()` and
  `onUnlocked()`, no storage write, no `setListening(false)`. The hook passes the current `view` (`:137-148`, deps
  `[on, view]`). Walkthrough: pointer click → capture listener skips → button click unlocks; Enter/Space → keydown
  skipped → activation click unlocks; `needs-gesture` after a blocked `play()` (unlocked already true) → click calls
  `unlock()`, which retries `play()` inside the gesture. Tests: `useMusicListening.test.ts` "needs-gesture: a click
  unlocks and keeps listening on, without storing" (`["unlock","unlocked"]`), "an event from inside the toggle button
  does not fire; any other target does"; `MuteButton.test.tsx` "carries data-music-toggle ...". Off/on toggling tests
  unchanged and green.
- [x] Review-agent 🟡 (retry loop, plan A13) — fixed. `player.ts` sets `failedId` on a failed fetch, an audio `error`
  and a non-`NotAllowedError` `play()` rejection; `apply()` returns `unavailable` for that track without loading
  (`:207-213`); cleared on a different track, `setListening`, `unlock()`. Test `player.test.ts` "a failed track is not
  retried by the re-read: one fetch, one onStale; unlock() retries" (two further `setState` of the same track → 1
  fetch, 1 `onStale`, status `unavailable`; `unlock()` → 2nd fetch).
- Deviation accepted: the key is the track id only, not id + anchor. Every re-read computes a fresh `zeroAtPerf`, so an
  anchor key would never match and the loop would remain. Consequence: a looped single track that failed stays
  `unavailable` until the user toggles or a gesture unlocks; for a 404/hidden track this is the desired outcome, and a
  transient 5xx recovers on the next track change or a toggle. Still meets A13 ("one state re-read follows").

### Acceptance criteria
- [x] AC 1 — now met (Attempt 1 evidence plus the Issue 1 fix and tests above).
- [x] AC 2, AC 4, AC 5 — unchanged code paths; Attempt 1 evidence still green in this run.
- AC 3 — moved to SIM-165 (approved split).

Ming verification after merge (carry to the PR): iOS Safari and desktop Safari first tap after reload starts audio,
including a tap on the "Click to listen" button itself; two real devices on different networks within about 1 s;
10 MB track on a slow link starts late but in sync; production CSP shows no `media-src` violation on the check-in view.

### Scope
Rework touched only `MuteButton.tsx`, `player.ts`, `useMusicListening.ts` and their tests, all in the plan's file list.
No new files, no High path. Rules R1/R3/R4/R6/R7: no violations (unchanged from Attempt 1; check:layers green).

### Issues
None.

### Nits (do not block)
- `onFirstGesture`'s `handler(e?: Event)` casts `e.target` to a duck type; `e.target instanceof Element` would read
  more plainly in browser code (the duck type is there for the framework-free test).
- Attempt 1 nits (stable `aria-label`, `unlock()` comment) remain open; optional.

### Follow-ups (out of scope)
- Attempt 1 follow-ups stand. Add: optional timed retry for a failed looped single track (today it waits for a toggle).
