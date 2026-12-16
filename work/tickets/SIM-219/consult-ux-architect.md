# Consult — ux-architect (SIM-219)

**Findings**
- Backend is ready. `GET /api/lottery` (`src/app/api/lottery/route.ts`) settles due draws, then returns `LotteryStateDto` (`src/lib/lottery/types.ts`). That DTO has `serverNow`, `enabled`, `pointsOn`, `settings`, `kiosk` (room and tile), `kioskClosed`, `selling`, `closing`, `results` (10), `myResults`, `settling` and `maxTicketsPerMember`. `POST /api/lottery/tickets` takes `BuyTicketsInput` and returns `BuyTicketsResponse`; its refusals are `draw_closed` (with a `NextDrawDto`), `too_far`, `not_checked_in_here`, `number_taken` and `ticket_cap`.
- The DTO has no "near" flag. The server checks proximity only on buy (`src/server/lottery/near.ts`). The UI must compute near from the member's PRE-09 position using the pure `isNearKiosk` and `memberTile` in `src/lib/lottery/near.ts`. Those are in lib, so the UI may import them under R1.
- `useRoomEvents` already routes the `lottery` signal to `onLottery` (`src/ui/checkin/useRoomEvents.ts:40`). `CheckinPage` has not wired it (only `onMusic` at line 199).
- Model to copy:
  - `src/ui/roomlayout/JukeboxOverlay.tsx` is a native `<button data-map-jukebox aria-haspopup="dialog">` over the sprite.
  - `src/ui/music/MusicPanel.tsx` is a `<dialog>` with `showModal()`, `useId` titles, a scrim-click guard, and focus return to the `[data-map-jukebox]` trigger.
  - `src/ui/portal/PortalTabs.tsx` hosts the Cookies tab, which renders `src/ui/points/PointsTabView.tsx` (a `Card` stack). The SiLoteri card fits after `CookieShortcutCards`.
- `src/ui/gaming/` holds only the Admin settings (`gaming-api.ts`, `gaming-state.ts`, `SiLoteriSection.tsx`); `src/ui/copy/gaming.ts` has admin copy only. The `kiosk.lottery` overlay does not exist yet. SIM-220 owns the map art and LED, but the click target is needed here.

**Recommendations**
1. **Structure (AC1).** Make one pure `LotteryPanelView` plus a `useLottery` hook, the same split as MusicPanelView/useMusicPanel. Put a `LotteryApi` in `src/ui/gaming/lottery-api.ts`, copy in `src/ui/copy/gaming.ts` (or a new `lottery.ts`), and pure state in `src/ui/gaming/lottery-state.ts`. Reuse the same view in a `<dialog>` (kiosk) and a `Card` (My Portal, `readOnly`, no Buy area).
2. **Kiosk trigger.** Add `KioskOverlay`, a copy of JukeboxOverlay with `data-map-kiosk`. It works for anyone viewing, checked in or not, and never moves the character. Return focus to it on close.
3. **Panel order.** Everything below is visible to any viewer unless it says otherwise.
   - Header: "SiLoteri" with the fun-only line "Just for fun. Cookies have no cash value."
   - Jackpot (large, `toLocaleString`), "Draw #N, HH:mm UTC+7" and the countdown, ticket price, and "Tickets sold: …" if the DTO gives it.
   - Commitment hash, truncated with a copy button and the full value in a `<code>` that wraps (`break-all`).
   - "My tickets this draw": members only, as chips of three digits, with the count against 500.
   - Buy area or "Walk up to the kiosk to buy".
   - Last 10 results as a `<ul>`. Each row is a disclosure button (`aria-expanded`) showing the number, winners, and prize per winner, with winner names only when `winners` is non-null. Expanded, it shows the salt, the hash, and one line saying SHA-256 of `orgId:drawNo:NNN:salt`.
4. **Near/far.** Show Buy only when all of these hold: checked in, the kiosk's room matches `kiosk.roomId`, `isNearKiosk(...)` is true, `selling` is non-null, SiLoteri is `enabled`, and points are on. Otherwise show the single line "Walk up to the kiosk to buy" (spec GAM-05). Recompute on each positions refresh. If the server still answers `too_far` or `not_checked_in_here`, show the matching copy and keep the form. A disabled Buy needs a visible reason in text, linked with `aria-describedby`.
5. **Countdown.** Compute `offset = Date.parse(serverNow) - Date.now()` at each fetch and tick once a second with `setInterval`, using a pure `remaining(drawAt, now+offset)` (unit-testable). Stop ticking while the tab is hidden. Put `aria-hidden` on the ticking text, and keep an `sr-only` `role="timer"` or `aria-live="off"` line that updates only at the thresholds 5 min, 1 min and "sales closed". When sales close (`drawAt − 60 s`), disable Buy with the reason "Sales closed for this draw". When the countdown reaches 0, refetch once, then once more after a short delay while `settling` is true. Announce the result once in a polite live region ("Draw #12: 472").
6. **Number picker.** Use `inputmode="numeric"`, `maxLength=3`, a label per row ("Ticket 1 number"), and "Add number" and "Random" buttons. Strip non-digits and keep the leading zeros (store strings only). Random picks a number not already held (`myTickets` plus the pending rows), using `crypto.getRandomValues`. Validate against duplicates in the draft and in `myTickets`, and against `myRemaining`. Show the total (n × price) and the balance, with "Not enough cookies" when short. Use one `requestId` per submit attempt, reuse it on a retry, and rotate it after success. On `draw_closed`, switch to the returned `NextDrawDto`, keep the draft, and show a notice. On success, update from `BuyTicketsResponse` and refetch.
7. **Updates (AC2).** Wire `onLottery` to refetch in `CheckinPage`, with a coalescing guard (one in-flight request). Add a 15 s polling fallback, not 5 s, that runs only while the panel or card is mounted and visible. If the existing hook exposes a connection state, poll only while it is down. Otherwise poll with a longer interval when signals are healthy. My Portal has no room signal, so use a plain refetch on mount, on focus, and on the countdown end.
8. **Switched off.** Pending draw: "No new tickets. Draw #N still settles at HH:mm" (keep the countdown and the results; no Buy area). After it: "SiLoteri is closed" with the old results still readable. Also cover `kioskClosed` / `kiosk: null` ("Kiosk not placed", no "Go to the kiosk" link) and `pointsOn === false`.
9. **My Portal card.** Show it only when `enabled`, or when `myTickets` are held in a pending draw. It shows the jackpot, the next draw time with countdown, my tickets, and my last results (`myResults`). The "Go to the kiosk" link goes to the check-in view of `kiosk.roomId`. There is no Buy control.
10. **390 px.** The dialog is `w-[min(32rem,100vw-1rem)]` with `max-h-[100dvh]` and inner scroll; numeric rows are in a `grid-cols-[1fr_auto]` layout; the hash uses `break-all`; touch targets are at least 44 px. The results table collapses to a stacked list. No horizontal scroll.
11. **Keyboard and screen reader.** A native `<dialog>` gives focus trap and Esc. Use `aria-labelledby` for the title, and focus the heading or the first control on open. Every control has a text label. Make the status messages (errors and purchase success) `role="status"` or `role="alert"` only where they carry meaning. Honour `prefers-reduced-motion`; this ticket adds no animation.
12. **Tests (R5).** Add unit tests for pure `isBuyVisible`, `remaining`, number sanitising and duplicate checks, the switched-off copy states, and the card rendering with no Buy control (a view test like `PortalTabs.test.tsx`).

**Risks**
- `/api/lottery` triggers settlement. Polling from many open viewers is load, so poll at 15 s or slower only while visible, and coalesce.
- Position freshness (PRE-09): the client's near check may disagree with the server. Treat the server as authoritative.
- Two surfaces sharing one view could leak Buy into My Portal. Make `readOnly` a required prop and add a test.
- Clock skew: always use the `serverNow` offset, never `Date.now()` alone.
- R7: a late 401 on buy would re-send. Keep the `requestId` stable across the apiFetch re-send (D168).
- `CheckinPage.tsx` is large. Keep the additions small (a `useLottery` hook and one overlay).

**Open questions** (defaults)
- Where does the near position come from in the UI? Default: reuse the PRE-09 positions already held in `CheckinPage`, passed down as props.
- Is the commit hash always visible? Default: yes, truncated with copy and an expand.
- Is the polling interval 15 s? Default: yes, only while the panel is mounted and the tab is visible.
- Does the portal card also show the "my last results" list? Default: yes, 3 rows with a "show 10" expander.
- Where does the buy-mode character pose (GAM-04) go? Default: out of scope for this ticket, so move it to SIM-220 or a follow-up.
