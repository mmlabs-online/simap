Status: READY

# Plan — SIM-265: Battle sheet for the two fighters (GAM-09, GAM-11)

**In short**
- Two PRs. **SIM-265** (planned here): the arena button and the challenge, waiting and accept sheets, with the shared sync code. **SIM-265.1** (outlined under *Split proposal*): the match and result sheet.
- Client only: no endpoint, migration or High path. Predicted tier: Medium.
- SIM-264 is planned, not built. This plan uses its contract unchanged and cannot be implemented until SIM-264 is merged.
- Members see nothing new until an Admin turns battles on, and production has no switch for that until SIM-267.

## Scope summary
From `docs/spec-v1.md` §6:
- **GAM-09** *Open a challenge*: "A **Battle** button floats on the arena on the near member's own screen. It opens a sheet with the member's pet, the balance, the stake (whole cookies) and what is left of today's cap. [...] The challenger may cancel; closing the waiting sheet cancels too; it expires after 2 minutes (OQ-346)."
- **GAM-09** *Accept*: "Another near member sees **Accept** and confirms the same stake ("Stake 10 cookies? The winner takes 20.")."
- **GAM-09** *No pet*: "A member with no pet equipped sees "Equip a pet to battle" with a link to the picker (POR-06)."
- **GAM-09** *Refusals* and *Idempotent* (D168).
- **GAM-11** *Updates*: "Each change sends a data-free `battle` room signal (D93) and viewers re-read the match. While the signal stream is down the two fighters' browsers poll every 2 s and other viewers use the PRE-06 fallback."
- **GAM-12**: "The stake sheets say "Just for fun. Cookies have no cash value.""
- D236, D36 (copy files), PTS-11 (cookie wording).

For SIM-265.1: GAM-11 *Fighter's sheet* and *Reduced motion and accessibility*; GAM-09 *Give up*; GAM-10 *Leaving* ("A fighter who comes back sees the running match and can go on").

## Acceptance criteria → verification
Unit tests run with `pnpm test`. There is no jsdom (`vitest.config.ts:16`), so logic is tested as pure functions or controllers with fake timers, and views as static markup.

| # | Criterion | PR | How the reviewer verifies it |
|---|---|---|---|
| 1 | A near member sees **Battle** and can open a challenge with a stake; the sheet shows the pet, the balance and what is left of today's cap; cancelling or closing the waiting sheet cancels the challenge. | 265 | `src/lib/pet-battle/sheet.test.ts` *arenaButton*, *stakeIssue*; `src/ui/roomlayout/ArenaOverlay.test.tsx`; `src/ui/pet-battle/StakeViews.test.tsx`; `src/ui/pet-battle/battle-flow.test.ts` *cancel*. Demo `?state=challenge`, `waiting`, `button`. |
| 2 | Another near member can accept after confirming the same stake; every GAM-09 refusal shows a clear message, and a member with no pet gets a link to the picker. | 265 | `StakeViews.test.tsx` *accept*, *no pet*; `src/ui/copy/pet-battle.test.ts` *every refusal has its own message*; `battle-flow.test.ts` *accept*. Demo `?state=accept`, `no-pet`, `refusal`. |
| 3 | The match sheet shows both pets, HP as hearts with a number, the round, the countdown, three moves with what each beats, "Choosing" or "Ready", past moves, the pot and **Give up** with a confirmation. | 265.1 | `src/lib/pet-battle/phase.test.ts`; `src/ui/pet-battle/MatchView.test.tsx`; demo states. |
| 4 | The end shows the result and the cookies won, lost or returned; a fighter who reloads during a match returns to it. | 265.1 | `src/ui/pet-battle/ResultView.test.tsx`; `sheet.test.ts` *resume*. |
| 5 | Keys 1, 2, 3 choose a move while the sheet has focus; each round's start and result are announced once; moves differ by icon and word; it works at 390 px and with reduced motion. | 265.1 | `src/lib/pet-battle/keys.test.ts`, `announce.test.ts`; `MatchView.test.tsx`; 390 px and reduced-motion screenshots. The SIM-265 sheets are also checked at 390 px. |
| 6 | The stake sheets say "Just for fun. Cookies have no cash value." | 265 | `StakeViews.test.tsx` *both stake sheets carry the line*. |
| 7 | Nothing shows while battles are off in the org. | 265 | `sheet.test.ts` *arenaButton: null when `enabled` is false*; `RoomMap.test.tsx` *no arena button without `presenceView.arena`*. |
| 8 | The demo page is not in production. | 265 | `src/app/dev/pet-battle/page.test.tsx` (production and test mode call `notFound` and never load the demo). |

Rows 7 and 8 come from the planning request, not from the ticket.

## Ming verification after merge
These need two signed-in members. In production they are possible only after SIM-267; before that, on a local run (`pnpm dev`) with battles turned on.
1. **SIM-265:** A opens a challenge and B, near the arena, sees **Accept** without reloading. A closes the waiting sheet and the button on B's screen goes back to **Battle**.
2. **SIM-265:** B accepts and A's waiting sheet changes by itself.
3. **SIM-265.1:** a full match, one member on a real phone; reload one browser during a round and the match comes back; give up once.

## Files to create / modify
SIM-265 only. No file is on a High path.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/sheet.ts` | Create (pure): `sheetFor`, `arenaButton`, `stakeIssue`, `mergeBattle`, `nextBattleWake` | AC 1, 2, 7; logic outside React | No |
| `src/lib/sprites/arena.ts` | Add `ARENA_HEADROOM` (16) and `arenaRect(fixtures, specs)` returning `{tileX, tileY, w, h}`, using `footprintAtSpec` as `jukeboxRect` does (`src/lib/music/falloff.ts:21-29`) | Near check; the room read carries no tile | No |
| `src/lib/sprites/placement.ts` | `art.arena` returns `list.arena`, the footprint box, as for the kiosk (`:155,269,841-845,1057`) | Button position; SIM-266 needs it | No |
| `src/lib/sprites/kiosk.ts` | `kioskBuyAnchor` takes an optional `headroom` (default `KIOSK_HEADROOM`) | One anchor function for both fixtures | No |
| `src/ui/roomlayout/ArenaOverlay.tsx` | Create: the pixel button above the arena (`data-map-arena`), modelled on `KioskBuyButton` (`KioskOverlay.tsx:52-80`), with a `lift` for SIM-266's label | AC 1, 2 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `presenceView.arena?: { button: "battle" \| "accept" \| null; onPress; lift? }`; pass `art.arena`; render the overlay after the kiosk's (`:176-183,514-549,888-895`) | AC 1, 2 | No |
| `src/ui/checkin/useRoomEvents.ts` | Optional `onBattle` handler and dispatch | GAM-11 *Updates* | No |
| `src/ui/checkin/CheckinPage.tsx` | `refetch.battle` in both places (`:209-231,269-278`), one `usePetBattle` call, `presenceView.arena`, and `<PetBattleHost>` in all three returns (`:744,758,871`) | Wiring only | No |
| `src/ui/gaming/LotteryDialog.tsx` | Optional `closeLabel`, `fallbackFocus` (default `[data-map-kiosk]`), `scrimCloses` (default true); handle a native `close` | Reuse the shell; the lottery sheets keep their behaviour | No |
| `src/ui/pet-battle/battle-api.ts` | Create: all eight SIM-264 calls except settings; shape checks; never throws (as `lottery-api.ts:137-194`) | AC 1, 2 | No |
| `src/ui/pet-battle/battle-sync.ts` | Create: `createBattleSync`, one reader used by both hooks | GAM-11 *Updates* | No |
| `src/ui/pet-battle/useRoomBattle.ts` | Create: the room read of the shown room | Button state; SIM-266 reuses it | No |
| `src/ui/pet-battle/battle-flow.ts` | Create: open, accept and cancel controller | AC 1, 2 | No |
| `src/ui/pet-battle/usePetBattle.ts` | Create: own state (`/me`, `/[id]`), intent, flow, page events | One hook for `CheckinPage` | No |
| `src/ui/pet-battle/PetBattleHost.tsx` | Create: the one dialog and the return chip | AC 1, 2 | No |
| `src/ui/pet-battle/StakeViews.tsx` | Create pure views: `StakeView` (open, accept, no pet), `WaitingView`, `EndedView`, `StartedView` (placeholder until SIM-265.1) | AC 1, 2, 6 | No |
| `src/ui/pet-battle/PetFigure.tsx` | Create: a pet by its sprite key, with `petOps` and `PreviewCanvas` (as `PixelLookPicker.tsx:82-89`) | AC 1; reused by SIM-265.1 | No |
| `src/ui/pet-battle/battle-fixtures.ts` | Create: one fixture per view type | Tests and demo; reused by SIM-266 | No |
| `src/ui/copy/pet-battle.ts` | Add `map`, `sheet` and `refusals`; keep the settings copy as it is | D36 | No |
| `src/app/dev/pet-battle/page.tsx`, `PetBattleDemo.tsx` | Create the demo page | Screenshots | No |
| Test files under **Tests to write** | Create or extend | R5 | No |
| `work/tickets/SIM-265/screenshots/*` | Add | UI PR rule in `CLAUDE.md` | No |

Not touched: `src/server/**`, `src/app/api/**`, `db/**`, `src/ui/gaming/GamingSettingsPage.tsx`, `src/ui/copy/api.ts`.

## Data model / migration
None.

## API contract
No endpoint change. The client uses these SIM-264 endpoints and the types of `src/lib/pet-battle/view.ts` as planned there.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/pet-battles?roomId=` | — | `RoomBattleState` | 404 | any member |
| GET | `/api/pet-battles/me` | — | `MyBattleState` | — | any; not called for D86 accounts |
| GET | `/api/pet-battles/[id]` | — | `BattleAnswer` | 404 | fighter |
| POST | `/api/pet-battles` | `{requestId, roomId, stake}` | `BattleAnswer` | SIM-264 *Open* | member |
| POST | `/api/pet-battles/[id]/accept` | `{requestId}` | `BattleAnswer` | SIM-264 *Accept* | member |
| POST | `/api/pet-battles/[id]/cancel` | no body | `BattleAnswer` | 404, 409 `challenge_gone`, 422 | challenger |
| POST | `/api/pet-battles/[id]/moves`, `/give-up` | see SIM-264 | `BattleAnswer` | see SIM-264 | fighter; first used by SIM-265.1 |

**Notes on that contract** (nothing blocks; SIM-264's plan is unchanged)
- `cancelled` carries no reason. A challenger whose recheck failed sees the same text as after any other cancellation.
- `forfeit` covers both giving up and two missed rounds, so the copy says "forfeited" for both.
- `cookies` is net (+stake for a win) while the pot is 2 × stake. The result names the pot and never prints both numbers.
- Turning battles on or off is not listed among the changes that signal. An open page learns of it at its next read; the server refuses in between.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/pet-battle/sheet.test.ts` › *arenaButton*: near and free → battle; near and another's open challenge → accept; null when far, D86, `enabled` false, no arena, another's match running, or own battle live | AC 1, 2, 7 |
| … › *stakeIssue*: empty, 0, 1.5, above max, above daily left, above balance, exact limits allowed; same order as the server | AC 1 |
| … › *sheetFor*: every intent and status pair, including no pet, own challenge expired or cancelled, accepted while waiting | AC 1, 2 |
| … › *resume*: own open challenge on load opens the waiting sheet | AC 1 |
| … › *mergeBattle*: an older answer never moves status, round, `past`, `yourMove` or `opponentReady` back; another match id wins only with a later `serverNow` | Stale reads |
| … › *nextBattleWake*: `expiresAt`, `deadlineAt`, none when ended | GAM-10 *No scheduler* |
| `src/lib/sprites/arena.test.ts` › *arenaRect*: 3 × 2 footprint, none placed, placed at the room edge | Near check |
| `src/lib/sprites/placement.test.ts` › extend: *`list.arena` only with `art.arena`, null without an arena, ops unchanged* | Button, SIM-266 |
| `src/lib/sprites/kiosk.test.ts` › extend: *default headroom unchanged; a given headroom moves the anchor* | No kiosk regression |
| `src/ui/roomlayout/ArenaOverlay.test.tsx` › *label per state, dialog hint, 44 px target, click calls `onPress`, null without an arena* | AC 1, 2 |
| `src/ui/roomlayout/RoomMap.test.tsx` › extend: *arena button only with `presenceView.arena`* | AC 7 |
| `src/ui/checkin/useRoomEvents.test.ts` › extend: *`battle` calls only `onBattle`; absent handler calls nothing* | GAM-11 |
| `src/ui/pet-battle/battle-api.test.ts` › *paths, exact bodies, bad shape → `internal`, `cap` and `remaining` read, network error has a null status, `keepalive` on the page-hide cancel* | AC 1, 2 |
| `src/ui/pet-battle/battle-sync.test.ts` › *one read in flight plus one follow-up; wake after the boundary; retry at 0.5, 1, 2 s while overdue; poll only when asked and visible; a hung read is aborted after 4 s; late answers after `stop` are dropped; start, stop, start works (Strict Mode)* | GAM-11 *Updates* |
| `src/ui/pet-battle/battle-flow.test.ts` › *open*: same `requestId` after an unknown outcome, a new one after a refusal | D168 |
| … › *cancel*: button, X and Escape; closed before the open answer arrives; open answer lost → `/me` then cancel; failed cancel retried, then read; 409 `challenge_gone` → the match | AC 1 |
| … › *dispose cancels an own open challenge, never a running match; does nothing with no challenge* | AC 1, Strict Mode |
| … › *accept*: success, each refusal, challenge replaced meanwhile | AC 2 |
| `src/ui/pet-battle/StakeViews.test.tsx` › *pet, balance, left today, stake*; *accept shows both amounts*; *no pet links to `/portal` and has no confirm*; *both stake sheets carry the line*; *waiting shows the countdown and the closing note*; *refusal is an alert and keeps the stake* | AC 1, 2, 6 |
| `src/ui/copy/pet-battle.test.ts` › *every refusal has its own message; `too_far` and `not_checked_in_here` differ from the kiosk and chat texts; 1 cookie and 2 cookies* | AC 2, PTS-11 |
| `src/app/dev/pet-battle/page.test.tsx` › *production and test mode call `notFound` and never load the demo; development renders it* (as `src/app/dev/arena/page.test.tsx`) | AC 8 |

## Approach
**1. Where the consults differ**

| Point | Decision | Why |
|---|---|---|
| Scrim press while waiting | Ignored, also during a match. Honoured on the stake, accept and result sheets. | The spec cancels when the sheet *closes*. A stray tap beside a phone dialog should not cancel. X, Escape and the button still do. |
| Close button while waiting | The sheet closes at once and the cancel runs at page level. If the cancel answers `challenge_gone`, read `/me` and open the match. | One rule for X, Escape and **Cancel challenge**. Keeping the sheet open would break when the browser closes the dialog natively. |
| Cancel on unmount | Yes, from the page hook, never from the sheet's effect cleanup. | Leaving the page closes the waiting sheet. The page hook has no challenge yet at the Strict Mode remount, so nothing is cancelled there. |
| Arena button labels | **Battle** and **Accept** only. | A fighter always has the return chip, wherever they stand, so "Waiting", "Your match" and "Your battle" on the arena are not needed. |
| Return chip | Shown whenever the own battle is live and its sheet is closed. Text: "Return to your battle". | "Only when the arena is off screen" needs scroll tracking and gives no benefit. |
| Phase source | Server instants only, with the rules in *SIM-265.1* below. | Both consults agree on the main points; the final-reveal rule needed one wording. |
| Keys while the give-up question is open | 1, 2, 3 keep working (UX). | The 8 s keep running, and the keys cannot confirm giving up. |
| `popin` behind `motion-safe` | Not needed. | `globals.css:359-367` already removes every animation under reduced motion. |
| Stake input | − / number / +, starting at 1. | Both agree. |

**2. Claims checked in the code**
- `createLotterySync` drops boundaries that have passed (`lottery-sync.ts:70`), polls at 15 s and has no timeout: a new reader is right.
- `kioskNearFor` depends only on a rectangle (`panel.ts:63-71`), and the own tile is already kept per room (`CheckinPage.tsx:526-544`): reuse both.
- The dialog's close label and focus fallback are lottery-only (`LotteryDialog.tsx:35,65`).
- The pet picker is on the Profile tab, whose link is plain `/portal`: `portalTabHref("/portal", "profile")` (`portal-state.test.ts:136`).
- `CheckinPage` returns early for the seat-request and welcome cards (`:744,758`). A fighter who checked out and reloads lands there, so the host must render in every return.
- `apiFetch` passes `keepalive` through (`fetch.ts:52`).

**3. Reading**
- `createBattleSync` takes a read function, a wake function, a margin and a poll period. Two instances:

| | Room (`useRoomBattle`) | Own (`usePetBattle`) |
|---|---|---|
| Reads | room state | `/me`; `/[id]` once when a followed battle is no longer in `/me` |
| Active | the shown room has an arena in its loaded layout | once per page load; then while a battle is live or a stake sheet is open |
| Signal `battle`, stream ready | re-read | re-read while active |
| Wake after `expiresAt` or `deadlineAt` | 1000 ms | 250 ms |
| Poll | 30 s while the stream is down (as `POSITIONS_POLL_MS`) | 2 s unless the stream is live **and** the battle is in the shown room |

- Neither polls in a hidden tab. Both read when it is shown again.
- Rooms without an arena cost no request. D86 accounts never call `/me`.
- Every answer, from reads and from POSTs, goes through `mergeBattle`.

**4. Challenge flow**
- Opening the stake or accept sheet reads `/me` for the pet, balance, `maxStake` and `dailyLeft`.
- `requestId` handling reuses `submitOutcome` and `nextRequestId` (`src/ui/points/request-id.ts`).
- Closed while the open request is in flight: remember it, and cancel when the answer arrives with status `open`.
- Open answer lost and the sheet closed: read `/me` and cancel the own open challenge. Never re-send the open. The 2-minute expiry covers the rest; no cookies are held.
- Tab close: `pagehide` sends the cancel with `keepalive`, best effort. Never cancel on `visibilitychange`, and never give up automatically.
- A change of shown room closes the stake and accept sheets only, never a waiting sheet.
- `already_in_battle` re-reads `/me` and offers **Open it**.

**5. Dialog.** One `LotteryDialog` stays mounted across states. On a native `close` event it calls `onClose` only when the element is really closed (`!el.open`), so the programmatic close and reopen in Strict Mode does not cancel anything. Unavailable buttons use `aria-disabled` with a visible reason (`LotteryBuySheet.tsx:166-181`).

**6. After acceptance (SIM-265 only).** Both fighters see `StartedView`: "The battle has started." This is reachable only where battles are on, which production's Gaming page does not offer. If neither fighter chooses, the match ends void and both stakes are returned. SIM-265.1 removes this view.

**7. Copy.** Use the UX consult's texts for these states and its full refusal table, typed as a complete record of the GAM-09 codes. Other codes fall back to `apiErrorMessage`. Amounts go through `cookies()`.

**8. Hidden while off.** `arenaButton` returns null unless the room's `enabled` is true. The switch itself is shown only in development (`GamingSettingsPage.tsx:41-46`) until SIM-267; this ticket does not touch it. A match already running stays reachable after battles are turned off, as GAM-08 requires.

**9. Demo page.** `/dev/pet-battle?state=button|challenge|no-pet|accept|waiting|refusal|ended&reduced=1`, with fixtures and a fixed server time. The import stays inside the `NODE_ENV === "development"` branch, as in `src/app/dev/arena/page.tsx`. `state=button` renders `RoomMap` with a placed arena. Screenshots: button, challenge, accept, waiting, no pet and one refusal; challenge and accept also at 390 px.

**What SIM-266 reuses (it must not build these again)**

| Piece | Built in |
|---|---|
| `onBattle` and `refetch.battle` | SIM-265 |
| `useRoomBattle` (called once in `CheckinPage`; pass its snapshot down), `battle-api`, `battle-sync`, `mergeBattle` | SIM-265 |
| `arenaRect`, `art.arena`, `list.arena`, `ArenaOverlay` with `lift` | SIM-265 |
| `copy/pet-battle.ts`, `battle-fixtures.ts`, the demo page | SIM-265, extended by SIM-265.1 |
| `phaseAt`, `Hearts`, `MoveIcon` and move names, outcome lines | SIM-265.1 |

**Rules:** R1 (UI calls `/api/*` only; types from `src/lib`), R4, R5, R6 (roles are not decided here), D36.

**Order of work:** lib → sprites and overlay → API and sync → flow → views and copy → `CheckinPage` → demo and screenshots.

## Specialist input used
**Frontend consult**
- Adopted: pure logic file, page-level flow, one coalescing reader with abort and overdue retry, `mergeBattle`, `art.arena`, dialog generalisation, resume rules, uploaded pets through `uploadedRefsOf([], petKeys)`.
- Changed: arena labels, scrim, keys during the give-up question (table above). The wake margin is 250 ms for fighters only, so spectators do not all read at the boundary.

**UX consult**
- Adopted: sheet states, 390 px layout, copy, refusal table, icons, focus and announcement rules, dialog `onClose` handling.
- Changed: no cancel on unmount → cancel from the page hook; chip rule; no `motion-safe` gate; the win text (below).

## Assumptions
1. **SIM-264 is not implemented.** Its `plan.md` is the contract. If its merged types differ, update this plan before coding.
2. Two tabs of one member: closing the waiting sheet in either cancels.
3. Reloading while waiting usually cancels the challenge, because the tab close does. If the cancel is lost, the waiting sheet returns.
4. The `/me` read runs once per check-in page load in every org, also while battles are off, because a running match must be found then too.
5. The own character does not turn to the arena while a sheet is open; no criterion asks for it.

**Hotspots:** SIM-266 also edits `RoomMap.tsx`, `CheckinPage.tsx` and the copy file, so it should start after SIM-265.1. SIM-264 adds `"battle"` to `ROOM_SIGNAL_KINDS` and the new codes to `copy/api.ts`; this ticket only uses them.

**Questions for Ming** (not blocking; the default applies if there is no answer)

| # | Question | Default |
|---|---|---|
| 1 | Split into SIM-265 and SIM-265.1? | Yes |
| 2 | Should a tap outside the waiting sheet be ignored instead of cancelling the challenge? | Yes, ignored |
| 3 | Does leaving the check-in page or closing the tab cancel a waiting challenge? | Yes, best effort for a closed tab |
| 4 | Does a running match reopen by itself only on the check-in page? | Yes |

## Blocking questions
None.

## Split proposal
**Two PRs.** Together they are well over the 400-line guide: I estimate 900 to 1,000 non-test lines for SIM-265 and 600 to 700 for SIM-265.1. Splitting is safe because production cannot turn battles on until SIM-267. Cutting SIM-265 further would leave a button that opens nothing.

**Board changes for the orchestrator:** create SIM-265.1 (depends on SIM-265); make SIM-266 and SIM-267 depend on SIM-265.1. SIM-265 then closes AC 1, 2 and 6 of the ticket, and SIM-265.1 closes AC 3, 4 and 5.

**SIM-265.1 — exact cut**
- *Create:* `src/lib/pet-battle/phase.ts`, `keys.ts`, `announce.ts`; `src/ui/pet-battle/MatchView.tsx`, `ResultView.tsx`, `FighterCard.tsx`, `Hearts.tsx`, `MoveButtons.tsx` (with `MoveIcon`).
- *Extend:* `sheet.ts`, `usePetBattle.ts`, `PetBattleHost.tsx`, the copy file, the fixtures, the demo (`ready`, `choose`, `chosen`, `reveal`, `give-up`, `win`, `lose`, `draw`, `void`), `src/lib/icons.ts` (`bolt`, `favorite`, `shield`, `swords`, alphabetical), and `src/ui/gaming/useServerNow.ts` (optional interval, default 1000 ms; the match uses 250 ms).
- *Remove:* `StartedView`.

*Phase rules (`phaseAt(battle, serverMs)`), settled here*

| Status and time | Phase |
|---|---|
| running, before `round.opensAt`, `past` empty | get ready |
| running, before `round.opensAt`, `past` not empty | reveal `past.at(-1)` |
| running, before `round.deadlineAt` | choose, or chosen when `yourMove` is set |
| running, from `round.deadlineAt` | resolving, until the next read |
| finished, `past.at(-1).resolvedAt === result.endedAt`, before `endedAt + SHOW_MS` | final reveal |
| finished, otherwise (give-up, late reload) | result |

*Other settled points*
- A tapped move shows at once and reverts on refusal. After a network error the same move is sent again. After `round_closed`, re-read; if that round is still open on the server clock, send it once more, else show the message.
- Closing a running match only hides it; the chip brings it back. It never gives up.
- Give up asks inline, with focus on **Keep fighting**. Escape closes the question first. If the match ends meanwhile, show the result.
- `/me` on page load opens a live match by itself, once per match id. Remember dismissed ids for the life of the page.
- One polite live region for the dialog's life. Messages are keyed by match, round and type; after a reload only the current state is announced. The countdown is not live.
- Keys: `event.key` 1 to 3, then `Digit` or `Numpad` codes. Ignore repeats, modifiers and text inputs.
- Move buttons use `aria-disabled`, since a disabled focused button loses focus and stops the keys. Moves and **Give up** sit in the pinned footer: three equal columns at 390 px.
- Win text: "You won! You take the pot of {2n} cookies." A loss names the lost stake; a draw or void match says the stake was returned.

*Tests by criterion*

| AC | Test files |
|---|---|
| 3 | `phase.test.ts` (each row above and each boundary), `MatchView.test.tsx`, `Hearts.test.tsx` |
| 4 | `ResultView.test.tsx` (win, loss, forfeit both ways, draw, void), `sheet.test.ts` *resume* |
| 5 | `keys.test.ts`, `announce.test.ts` (once per round, merged result and start, seeded after a reload), `MatchView.test.tsx` *icon and word, `aria-disabled`* |
