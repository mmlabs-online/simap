# Consult — frontend-developer (SIM-219)

**Findings**

- **Server is done.** `GET /api/lottery` (`src/app/api/lottery/route.ts`) returns `LotteryStateDto` (`src/lib/lottery/types.ts`). Its fields are `serverNow`, `enabled`, `pointsOn`, `settings`, `kiosk` (roomId, code, tileX/Y), `kioskClosed`, `selling`, `closing`, `results` (last 10, each with salt, number and hash), `myResults`, `settling` and `maxTicketsPerMember`. It is `tier: "user"`, so any member can read it. It calls `settleDue` first. `POST /api/lottery/tickets` takes `BuyTicketsInput` (requestId, drawId, numbers, expectedPrice).
- **Draw state.** `selling` is the draw open for sales. `closing` is the draw whose sales have closed but which is not settled yet. Each carries `myTickets`, `myRemaining`, `commitment` and `jackpot`. Neither ever carries the number or salt.
- **Signal.** The `lottery` room signal exists in `src/lib/realtime/signal.ts`. `buy.ts:267` and `settle.ts:264` call `notifyRoom(..., kiosk.roomId, "lottery")`. `useRoomEvents` (`src/ui/checkin/useRoomEvents.ts`) already has an optional `onLottery` handler, but `CheckinPage.tsx:194-205` does not pass it yet. The signal reaches only viewers of the kiosk's room.
- **Map-object panel pattern (jukebox).**
  - `src/ui/roomlayout/JukeboxOverlay.tsx` is a transparent `<button aria-haspopup="dialog">` laid over `list.jukebox`, a rect that `placement.ts` returns when `art.jukebox` is set.
  - `CheckinPage.tsx:446-476` keeps `musicOpen` state and passes `presenceView.jukebox = {playing, onOpen}`. `RoomMap.tsx` renders the overlay.
  - The panel is `src/ui/music/MusicPanel.tsx` with `useMusicPanel` and a `*-api.ts` factory built on `apiFetch`.
- **Kiosk placement.** `placement.ts` already tracks `JUKEBOX_KEY` in its loop (~lines 774, 959). `KIOSK_KEY` (`src/lib/sprites/kiosk.ts`) has no rect or overlay yet. The LED and animation work is SIM-220, but the click target is in SIM-219.
- **Near check.** `src/lib/lottery/near.ts` is pure (`isNearKiosk`, `KIOSK_REACH = 2`, Chebyshev distance) and is already in `lib`, so the UI can import it. The server (`src/server/lottery/near.ts`) rechecks on every buy and uses in-memory positions. The client has its own tile in `positions.own` and `hold.positions` in `CheckinPage`.
- **Gaming UI.** `src/ui/gaming/gaming-api.ts` covers the settings endpoint only. It shows the house pattern: a result-returning factory, a `readView` type guard, and `ApiAccessError` mapped to a code. The copy file `src/ui/copy/gaming.ts` and the `Card` and `Button` primitives already exist.
- **My Portal → Cookies.** The tab is `PointsTab` in `src/ui/points/PointsTab.tsx`, shown by `PortalPage.tsx:54`. `PointsTabView.tsx` (pure) takes ReactNode slots (`crossOrg`, `sent`), so a new `lottery` slot fits the pattern. It must be a separate hook, not part of the points hook, because of R6.
- **Time.** Draw times are UTC+7 (spec), and `serverNow` is in the state DTO. The countdown must use `serverNow` minus the client clock offset taken at fetch time.

**Recommendations**

1. **`src/lib/lottery/panel-state.ts`** (pure, with tests), covering the acceptance criteria and the Test plan items "panel state, near/far, countdown":
   - `panelMode(state, viewer)`: `closed` (disabled, no pending draw), `pending-only` ("No new tickets; draw #N still settles at HH:mm"), `viewing`, `walk`, `buy`.
   - `canBuy`: near and checked in here, enabled, `pointsOn`, not super-admin, with reasons for sales closed, short balance or over the limit.
   - `countdown(drawAt, serverNow, fetchedAtLocal, nowLocal)`.
   - `clientOffset`, `buyTotal` and `randomFree(held, picked)`.
   - Pad three-digit numbers and validate them against `/^\d{3}$/`.
2. **`src/ui/gaming/lottery-api.ts`** (`createLotteryApi(apiFetch)`) with `get()` and `buy()`. It validates the response shape (`readState`), keeps `requestId` stable across retries (D168; reuse `src/ui/points/request-id.ts`), and on `draw_closed` returns the next draw so the UI re-asks.
3. **`useLotteryState(api, {roomId, live})`.** It refetches on `onLottery`, on `onReady`, after a successful buy, and at about the settle time. It polls as a fallback while the stream is down, with a slow safety-net poll while live, mirroring `useRoomMusic(..., {live})`. Wire `onLottery`, `onReady` and `refetch.current.lottery` into `CheckinPage.tsx:190-205`.
4. **Overlay and panel.** Add `KioskOverlay.tsx` beside `JukeboxOverlay.tsx`, plus a `kiosk` rect in `placement.ts` gated like `art.jukebox`. `LotteryPanel` is a dialog that anyone viewing can open. It has:
   - a jackpot header with "Just for fun. Cookies have no cash value.";
   - a countdown in `aria-live="off"`, with the settled result announced once through a separate `role="status"` region;
   - the commitment hash;
   - "my tickets" as chips;
   - results with an expandable verify section (number, salt, hash, one-line how to check);
   - a Buy area only when `canBuy`, otherwise "Walk up to the kiosk to buy".
   The Buy area has three-digit inputs (`inputMode=numeric`, `maxLength=3`), Random, the total and balance, and disabled reasons. At 390 px the dialog is full-width and the inputs stack. Copy goes in `src/ui/copy/lottery.ts` (or extend `gaming.ts`). Note that `gaming.ts` is currently Admin-settings copy.
5. **Near on the client.** Compute it from the member's own tile with `isNearKiosk`, as a UX hint only. The server stays authoritative: map `too_far`, `not_checked_in` and `not_checked_in_here` to messages, and refetch the state after a refusal. Because the position can lag, do not hide the Buy area for a pixel's difference. Hysteresis is unnecessary.
6. **Portal card.** Add `SiLoteriCard` (read-only: jackpot, next draw and countdown, my tickets, my last `myResults`, and a "Go to the kiosk" link built from `kiosk.roomCode`, where the check-in route exists). Add a `lottery?: ReactNode` slot to `PointsTabView` and render it from `PointsTab` through `useLotteryState` without a roomId, polling only. Show it when `enabled`, or when `selling`/`closing` holds `myTickets` after switch-off. It has no Buy control.
7. **Tests.** Cover pure panel-state and countdown (vitest), the API type guard, and the view in a jsdom render (follow `MusicPanel.test.tsx`). Cover the Buy area absent when far, `draw_closed` retry, and the card hidden when off with no pending tickets. Run `pnpm check:layers`, `typecheck` and `test`.

**Risks**

- The `lottery` signal is emitted only to kiosk-room viewers, so the My Portal card can't rely on it and must poll. A slow poll of about 30 s plus a refetch at `drawAt` meets "within a few seconds" only for the panel in the kiosk's room.
- The client's idea of "near" can disagree with the server's in-memory position (for example after a server restart). The server refuses with `too_far`, so handle the refusal gracefully and don't charge.
- The countdown can skew if it uses the client clock, so use the `serverNow` offset. A draw can also be `settling` for a moment after `drawAt`, so show "Drawing…" rather than a negative time.
- Winner names come only from `results[].winners` (null when hidden). Never infer them from other fields, and keep `number` and `salt` out of unsettled state (GAM-07).
- Super-admin accounts have no member row and cannot buy (422 `not_allowed`): hide Buy for them.
- The `RoomMap`/`placement.ts` change touches golden snapshots (`placement.golden.test.ts.snap`). Keep the `kiosk` rect opt-in so existing snapshots stay unchanged.

**Open questions (defaults)**

1. Does the Cookies section show a "Go to the kiosk" link when the kiosk room is disabled or the kiosk is absent? Default: hide the link.
2. Where does the portal card sit within the Cookies tab? Default: below the points card and shortcut cards, above History.
3. Should the poll fallback interval be fixed? Default: 5 s while the stream is down, 30 s as a safety net while live, plus a refetch at `drawAt` + 1 s.
4. Is Random limited to numbers the member doesn't hold? Default: yes, per GAM-03. If none are free, disable Random.
5. How many tickets can one request buy? Default: 1 to `myRemaining`, entered as a list of fields with an "add" control (not a free-text list).
6. Does the "buying pose" (the character faces the kiosk while the panel is in buy mode) belong here or in SIM-220? Default: SIM-220 (animation).

Files: `/home/user/wt-SIM-219/src/lib/lottery/types.ts`, `/home/user/wt-SIM-219/src/lib/lottery/near.ts`, `/home/user/wt-SIM-219/src/ui/checkin/CheckinPage.tsx`, `/home/user/wt-SIM-219/src/ui/checkin/useRoomEvents.ts`, `/home/user/wt-SIM-219/src/ui/roomlayout/JukeboxOverlay.tsx`, `/home/user/wt-SIM-219/src/ui/music/MusicPanel.tsx`, `/home/user/wt-SIM-219/src/ui/points/PointsTabView.tsx`, `/home/user/wt-SIM-219/src/ui/portal/PortalPage.tsx`, `/home/user/wt-SIM-219/src/ui/gaming/gaming-api.ts`.
