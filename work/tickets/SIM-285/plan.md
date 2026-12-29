Status: READY

# Plan — SIM-285: Open and bet sheets for xì dách (GAM-16)

**Size: M, not S.** Besides the two forms, this ticket builds what SIM-286 and SIM-287 stand on: the API client, both reads, the request flow, the state model and the sheet host. One PR is still recommended (*Split proposal*). No High path. Nothing is mounted on the check-in page before SIM-287, and the server refuses to turn the game on before SIM-288.

## Scope summary
`docs/spec-v1.md`:
- GAM-16 *Open and join* (4215): "The open sheet asks for the range and the bank, with the balance and "You can lose up to N cookies". The bet sheet shows the banker's name, the range, the highest bet the bank still covers, the balance, the bet and the same line. Both say "Just for fun. Cookies have no cash value.""
- GAM-16 *Words* (4213): ""Xì dách" and the hand names stay Vietnamese in the English UI [...] buttons and the rest are English, in `src/ui/copy/xidach.ts`."
- GAM-16 *Updates* (4226): "While the stream is down players poll every 2 s and other viewers use the PRE-06 fallback."
- GAM-15 *Open* (4163): "The bank must be at least 2 × the highest bet and within their balance. It is held at once".
- *Bet* (4166): "simap holds **2 × the bet**, the most the player can lose, and the sheet says so before they confirm. [...] A bet is final."
- *Start* (4171): "The banker may deal earlier once there is a bet [...] The banker may cancel only before the first bet; closing the waiting sheet then cancels too."
- *Timeout or leaving* (4187): "Closing the tab, losing the connection, walking away or checking out ends nothing".
- D259: the highest bet still covered goes "only to a member near the table who is in no round".

D36, D168, D255; R1, R4, R5.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The open sheet asks for lowest and highest bet and the bank, shows the balance and what the banker can lose | `OpenView.test.tsx`; `/dev/xidach/sheets?state=open` |
| 2 | The bet sheet shows banker, range, highest bet still covered, balance and the most the player can lose | `BetView.test.tsx`; `?state=bet` |
| 3 | Both say it is just for fun and cookies have no cash value | Same tests: the exact spec sentence in both |
| 4 | Every refusal has a clear message; a lost answer never leads to a second hold | `xidach.test.ts` (copy); `round-flow.test.ts` › lost answers; `?state=refusal`, `?state=lost` |
| 5 | Deal once there is a bet, cancel before the first bet; closing the waiting sheet cancels too | `round-flow.test.ts` › cancel, deal; `WaitingView.test.tsx`; `?state=waiting` and `waiting-bets` |
| 6 | Keyboard, screen reader, 390 px | View tests (labels, `aria-describedby`, `aria-disabled`, alerts); Tab, Enter and Escape on the demo page; screenshots at 390 px without sideways scrolling |

## Ming verification after merge
None now: nothing is reachable in the app. The first try in the app comes with SIM-287 and SIM-288.

## Files to create / modify
No file matches a High path.

| File | Change | Required because |
|---|---|---|
| `src/lib/xidach/sheet.ts` + `.test.ts` | Create: which sheet shows, table button, form checks, merge, wake time | AC 1, 2, 5; shared with SIM-286, SIM-287 |
| `src/ui/xidach/table-api.ts` + `.test.ts` | Create: `createXidachApi` | All calls |
| `src/ui/xidach/round-flow.ts` + `.test.ts` | Create: open, bet, deal, cancel; request ids; lost answers | AC 4, 5 |
| `src/ui/xidach/useRoomXidach.ts` | Create: room read, modelled on `useRoomBattle.ts` | Bet sheet; mounted by SIM-287 |
| `src/ui/xidach/useXidach.ts` | Create: own read, sheet, button, chip, page events, modelled on `usePetBattle.ts` | Mounted by SIM-287 |
| `src/ui/xidach/XidachHost.tsx` | Create: the one dialog and the chip, modelled on `PetBattleHost.tsx` | AC 1, 2, 5, 6 |
| `src/ui/xidach/OpenView.tsx`, `BetView.tsx`, `WaitingView.tsx`, each + `.test.tsx` | Create: the content as `ViewParts` | AC 1, 2, 5 |
| `src/ui/xidach/sheet-parts.tsx` | Create: number field, "just for fun" line, alert, `HandName` (`<span lang="vi">`), ended and loading views | Shared by the views and SIM-286 |
| `src/ui/xidach/xidach-fixtures.ts` | Create: states made with the real `roundViewFor` | Tests, demo |
| `src/ui/copy/xidach.ts` + `xidach.test.ts` | Add `xidachHandNames`, `xidachSheetCopy`, `xidachRefusalText`; create the test | AC 3, 4 |
| `src/ui/copy/no-literals.test.ts` (`XIDACH_STRINGS["xidach.ts"]`, 48-54) | Add only the new whole literals | *Words* |
| `src/app/dev/xidach/sheets/page.tsx`, `page.test.tsx`, `SheetsDemo.tsx` | Create | Screenshots |

**Not touched:** `CheckinPage`, `RoomMap`, `useRoomEvents` (SIM-287), `src/ui/pet-battle/**` (imported as is), `LotteryDialog`, `src/ui/copy/api.ts` (SIM-284 adds its codes), `src/server/**`.

## Data model / migration
None.

## API contract
No endpoint change. Used as SIM-284 leaves them: `GET /api/xidach?roomId=`, `GET /api/xidach/me`, `POST /api/xidach/rounds`, `.../[id]/bets`, `.../[id]/cancel`, `.../[id]/deal`.

## UI contract (fixed names; SIM-286 extends it, SIM-287 mounts it)
```ts
// src/ui/xidach/table-api.ts — BattleResult, BattleFailure and Timed are type imports from ../pet-battle/battle-api
export function createXidachApi(fetcher: ApiFetch, perfNow?: () => number): {
  room(roomId, signal?): Promise<BattleResult<RoomXidachState>>;  mine(signal?): Promise<BattleResult<MyXidachState>>;
  open(i: OpenRoundInput); bet(roundId, i: PlaceBetInput); cancel(roundId); deal(roundId) // BattleResult<XidachAnswer>
};
export type XidachApi = ReturnType<typeof createXidachApi>;

// src/ui/xidach/useRoomXidach.ts
export type RoomXidachSnapshot = { roomId: string; state: RoomXidachState; clock: ServerClock; readNo: number };
export function useRoomXidach(api: XidachApi, roomId: string | null, o: { active: boolean; live: boolean }):
  { state: RoomXidachState | null; snapshot: RoomXidachSnapshot | null; refresh: () => number };

// src/ui/xidach/useXidach.ts
export function useXidach(api: XidachApi, o: {
  roomId: string | null; superAdmin: boolean; live: boolean;
  room: RoomXidachSnapshot | null;      // useRoomXidach(...).snapshot
  near: boolean;                        // kioskNearFor with the table's rect
  refreshRoom: () => number;            // useRoomXidach(...).refresh
}): Xidach;
// used by the map: button: "open" | "join" | null; press(): void; refresh(): number. The rest is for the host.
export type Xidach = ReturnType<typeof useXidach>;

// src/ui/xidach/XidachHost.tsx
export function XidachHost(p: { xidach: Xidach }): JSX.Element;
```
SIM-287 calls both `refresh` functions on the `xidach` signal and on `ready`, puts `data-map-xidach` on its button (the dialog's `fallbackFocus` is `[data-map-xidach], [data-xidach-chip]`) and mounts one `XidachHost`.

```ts
// src/lib/xidach/sheet.ts
export type SheetIntent = { kind: "open"; roomId: string } | { kind: "bet"; roomId: string; roundId: string }
  | { kind: "round"; roundId: string };
export type Sheet = { kind: "closed" } | { kind: "loading" } | { kind: "open"; me: MyXidachState }
  | { kind: "bet"; me: MyXidachState; round: RoundView }
  | { kind: "waiting" | "play" | "result"; round: RoundView }
  | { kind: "ended"; reason: "cancelled" | "started" | "gone" };
sheetFor(i); tableButton(i); openDefaults(balance); openIssue(i); betIssue(i); mergeRound(prev, next); mergeAnswer(prev, next);
followMine(prev, mine); nextWake(round); isLiveRound(status)
```

## Rules
### Which sheet
The state follows the server's round, not the button that opened it.
- `betting` and `you` is banker or player → `waiting`. `players` / `banker` → `play`. `finished` → `result`. `cancelled` → `ended: cancelled`.
- **`play` and `result` show the plain loading view here.** SIM-286 replaces both cases. Nothing in production can reach them.
- A `bet` intent whose round has left betting without the viewer → `ended: started`; whose round is gone or replaced → `ended: gone`.
- An `open` or `bet` intent whose member turns out to be in a round of that room switches to that round.
- Another room is shown → open and bet sheets close; the sheet of an own round stays.

### Table button (`tableButton`)
Null for a grant account, when not near, with an own live round, or when the room read has no table or is not `enabled`. No round → `"open"`. `betting`, viewer is a spectator, fewer than 6 players and `betCap` not 0 → `"join"` (**also when `betCap` is absent**: the server may still have an older position). A round being played or shown → null. The way back to an own round is the chip.

### Merging and reading
- Same round: compare status rank (`betting` 0, `players` 1, `banker` 2, ended 3), number of players, total card count, own `handEnded`; the further one wins, on a tie the later `serverNow`. Another round: the later `serverNow` wins, but an answer to an own write always replaces an ended round.
- `followMine`: when the followed live round is no longer in `/me`, take `last` if it has the same id. A followed ended round stays until its sheet is closed. A `last` of another id is ignored here.
- Both hooks use `createBattleSync` unchanged. `wakeAt` = `deadlineAt` in every state, the reveal included; margin 250 ms (own) and 1000 ms (room).
- Own read: once per page load, then while an own round is live or a form is open. Never for a grant account. Poll: `ownPollMs`; when that gives null and an own round is live, a **10 s safety poll**, so a round never hangs after the three retries. Room poll while the stream is down: `POSITIONS_POLL_MS`.
- When `near` becomes true and when the bet sheet opens, read the room again: walking sends no `xidach` signal, and `betCap` depends on the position.
- Countdown: `useServerNow(clock, active, 250)` with the clock of the answer it belongs to; never `Date.now()`.

### Requests (`round-flow.ts`)
| Case | Behaviour |
|---|---|
| Ids | One id per open sheet; one per round id for a bet. New after a definite answer (`nextRequestId`) |
| Lost open or bet | Read `/me`. In a round → show it with **the server's numbers**. Else lock the fields and offer **Try again** with the same id and the same body, so the amounts shown are the ones held |
| Retry answers an ended round | Show `ended`; the next attempt has a new id |
| `already_playing` | Read `/me`; the sheet offers **Go to your round** |
| `bank_limit` | Keep the typed bet, use the answer's `cap` as the new maximum |
| Closed while opening | When the answer arrives: cancel if there is no bet yet, else show the chip |
| Closed after a lost open | Read `/me` once; cancel an own round without a bet |
| Closed while betting | Nothing is withdrawn, a bet is final; the chip appears |
| Cancel | The sheet stays with "Cancelling…" until the answer. 200 → closes. 409 `round_has_bets` → stays, "Bình just bet, so the round goes on." Lost → sent once more, then the sheet closes and the chip shows if the round still lives |
| Deal | A repeat is 200. Lost → read, button active again. `no_bets` → message |
| Leaving the check-in page inside the app | The waiting sheet closes with it: one cancel for an own round without a bet. After dispose **no new read-then-cancel starts**, because it could run with another organization's token |
| Closing the tab | No request (GAM-15 *Timeout or leaving*); the 60 s end returns the bank |

### Forms
- `openDefaults`: 1, 10 and 60; with a smaller balance the bank is the balance and the highest bet at most half of it (at least 1). Values stay as typed text; `parseStake` from `src/lib/pet-battle/sheet.ts` reads whole numbers.
- `openIssue` names the field: not a whole number, highest below lowest, bank over 1,000,000,000 (`openRefusal`), bank below 2 × highest, bank over the balance. `betIssue`: whole number, range, cap, 2 × bet over the balance.
- The server decides again; these checks only explain earlier.

## Views and copy
Layouts as in the UX consult.
- **Open:** balance; "Lowest bet", "Highest bet"; "Your bank" with "Covers 3 bets of 20. At least 40."; "You can lose up to 120 cookies"; "The bank is held now. What you do not lose comes back after the round."; the fun line; **Open round**.
- **Bet:** banker, range, "Highest bet the bank still covers: 20", balance, time left; "Your bet"; "You can lose up to 20 cookies"; "We hold twice your bet. A normal win or loss is 10."; the three hand names "pay double: 20"; "A bet is final."; the fun line; **Bet 10**. Without `betCap` the covered line says "Not known yet" and the range is the limit; no number is guessed. `betCap` 0 → "The bank is used up.", no form.
- **Waiting, banker:** "Players 2 of 6", each name and bet, the held bank, "Dealing in 42 s at the latest", **Deal now** (`aria-disabled` with "Needs at least one bet."), **Cancel round** only without a bet. Footer: "Closing this cancels the round.", then "The round goes on if you close this."
- **Waiting, player:** "Your bet 10 · 20 held", the other names without bets, "Closing this does not take your bet back."
- **Ended:** "This round was closed before anyone bet. The bank went back to the banker." / "Betting is closed for this round." / "This round is no longer open."
- **Refusals** (`xidachRefusalText`), wording for this game, the rest from `apiErrorMessage`:

| Code | Text |
|---|---|
| `too_far` | Walk up to the table. |
| `not_checked_in`, `not_checked_in_here` | Check in to this room to play. |
| `not_enough_points` | You do not have enough cookies. You need N. |
| `bank_limit` | The bank can only cover up to N now. / The bank is used up. (cap 0) |
| `too_many_rounds` | With the wait from `Retry-After` (`waitText`). |
| `not_allowed`, `not_found` | This account can't play. / This round is no longer available. |
| lost answer | We could not confirm this. Try again: your cookies are held only once. |

- **Vietnamese words.** `xidachHandNames` = "Xì bàng", "Xì dách", "Ngũ linh", "Quắc", each a whole literal; sentences insert the names, so only these literals and the chip text join `XIDACH_STRINGS`. No diacritics in comments of the copy file.
- **Dialog:** `LotteryDialog`; `scrimCloses={false}` in `waiting` and while a request runs. Focus: first field on open; the body when the focused control has gone. Errors are `role="alert"` with `aria-invalid` and `aria-describedby`. The "lose up to" line is linked to the submit button and is not live. The countdown is `role="timer"`, not live. One polite region tells the banker "Bình joined. 2 players." once.
- **Chip:** "Back to xì dách · 32 s", `data-xidach-chip`, while an own round is live and no sheet is open. Fixed 56 px above the pet battle chip's position on both breakpoints, so they never overlap.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `sheet.test.ts` › sheetFor | Every status × role × intent; a lost open found by a read; another room |
| › tableButton | Each null reason; cap absent, 0 and positive; reveal; own round |
| › merge, followMine | Answers in both orders for each step; same progress; other round; `last` with the same and another id |
| › forms | Defaults for balances 0, 1, 2, 59, 60 and null; each issue at its exact limit; empty, "1.5", spaces, very large |
| `table-api.test.ts` | Paths, bodies, shape checks of optional keys, `cap`, `Retry-After`, network and access errors |
| `round-flow.test.ts` › lost answers | Same id and body on retry; server terms shown; id changes after a definite answer; retry finds an ended round |
| › close in flight | Open closed before the answer, after a lost answer, and with a bet already placed; a bet closed in flight is never cancelled |
| › cancel, deal | First bet wins the race; lost cancel sent twice at most; deal repeated, lost, `no_bets` |
| › dispose | One cancel without a bet, none with one; no read after dispose |
| `OpenView`, `BetView`, `WaitingView` `.test.tsx` | All texts and numbers; disabled reasons linked; locked fields; a player's sheet contains no other bet and no bank |
| `copy/xidach.test.ts` | Every open, bet, cancel and deal code has a text; "kiosk", "item" and "post a message" never appear |
| `no-literals.test.ts` | Extended list; the stale check covers it |
| `sheets/page.test.tsx` | Not found in production and in test mode, demo not loaded; loads in development |

Vitest runs in Node without a DOM, so hooks and focus are checked on the demo page and recorded in impl-log.

## Approach
1. Start after SIM-284 is merged; check its final types against *UI contract*.
2. Pure code with tests (`sheet.ts`), copy, fixtures.
3. `table-api.ts`, `round-flow.ts` with a fake API.
4. Views, then hooks and host.
5. Demo page `/dev/xidach/sheets?state=open|bet|bet-no-cap|bank-used|waiting|waiting-bets|waiting-player|refusal|lost|ended|chip`: the real hooks and host over a fake `XidachApi`, with no map. Buttons on the page stand for the table button. It carries `DEMO_FIXTURE_MARKER`, like the pet battle demo. Calls are listed on `window.xidachCalls`, so a Playwright run can show that a lost open sends the same id twice.
6. All Checks. Screenshots of open, bet, waiting (both roles), refusal and lost at 390 px and on desktop, under `work/tickets/SIM-285/screenshots/`, linked in the PR body.

**R1:** `src/ui` and `src/lib` only, no server import. **R4:** pet battle files are imported, not moved. **R5:** new logic has tests.

## Specialist input used
- Frontend consult: **adopted:** files and names, two reads, `createBattleSync` as is, merge order, ids, demo path, fixtures through `roundViewFor`, no chain after dispose. **Changed:** the safety poll runs during the whole own round, not only past a deadline (simpler, one read per 10 s). **Not adopted:** cancel on `pagehide`, because the spec says closing the tab ends nothing.
- UX consult: **adopted:** one sheet, layouts, prefills, refusal texts, chip apart from the pet battle chip, locked fields after a lost answer. **Changed:** without `betCap` the form stays usable, because SIM-284 says it can be absent for a member who may bet. Automatic reopening moves to SIM-286.

## Assumptions
- SIM-285 runs after SIM-284 and owns **Deal** (settled). The board already lists the dependency.
- A cancelled round does not say why, so one text covers "cancelled" and "nobody bet".
- `/api/xidach/me` is read once per check-in page load, also while the game is off, as pet battles do.
- **Hotspots:** SIM-284 also edits `no-literals.test.ts` and `copy/api.ts`; SIM-286 extends `sheet.ts`, `useXidach.ts`, `XidachHost.tsx`, `table-api.ts`, `copy/xidach.ts` and the demo; SIM-287 adds map copy to `copy/xidach.ts`; SIM-292 edits `src/ui/copy/`. Order: 284, 285, 286, 287.

## Blocking questions
None. For Ming, with defaults (not blocking):
1. The open sheet starts with lowest 1, highest 10 and bank 60, lower with a smaller balance. **Default: yes.**
2. Going to another simap page while waiting without a bet cancels the round; closing the browser tab does not, and the bank then returns after at most 60 s. **Default: yes.**

## Split proposal
**One PR recommended.** Estimate: about 1,250 production lines, 250 demo and fixture lines and 750 test lines. That is over the 400-line guide, but similar to SIM-265 and SIM-283, and nothing is reachable by users.

Moving parts to SIM-286 does not help: Deal is about 30 lines, and SIM-286 is an M itself. If a smaller diff is wanted, the clean cut is **SIM-285** (`sheet.ts`, `table-api.ts`, `round-flow.ts`, both hooks with tests; about 750 lines, no screenshots) and **SIM-285.1** (host, views, copy, demo; about 500 lines).
