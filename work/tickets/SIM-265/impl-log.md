## Attempt 1 — 2026-12-23

Scope: acceptance criteria 1, 2 and 6 (split approved; 3, 4 and 5 are SIM-265.1). Not committed, as instructed.

### SIM-264 as merged, compared with the plan
`src/lib/pet-battle/view.ts` and the eight endpoints under `src/app/api/pet-battles/**` (settings aside) match what the
plan uses: names, fields, request bodies, codes. Server behaviour the client relies on: `stake_limit` carries `cap` and
`daily_stake_limit` carries `remaining`; cancel answers 409 `challenge_gone` for a running or finished match and 200
for an already ended challenge; `/me` holds no cancelled or expired challenge; the room read hides an open challenge
while battles are off.

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/sheet.ts` (new) | AC 1, 2: sheet, button, stake, merge, wake |
| `src/lib/sprites/arena.ts` | `ARENA_HEADROOM`, `arenaRect` for the near check |
| `src/lib/sprites/placement.ts` | `art.arena` / `list.arena` |
| `src/lib/sprites/kiosk.ts` | optional `headroom` of the anchor |
| `src/ui/roomlayout/ArenaOverlay.tsx` (new), `RoomMap.tsx` | the arena button, AC 1, 2 |
| `src/ui/checkin/useRoomEvents.ts`, `CheckinPage.tsx` | `battle` signal and wiring |
| `src/ui/gaming/LotteryDialog.tsx` | `closeLabel`, `fallbackFocus`, `scrimCloses`, native `close` |
| `src/ui/pet-battle/{battle-api,battle-sync,battle-flow,battle-fixtures}.ts`, `useRoomBattle.ts`, `usePetBattle.ts` (new) | calls, reading, open/accept/cancel |
| `src/ui/pet-battle/{PetBattleHost,StakeViews,PetFigure}.tsx` (new) | AC 1, 2, 6 |
| `src/ui/copy/pet-battle.ts` | `map`, `sheet`, refusals (D36) |
| `src/app/dev/pet-battle/{page,PetBattleDemo}.tsx` (new) | screenshots |
| `work/tickets/SIM-265/screenshots/*` | UI PR rule |

### Tests added / changed
- New: `sheet.test.ts`, `arena.test.ts`, `ArenaOverlay.test.tsx`, `battle-api.test.ts`, `battle-sync.test.ts`,
  `battle-flow.test.ts`, `StakeViews.test.tsx`, `copy/pet-battle.test.ts`, `dev/pet-battle/page.test.tsx`
- Extended: `placement.test.ts`, `kiosk.test.ts`, `RoomMap.test.tsx`, `useRoomEvents.test.ts`

### Checks (actual output summary)
- format:check: exit 0
- typecheck: exit 0
- check:layers: 2682 files, no violations
- test: 1053 files passed, 1 skipped; 11410 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: no dev-token strings
- test:db: not run (no server code changed)

### Browser check (`pnpm dev`, demo page with a fake API and the real hooks, Chromium)
- Screenshots: button, challenge, accept, waiting, no pet, refusal, expired at 1100 px and at 390 px (deviceScaleFactor 2,
  reduced motion), plus the return chip at 390 px.
- Enter opens the sheet; Tab: close, lower, stake, raise, Challenge (one step on `body`, native dialog); Escape returns
  focus to the arena button; Enter in the stake field submits.
- Waiting: a press beside the sheet is ignored; Escape, the X, **Cancel challenge** and a native `close()` each cancel
  once; `pagehide` sends one cancel.
- Accept, then close: the chip takes focus and reopens the sheet. No console errors or warnings.
- Not done: two real members against a database (Ming verification after merge).

### Differences from the plan
- The views are functions returning `{body, footer}` (`openView`, `acceptView`, `noPetView`, `waitingView`,
  `endedView`, `startedView`, `loadingView`), not components, so one dialog stays mounted and the footer stays pinned.
- Added `mergeAnswer` (tested): an ended match always gives way to the answer about another one. With `mergeBattle`
  alone, a new challenge answered with a `serverNow` not later than the ended match's was dropped and the sheet stayed on
  "Loading battle…". Reads still follow the plan's rule.
- `resumeIntent` opens only the own waiting challenge. A running match shows the chip; reopening it is AC 4 (SIM-265.1).
- The demo has no `reduced=1` parameter; reduced motion was emulated in the browser.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `LotteryDialog` is now a shared shell under a lottery name and folder.
- `useRoomBattle` imports `POSITIONS_POLL_MS` from `ui/checkin`; a shared constant could move to `lib`.
- `useServerNow` can show the previous clock's time for one render after a new read.

### Scope self-check
- Could the diff be smaller? No: every file is in the plan's list.
- Diff size: +1942 / -32 non-test lines, +1015 test lines (plan estimated 900 to 1,000 non-test).

## Attempt 2 — 2026-12-23 (rework of review attempt 1)

Correction to attempt 1: its "Not committed" line is out of date; that work is in commit 5bcf8cc3. Attempt 2 was handed
over uncommitted.

### Fixes
| Review item | Change |
|---|---|
| Issue 1 | `cancel()` marks a pending open request as closed, so its answer neither reopens the sheet nor cancels twice. A challenge a later read already shows accepted is not cancelled. |
| Same races on accept | `sheetClosed()` covers a pending accept and the hook calls it for every non-waiting close: the answer no longer reopens a closed sheet. A lost accept answer reads `/me`, so a match that took the stake shows its chip. |
| Issue 2 | `dispose()` reads `/me` and cancels after a lost open answer. |
| Issue 3 | A successful open or accept reads again (`onStale`). `createEndReader` retries the `/[id]` read at 0.5, 1 and 2 s while the battle is still live. |
| Issue 4 | `ownPollMs`: no poll without a live battle or a stake sheet. |
| Title nit | Cancelled, expired and gone are titled "Challenge closed". |

### Files touched
`src/ui/pet-battle/{battle-flow,battle-sync}.ts` and their tests, `usePetBattle.ts`, `PetBattleHost.tsx`,
`src/ui/copy/pet-battle.ts`, screenshots `ended-{390,desktop}.png`. `FIGHTER_POLL_MS` moved from `usePetBattle.ts` to
`battle-sync.ts`.

### Tests, written first
For issues 3b and 4 the logic was first moved out of the hook unchanged (`createEndReader`, `ownPollMs`), then tested.
Before the fixes: 8 failed, 48 passed in `src/ui/pet-battle`. Failed:
- Issue 1: *closing the waiting sheet before the open answer*, *closing an accepted match before the open answer*
- accept: *closing the sheet before the accept answer*, *a lost accept reads /me*
- Issue 2: *dispose reads /me and cancels the challenge*
- Issue 3: *open and accept read again*, *retries a failed read at 0.5, 1 and 2 s*
- Issue 4: *no poll without a live battle or a stake sheet*

After: 56 passed. The hook's own wiring of these has no unit test (no jsdom).

### Checks (actual output summary)
- format:check: exit 0
- typecheck: exit 0
- check:layers: 2682 files, no violations
- test: 1053 files passed, 1 skipped; 11422 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: no dev-token strings
- test:db: 102 files, 1787 tests passed (local Postgres)
- Browser: the close, Escape, chip and `pagehide` script of attempt 1 behaves the same, no console errors. It does not
  delay answers, so the races are covered by the unit tests only.

### Out-of-plan files
None.
