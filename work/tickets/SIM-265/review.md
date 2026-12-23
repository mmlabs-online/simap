## Attempt 1 — 2026-12-23
Verdict: REWORK

Scope: acceptance criteria 1, 2 and 6 (approved split; 3 to 5 are SIM-265.1). One blocker and three should-fix issues,
all in the pet battle hook and flow. Nothing else needs to change.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2828 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2682 files, no violations
- `pnpm test`: exit 0, 1053 files passed, 1 skipped; 11410 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: exit 0, 102 files, 1787 tests passed (throwaway local Postgres 16)

Browser probes ran in a scratch copy of the tree under `next dev` (Strict Mode), with a temporary page that drives the
real hooks and host against a simulated server with delays and lost answers. The copy is deleted.

### Acceptance criteria
- [ ] 1. **Battle**, stake sheet, cancel by closing — FAILED in one path, see Issue 1 (also Issues 2 and 3). The rest holds:
  `sheet.test.ts`, `ArenaOverlay.test.tsx`, `StakeViews.test.tsx`, `battle-flow.test.ts`; the demo shows the pet, the
  balance and what is left today; the X, Escape twice, native close and leaving the page each cancelled once.
- [x] 2. Accept with the same stake, refusals, no-pet link — evidence: demo `accept`, `refusal`, `no-pet` (link `/portal`);
  a double click sent one accept; all 16 open and accept codes of `src/server/pet-battle/challenge.ts` have a message
  (`copy/pet-battle.ts:26-49`, `copy/pet-battle.test.ts`).
- [x] 6. "Just for fun. Cookies have no cash value." — evidence: `StakeViews.test.tsx`; seen on both stake sheets at 1100 and 390 px.
- [x] Plan row 7, hidden while off — evidence: no button with `enabled: false` or for a super-admin account in the probe;
  only `CheckinPage` and the demo pass `presenceView.arena`.
- [x] Plan row 8, demo not in production — evidence: the production server answers 404 on `/dev/pet-battle`; no demo marker in `.next`.
- 3, 4, 5: SIM-265.1, not reviewed.

### Issues
#### Issue 1 — 🔴 blocker — correctness
- **Where**: `src/ui/pet-battle/battle-flow.ts:96-103` (`open`), `src/ui/pet-battle/usePetBattle.ts:221-226` (`close`)
- **Expected**: closing the waiting sheet cancels the challenge and the sheet stays closed.
- **Actual**: the server signals `battle` when it commits, so the own read can show the waiting sheet before the answer to
  the open request arrives. Closing then takes the `waiting` branch, which cancels but does not set `closeRequested`. When
  the open answer arrives, `onShow` reopens the dialog. The id is in `cancelling`, so the sheet stays on "Loading battle…"
  until the member closes it again. Reproduced with a 1.5 s open answer; still stuck 3 s later.
- **Fix instruction**: in `open`, after a success, do not call `onShow` when the sheet was closed or the id is already in
  `state.cancelling`. Simplest: let `cancel()` set `closeRequested = true` while `state.busy === "open"`, and keep the
  existing guard in `cancel()` against a second cancel. Add a `battle-flow.test.ts` case: open pending, `cancel(id)`, then
  the open answer; expect one cancel and no `onShow`.

#### Issue 2 — 🟡 should-fix — correctness
- **Where**: `src/ui/pet-battle/battle-flow.ts:148-152` (`dispose`)
- **Expected**: leaving the page after a lost open answer reads `/me` and cancels, as closing the sheet does (plan, *Challenge flow*).
- **Actual**: `dispose` ignores `lost`. With the answer lost and no signal read yet, leaving sent no read and no cancel;
  the challenge stayed open. Another member could accept it and the absent member's stake would be taken.
- **Fix instruction**: in `dispose`, when no own open challenge is known and `lost` is true, call `recover()`. Add a test.

#### Issue 3 — 🟡 should-fix — correctness
- **Where**: `src/ui/pet-battle/usePetBattle.ts:102-106` (`api.one`) and `:125-143` (flow wiring)
- **Expected**: a waiting sheet shows "expired" shortly after `expiresAt` (plan, *Reading*: wake after `expiresAt`).
- **Actual**: the wake is computed only from `/me` reads, never from the open answer. With the stream up:
  (a) if the signal after opening is missed, no wake exists and the sheet stayed on "Expiring…" 4 s after expiry;
  (b) if the single `/[id]` read fails, nothing retries it and the sheet was still on "Expiring…" about 9 s after expiry.
- **Fix instruction**: refresh the own read after a successful open or accept, so the wake is always scheduled. When
  `api.one` fails, retry with a bound (for example the `RETRY_MS` delays) while the followed battle is still live. Test both.

#### Issue 4 — 🟡 should-fix — load
- **Where**: `src/ui/pet-battle/usePetBattle.ts:149-155`
- **Expected**: `/me` is read once per page load, then only while a battle is live or a stake sheet is open (plan, *Reading*).
- **Actual**: `active` is true while `me === null`, and the 2 s poll runs whenever the stream is down. If `/me` keeps failing,
  every open check-in page polls it without end, also in orgs with battles off: 10 reads in 12 s with nothing opened. An
  outage usually takes the stream and the API down together, so this adds load at the worst time.
- **Fix instruction**: set the 2 s poll only when `liveBattle !== null || stakeSheet`. The first read keeps its three
  retries, and `ready` or showing the tab reads again. Add a test for the poll condition (extract it as a pure function).

### Scope and size
Every changed file is in the plan's list. The code is about twice the estimate but none of it is needless: the demo
(164 lines) and fixtures (98) are planned, and the unused parts (`move`, `giveUp`, `lift`) are named in the plan for
SIM-265.1 and SIM-266. `mergeAnswer` is a justified, tested addition.

### Probes that passed
- Not cancelled by a re-render, the Strict Mode remount, a visibility change, the stream dropping, a room change or a press on the scrim.
- Cancelled when closed before the open answer, closed after a lost answer, or left with the open request in flight; `pagehide` sends one cancel.
- Triple click on **Challenge** sent one open; a retry after a lost answer reused the request id and made one challenge.
- Accepted while cancelling: the match is shown. A cancel that fails twice brings the return chip back.
- After closing a stake sheet with the stream down, no further `/me` reads (5 s).
- All seven demo states at 1100 and 390 px: no overflow, targets at least 44 px, no console errors.
- `LotteryDialog` with default props: Escape, the X, the scrim and native close each call `onClose` once and return focus;
  the label is unchanged. `kioskBuyAnchor` keeps its default headroom (`kiosk.test.ts`). The kiosk button itself was not
  exercised in a browser: the dev kiosk demo does not show it.
- `CheckinPage`: `apiFetch` is stable, so the flow is not rebuilt, and the host renders in all three returns. Checked by
  reading only; no signed-in session was available.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None. No review trigger matches the changed paths.

### Nits (do not block)
- `copy/pet-battle.ts`: an expired or cancelled challenge is titled "Battle over", though no battle took place.
- `impl-log.md` says "Not committed"; the work is in 5bcf8cc3.

### Ming verification after merge
Items 1 and 2 of plan.md *Ming verification after merge* (two signed-in members); item 3 belongs to SIM-265.1.

### Follow-ups (out of scope)
- `LotteryDialog` is now a shared shell under a lottery name and folder.

## Attempt 2 — 2026-12-23
Verdict: PASS

Reviewed the delta 466cb6e9 against attempt 1. All four issues and the title nit are fixed, checked with the real hooks in
a browser. One new should-fix (Issue 5) remains, in a rarer sequence; it does not block and should be fixed in SIM-265.1.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2828 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2682 files, no violations
- `pnpm test`: exit 0, 1053 files passed, 1 skipped; 11422 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: exit 0, 102 files, 1787 tests passed (throwaway local Postgres 16)

### Issues of attempt 1 (browser probe: real hooks and host, simulated server, Strict Mode)
- [x] Issue 1: closed before a 1.5 s open answer: one cancel, the sheet stays closed. If the challenge was accepted
  meanwhile, it is not cancelled and the chip shows.
- [x] Issue 2: leaving after a lost open answer reads `/me` and cancels once; a match already accepted is left alone.
- [x] Issue 3: with no signal at all, the sheet shows "expired" within 1.5 s of expiry. One failed `/[id]` read is retried and
  recovers. If all four reads fail it stays on "Expiring…" until the next `ready` or signal, then recovers.
- [x] Issue 4: with `/me` failing and the stream down, 5 reads in 12 s (first read, Strict Mode remount, three retries), then
  none. The stake sheet still polls while open and stops when closed.
- [x] Title: "Challenge closed" for an expired challenge (screenshots updated).

### Same races on accept, and legitimate use
- Closed before the accept answer, with or without the signal: stays closed, the chip shows and reopens the match.
- Accept answer lost: the started match shows if the sheet is open, the chip if it is closed. One accept was sent in every case.
- Refused after closing: a sheet opened again shows no old message. Refused while open: the message shows.
- A legitimate open or accept shows its sheet with a prompt answer, with a slow answer after the signal, and with a slow
  answer and no signal. A second challenge after a closed one also shows.
- Still correct: a cancel that fails twice brings the chip back; a challenge accepted while cancelling shows the match.

### Acceptance criteria
- [x] 1. **Battle**, stake sheet, cancel by closing — evidence: attempt 1 plus the probes above, `battle-flow.test.ts`
- [x] 2. Accept, refusals, no-pet link — evidence: attempt 1 plus the accept probes above
- [x] 6. "Just for fun. Cookies have no cash value." — evidence: attempt 1; unchanged
- 3, 4, 5: SIM-265.1, not reviewed.

### Issues
#### Issue 5 — 🟡 should-fix (not blocking, carry to SIM-265.1) — correctness
- **Where**: `src/ui/pet-battle/battle-flow.ts:90-103` (`open`), `src/lib/pet-battle/sheet.ts:50-52` (`sheetFor`, match intent)
- **Expected**: a sheet never stays on "Loading battle…" for a challenge that is being cancelled.
- **Actual**: press **Challenge**, close before the answer, open the sheet again before the answer. The own read shows the
  waiting sheet; the late answer then cancels that challenge, as asked by the first close, and the sheet stays on
  "Loading battle…". Reproduced with a 1.8 s open answer.
- **Why not a blocker**: it needs a close and a reopen within one slow request. The challenge is cancelled, no cookies move, the
  X closes the sheet and a new challenge then works. Battles cannot be turned on in production before SIM-267.
- **Fix instruction**: in `usePetBattle`, clear a `match` intent whose id is in `flowState.cancelling`. An acceptance found
  while cancelling still reopens through `onShow`.

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan's list.

### Blockers from review agents
None. No review trigger matches the changed paths.

### Nits (do not block)
- The hook wiring has no unit test (no jsdom); the evidence for it is the browser probe above.

### Ming verification after merge
Unchanged from attempt 1: items 1 and 2 of plan.md (two signed-in members). `CheckinPage` was not run signed in.

### Follow-ups (out of scope)
- Issue 5, in SIM-265.1.
