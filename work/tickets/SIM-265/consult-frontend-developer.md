## SIM-265 frontend consult

SIM-264 is not built; types and behaviour come from its `plan.md`.

### Findings
- No pet battle UI exists on the map. Signal kinds stop at `lottery` (`src/ui/checkin/useRoomEvents.ts:34-41`). The arena has only `ARENA_KEY` (`src/lib/sprites/arena.ts:2`), with no footprint in the draw list.
- The kiosk path to copy: footprint via `art.kiosk` (`src/lib/sprites/placement.ts:841-844,1057`), button in `src/ui/roomlayout/KioskOverlay.tsx:37-45`, near check from the last own tile (`src/ui/checkin/CheckinPage.tsx:524-551`, `kioskNearFor` in `src/lib/lottery/panel.ts:63-71`, which is rect-generic).
- `createLotterySync` cannot be reused unchanged. It schedules only boundaries later than `now` (`src/ui/gaming/lottery-sync.ts:70`), polls at 15 s, and has no request timeout.
- `useServerNow` ticks every 1000 ms (`src/ui/gaming/useServerNow.ts:18`), too coarse for an 8 s round.
- `LotteryDialog` hardcodes the focus fallback `[data-map-kiosk]` and a lottery close label (`:35,:65`).
- CheckinPage closes the lottery sheets when `roomId` or `steer` changes (`:560-563`). Battle sheets must not copy that: it would cancel a challenge or hide a match.
- Tests run without jsdom, so logic must be pure and views checked with static markup.

### Recommendations

**1. Split (AC 1-4)**
- `src/lib/pet-battle/sheet.ts` (pure): `sheetFor`, `phaseAt`, `nextWakeAt`, `mergeBattle`, `announcementFor`, `moveForKey`, `stakeIssue`, `arenaButton`.
- `src/ui/pet-battle/`: `battle-api.ts`, `battle-sync.ts`, `challenge-flow.ts` (open and cancel controller), `useRoomBattle`, `useMyBattle`.
- `PetBattleSheet` (one dialog kept mounted across all states) with pure `StakeView` (challenge and accept), `WaitingView`, `MatchView`, `ResultView`, and `FighterCard`, `Hearts`, `MoveButtons`.
- `roomlayout/ArenaOverlay.tsx` (`data-map-arena`), an `art.arena` footprint, and `presenceView.arena`. Reuse the own-tile state and `kioskNearFor`.
- Generalise `LotteryDialog` with `fallbackFocus` and a close label.
- Copy and refusal overrides go in `src/ui/copy/pet-battle.ts` (`cap`, `remaining`, `too_far`, `not_checked_in_here`).

**Button (AC 1, 2).** Show only when near, checked in there, not super admin and `room.enabled`: "Battle" with no match; "Accept" on another's open challenge; "Waiting" or "Your match" for mine; nothing for others' running match. Also show a "Return to your match" chip on the page whenever `me.battle` is live and its sheet is closed, since the fighter may be away or the arena removed.

**2. State machine (AC 1-4).** Derive from server data plus a small local intent: `closed`, `stake(open|accept)`, `waiting`, `match` (with a `confirmGiveUp` flag), `result`, `ended(cancelled|expired|gone)`.
- The sheet reads `/me` and `/[id]`, never the room read (hidden when disabled or the arena is gone).
- After the 10 s linger, or when a followed id vanishes from `/me`, read `/[id]`. Never blank a result already on screen.
- Match ends while the confirm is open: go to the result.
- `phaseAt`: get ready, choose, resolving, reveal (`now < round.opensAt` shows `past.at(-1)`), final reveal for `SHOW_MS`, result. Do the final reveal only if `past.at(-1).resolvedAt === result.endedAt`, otherwise a give-up replays an old round.
- No pet (`me.pet === null`): "Equip a pet to battle", link `/portal` (default tab is profile), confirm unavailable.
- Both stake views carry the "Just for fun" line (AC 6) and re-read `/me` on open. The accept view closes into a message if the challenge changes.

**3. Sync (AC 2-4)**
- One coalescing reader like the lottery one, parametrised by read function. Triggers: `battle` signal, `ready`, visibility, mutation answers.
- Add optional `onBattle` to `useRoomEvents` and the `refetch` ref (`CheckinPage.tsx:209-231`), including `onReady`.
- Wake about 250 ms after `deadlineAt` or `expiresAt`. If the read still shows the same overdue round, retry at 0.5, 1, 2 s. The 1000 ms lottery margin would eat half of the 2 s reveal.
- Poll every 2 s while waiting or fighting and `!(events.live && battle.roomId === shownRoomId)`. No polling otherwise or when hidden.
- Abort a read after about 4 s, or one hung GET stalls a whole round.
- A poll can return after a move answer. `mergeBattle` must reject regressions (status, `past.length`, round number, `yourMove`, `opponentReady`).
- Clock: `clockFrom` and `serverNowMs` (`src/lib/lottery/clock.ts:10-27`). Give `useServerNow` a 250 ms interval option and show `ceil` seconds.
- A move tap shows pending at once. On a network error re-send the same move; on `already_picked` or `round_closed` re-read and say why.
- Keep the open and accept `requestId` after a network failure, renew it after a refusal (as `useLotteryBuy.ts:119-134`).

**4. Resume (AC 4).** `/me` once on check-in page load. A running match opens the sheet. My open challenge opens the waiting sheet, so that closing still cancels. Remember dismissed ids for the page's life.

**5. Cancel (AC 1).** `challenge-flow` lives at page level, not in the sheet.
- Explicit close (button, Escape, scrim, Cancel) on waiting: POST cancel.
- Close while open is in flight: set `cancelWanted`; when the answer arrives with status `open`, cancel. The closure still runs after unmount.
- Response lost: read `/me` and cancel my open challenge. Do not re-POST open. Otherwise the 2 min expiry covers it.
- Page unmount: cancel. Do not cancel from the sheet's effect cleanup, which also runs under StrictMode and content swaps.
- Tab close: `pagehide` with `keepalive: true` (passes through `src/lib/api/fetch.ts:52`), best effort because the token getter is async. Re-read on `pageshow`. Never cancel on `visibilitychange`.
- 409 `challenge_gone` on cancel means it was accepted: show the match.
- Never give up automatically.

**6. Keyboard and accessibility (AC 5)**
- `onKeyDown` on the dialog; `moveForKey` ignores repeat, modifiers, the stake input and the give-up confirm.
- Use `aria-disabled`, not `disabled`, on move buttons. A disabled focused button drops focus to `body` and keys 1-3 stop working. When content swaps, focus the sheet container (`tabIndex={-1}`).
- Give-up confirm is inline (no nested dialog); Escape returns to the match.
- One persistent polite live region inside the dialog (pattern `LotteryPanel.tsx:56`). Keys such as `id:round:2:start`, `:result`, `id:end` in a ref set; seed it with past rounds on resume; merge result and next start arriving together. The countdown stays outside it.
- Moves: icon, word, key number and "Beats X" from `BEATS` (`rules.ts:17-21`). Hearts `aria-hidden` plus "2 / 3". Missed round reads "No choice".
- 390 px: three equal columns, `min-h-control`. Reduced motion: swaps only, no shake or flash.

**7. Pet art.** `useAtlas` then `useWornSheets` with `uploadedRefsOf([], petKeys)` (`src/lib/sprites/worn-sheets.ts:13`), so uploaded pets draw; render with `petOps` and `PreviewCanvas` (as `PixelLookPicker.tsx:82-89`).

**8. Pure tests (R5).** Everything in `sheet.ts`; refusal-message mapping; `battle-sync` and `challenge-flow` with fake timers and a fake API (close-before-answer, lost response, overdue retry, stale answer); static markup of each view including the disclaimer.

**Share with SIM-266:** `battle-api`, `battle-sync`, `useRoomBattle` (SIM-266 must not add a second room reader), `onBattle`, the `art.arena` footprint, `phaseAt` and announcement keys, `Hearts`, move icons, the pet-art helper, the copy file and the fixtures.

**Dev demo (screenshots).** `src/app/dev/pet-battle/page.tsx`, gated like `src/app/dev/kiosk/page.tsx:18-32`, with `?state=challenge|no-pet|accept|waiting|ready|choose|chosen|reveal|give-up|win|draw|void|refusal&reduced=1`. It renders the pure views with a fixed `serverMs`, plus the button over an arena (extend `src/app/dev/arena/ArenaDemo.tsx`). Add `page.test.tsx` like the other demos. Capture one match state at 390 px.

### Risks
- Two tabs: closing the waiting sheet in either cancels. Acceptable.
- The `pagehide` cancel can be lost, leaving a challenge up to 2 min. No cookies are held.
- A reload of the challenger's tab cancels the challenge when `pagehide` succeeds. This is correct per "closing cancels", but worth knowing in the manual test.
- A modal match sheet hides the map for the fighter, so fighters see SIM-266's arena animation only after closing it.
- `CheckinPage.tsx` is already very large; keep the wiring to one hook and one component.

### Open questions (defaults proposed)
1. Resume only on the check-in page? Default yes.
2. Starting stake in the input? Default 1.
3. Should the own character turn to the arena while the sheet is open, as for the kiosk (`CheckinPage.tsx:569-575`)? Default no, not in the criteria.

Ticket file: `/home/user/simap/work/tickets/SIM-265/ticket.md`
