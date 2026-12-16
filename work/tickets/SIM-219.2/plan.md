Status: READY

# Plan — SIM-219.2: SiLoteri read-only card in My Portal → Cookies (GAM-05)

## Scope summary
Spec GAM-05 (`docs/spec-v1.md` §6, lines 3252–3265), as quoted in `work/tickets/SIM-219/plan.md`:
> - **My Portal → Cookies** (Ming: "chỉ xem"): … a read-only SiLoteri card … (slice 2)
> - Copy says "Just for fun. Cookies have no cash value." on the panel and the card. Keyboard-operable,
>   screen-reader labelled (the countdown is not announced every second; the result is announced once), works at 390 px.

Ticket scope: "`SiLoteriCard` (no Buy form import), `lottery` slot in `PointsTabView`, `useLotteryState` polling in `PointsTab`, card copy in `src/ui/copy/lottery.ts`." Ticket goal: "jackpot, next draw and countdown, my tickets, my last results, a link to the kiosk; no buying." D210 (amended 2026-12-16). Out of scope: anything SIM-219 shipped (kiosk, panel, Buy, signals).

Split section of SIM-219's plan (lines 277–291) is followed, adjusted to the merged code:
- `useLotteryState(api, { active, live })` exists (`src/ui/gaming/useLotteryState.ts:16`), returns `{ snapshot, status, errorCode, refresh }`; `snapshot = { state, clock }`.
- Reusable parts exist in `src/ui/gaming/LotteryParts.tsx`: `JackpotBlock` (l.14), `DrawCountdown` (l.29), `MyTickets` (l.59). `ResultsList` (l.134) shows public results, not `myResults`, so the card needs its own small `MyResults` list.
- `lotteryState()` / `draw()` fixtures in `src/ui/gaming/lottery-fixtures.ts`.
- Pure helpers in `src/lib/lottery/panel.ts`: `panelMode`, `headlineDraw`, `drawPhase`, `myTicketGroups`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The card shows while SiLoteri is on, or while I hold tickets in a pending draw after switch-off. | `panel.test.ts › siLoteriCardVisible` (on → true; off, no tickets → false; off with tickets in `closing`/`selling` → true; points off + no tickets → false). `SiLoteriCard.test.tsx › hidden / shown` renders null or the card accordingly. |
| 2 | No Buy control in My Portal (test); the kiosk link is hidden when no kiosk is placed or its room is closed. | `SiLoteriCard.test.tsx › has no Buy control` (no `Buy` button, no number inputs, no "Random"); `› kiosk link` (present with `/checkin?room=R1`; absent for `kiosk: null` and `kioskClosed: true`). `pnpm check:layers` plus a grep test: `SiLoteriCard.tsx` does not import `LotteryBuyForm`/`useLotteryBuy`. |
| 3 | Keyboard and screen-reader accessible; works at 390 px. | Test: card is a `<section aria-labelledby>` with an `h2`; countdown text `aria-hidden` with an sr-only static line (reused `DrawCountdown`); "Show all" is a real `<button aria-expanded>`; link is an `<a>`. 390 px: layout is a single column with `min-w-0` and `break-words` (reviewer reads classes; Ming check below). |

## Ming verification after merge
- Open My Portal → Cookies on a phone (about 390 px wide) with SiLoteri on: the card fits, no horizontal scroll, the link opens the kiosk's room on check-in. Switch SiLoteri off while holding a ticket: the card stays until the draw settles, then disappears.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/gaming/SiLoteriCard.tsx` (new) | `SiLoteriCardView` (pure, props `state`, `serverMs`) and `SiLoteriCard` container (props `snapshot`, `status`; calls `useServerNow(clock, true)`). Uses `JackpotBlock`, `DrawCountdown` (only when `panelMode === "open"` and a phase exists), `MyTickets(myTicketGroups(s))`, `MyResults` (first 3 of `state.myResults`, "Show all" toggle for the rest), the fun line, and a Next `Link` to `checkinRoomHref("/checkin", kiosk.roomCode, null)` (from `@/lib/room-switcher`), hidden when `kiosk === null \|\| kioskClosed`. Pending mode shows `copy.pending(...)` like the panel. Returns null when not visible; `status === "error"` with no snapshot renders nothing (card is optional, no alert). No Buy imports. | Slice 2 core | No |
| `src/ui/gaming/SiLoteriCard.test.tsx` (new) | Static-markup tests (see below) | AC1–3 | No |
| `src/lib/lottery/panel.ts` | Add `siLoteriCardVisible(s)` = `(s.enabled && s.pointsOn) \|\| myTicketGroups(s).length > 0`, and `splitMyResults(rows, showAll, limit = 3)` returning `{ shown, hiddenCount }`. | Pure logic first | No |
| `src/lib/lottery/panel.test.ts` | Tests for the two helpers | Rule 6 | No |
| `src/ui/copy/lottery.ts` | Add `card: { title, kiosk: "Go to the kiosk", myResults: "My last results", noMyResults, myResultRow(drawNo, time), myResultNumber, won(prize), lost, showAll(n), showFewer }`. Reuse `fun`, `pending`, `closed`. | D36 copy location | No |
| `src/ui/points/PointsTabView.tsx` | `lottery?: ReactNode` prop; render `{p.lottery}` after `<CookieShortcutCards />` (l.46), before the History card. | Slot | No |
| `src/ui/points/PointsTabView.test.tsx` | `renders the lottery slot when given` (same pattern as the crossOrg test, l.27) | Slot test | No |
| `src/ui/points/PointsTab.tsx` | Create `createLotteryApi(apiFetch)` (memo), `useLotteryState(lotteryApi, { active: true, live: false })`, pass `lottery={<SiLoteriCard snapshot=… status=… />}`; add a `window` `focus` listener calling `refresh()`. | Polling 15 s while visible plus boundary re-reads come from the existing sync (`lottery-sync.ts`) | No |

## Data model / migration
None.

## API contract
None. Reuses the existing SiLoteri state read via `createLotteryApi` (`src/ui/gaming/lottery-api.ts:112`). If the state endpoint is refused with `points_off`/`lottery_off`, the hook yields `status: "error"` and the card stays hidden.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `panel.test.ts › siLoteriCardVisible` | on; off + no tickets; off + pending tickets (closing and selling); on with points off |
| `panel.test.ts › splitMyResults` | 0, 3, 4 rows; `showAll` true/false; hiddenCount |
| `SiLoteriCard.test.tsx › renders jackpot, countdown, my tickets, fun line` | AC content |
| `SiLoteriCard.test.tsx › hidden when off and no tickets` | AC1 |
| `SiLoteriCard.test.tsx › shown when off with tickets in a pending draw` (pending line, no countdown) | AC1 |
| `SiLoteriCard.test.tsx › has no Buy control` | AC2 |
| `SiLoteriCard.test.tsx › kiosk link shown with room href; hidden for kiosk null and kioskClosed` | AC2 |
| `SiLoteriCard.test.tsx › my results: 3 rows, Show all button with aria-expanded, won/lost text` | content, AC3 |
| `SiLoteriCard.test.tsx › labelled section, countdown aria-hidden with sr-only line` | AC3 |
| `PointsTabView.test.tsx › renders the lottery slot when given` | slot |

Domain-focus edge cases: ticket numbers keep leading zeros (use `"007"` in the fixture); the draw time is UTC+7 (via the reused `drawTimeLabel`).

## Approach
1. Add the two pure helpers and tests in `panel.ts`.
2. Add card copy to `lottery.ts`.
3. Build `SiLoteriCard.tsx` from the existing parts (R1: ui imports lib and ui only; `@/lib/room-switcher` is lib).
4. Add the slot in `PointsTabView`, wire `PointsTab` (polling, focus refresh), write tests.
5. Run `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm format:check`.

R3/R6/R7: no env, no server code, no route changes. The card shows only own tickets from the org-scoped state read.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Hotspots: `src/ui/copy/lottery.ts` may also be touched by SIM-220 (kiosk art, LED, draw moment); expect an additive rebase. `PointsTab.tsx` / `PointsTabView.tsx` carry no other known open edits.
- The Cookies tab is hidden while points are off (`src/ui/portal/portal-state.ts:16`), so "pending tickets after switch-off" is reachable here only when SiLoteri (not points) was switched off. The kiosk panel covers the points-off case. `siLoteriCardVisible` still accepts it for safety.
- The card polls whenever the Cookies tab is mounted (`active: true`); SiLoteri on or off is decided from the state read, not a separate settings call.
- The "Show all" toggle is local state (`useState`) in the card; static-markup tests cover the collapsed state, and the pure `splitMyResults` covers the expanded logic.

## Blocking questions
None.

## Split proposal
None. Estimated about 250 production lines plus about 250 test lines.
