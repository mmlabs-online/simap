Status: READY

# Plan — SIM-219: SiLoteri panel at the kiosk and read-only section in My Portal (GAM-05)

This plan covers **slice 1**: the kiosk panel and the shared lottery state layer. Every acceptance criterion of the
ticket is in slice 1. The My Portal → Cookies card is **slice 2**, a short follow-up built on the same layer (see
`## Split proposal`; its files are listed there so it can be planned in minutes).

## Scope summary
Spec `docs/spec-v1.md` §6 GAM-05 (lines 3252–3265):
> - **Panel** (from the kiosk): jackpot, draw no. and draw time (UTC+7) with a live countdown, ticket price, the open
>   draw's commitment hash, "my tickets this draw" (members only), and the last 10 results (draw no., time, number,
>   winning ticket count, prize per winner, winner names when shown; OQ-278). Each settled result can expand to its
>   number, salt and hash with a one-line "how to check" (OQ-262).
> - **Buy** in the panel only when GAM-03 *Where* holds: number fields (three digits, leading zeros kept),
>   **Random**, the total in cookies and the member's balance, disabled with a reason when short, over the 500-ticket
>   limit or during sales close. Away from the kiosk the panel shows "Walk up to the kiosk to buy" instead of the Buy area.
> - **My Portal → Cookies** (Ming: "chỉ xem"): … a read-only SiLoteri card … (slice 2)
> - Copy says "Just for fun. Cookies have no cash value." on the panel and the card. Keyboard-operable,
>   screen-reader labelled (the countdown is not announced every second; the result is announced once), works at 390 px.

GAM-04 (lines 3239–3240), the click target only. Art, LED, buying pose and draw moment are SIM-220:
> - **Open.** Clicking or keyboard-activating the kiosk opens the SiLoteri panel (GAM-05) for anyone viewing the room,
>   checked in or not, as the jukebox does (PRE-14). It never moves the character; walking there is PRE-09.

GAM-04 switched-off panel copy (lines 3236–3238):
> SiLoteri off: while a draw with tickets is still pending … the panel says "No new tickets. Draw #12 still
> settles at 16:00"; after it … the panel says "SiLoteri is closed".

GAM-03 *Where* (lines 3206–3210): an active check-in in the kiosk's room and the own character within **2 tiles**
(Chebyshev, OQ-275). "The Buy button shows only then; the server checks again on every buy." GAM-03 *What*: Random is
"a random number the member does not already hold in this draw". GAM-03 *Pay*: on `draw_closed` "the browser re-asks
for the next draw; nothing is charged". GAM-03 *Idempotent* (D168): a re-send with the same request id writes nothing
new. GAM-03 *Who*: super-admin grant accounts cannot buy (422 `not_allowed`).

GAM-02 *Settlement without a scheduler* (lines 3182–3189): "Browsers showing the kiosk or a SiLoteri view call at the
countdown's end, so the result shows on time while anyone is looking. … sends a data-free `lottery` signal (D93) so
viewers re-read."

GAM constraints (line 3128–3129): "the kiosk panel may use pixel styling like the music panel. Words in
`src/ui/copy/gaming.ts` and `src/ui/copy/lottery.ts` (D36)". Line 3117–3118: "The UI says 'Just for fun. Cookies have
no cash value.'"

D210 (9): "Buying requires the member's own character near the kiosk (default within 2 tiles); only then the Buy
button shows; anyone viewing can click the kiosk to open the SiLoteri panel". D210 (b) OQ-263: switching off stops
new purchases only; pending draws still settle. D210 (g): sales close 1 minute before the draw.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Anyone viewing can open the panel; only a near, checked-in member sees Buy. | `RoomMap.test.tsx › kiosk button renders only with presenceView.kiosk`; `KioskOverlay.test.tsx` (click opens, no kiosk → null, never a walk: it is a `<button>` so `onStageClick` ignores it); `panel.test.ts › buyGate` cases (far → `walk`, checked in elsewhere → `check_in`, not checked in → `check_in`, super-admin → `super_admin`, off → `closed`, no kiosk / kiosk room closed → `no_kiosk`, near + here + on + selling → show); `panel.test.ts › nearKiosk` (2 tiles in, 3 out, diagonal, fractional walk tile rounded); `LotteryPanel.test.tsx › Buy area only when gate shows, else "Walk up to the kiosk to buy"`; `CheckinPage` wiring read in the diff (kiosk opens for every viewer, `viewer.near` from `onListenerTile`). Local run: open the kiosk as a non-checked-in user (panel, no Buy), check in, walk next to it (Buy appears), walk away (Buy disappears). |
| 2 | Buying updates jackpot and my tickets for everyone viewing within a few seconds. | `lottery-sync.test.ts` (signal refresh coalesces to one in-flight read plus one follow-up; poll every 15 s only while the stream is down and the tab visible; no poll while live; boundary re-reads at sales close + 1 s and draw time + 1 s; `settling` retry ×3 at 2 s); `CheckinPage` diff: `onLottery` and `onReady` call `lottery.refresh`; `lottery-buy-flow.test.ts › success refetches and clears the draft`. Server already signals the kiosk room on buy (`src/server/lottery/buy.ts:267`) and settle (`settle.ts:264`). Local run: two browsers in the kiosk room, one buys, the other's jackpot changes within ~1 s (live stream). |
| 3 | Keyboard and screen-reader accessible; works at 390 px. | `LotteryPanel.test.tsx`: dialog has `aria-labelledby`; countdown text `aria-hidden` with a static sr-only "Draw #N at HH:mm (UTC+7)" line; one polite live region; each number input has a visible label "Ticket N number", `inputmode="numeric"`, `maxlength="3"`; a disabled Buy carries `aria-disabled` and `aria-describedby` to its visible reason; each result row is a `<button aria-expanded aria-controls>`; the hash is in `<code class="break-all">`. `clock.test.ts › countdownCue` (announces only at 5 min, 1 min). Local run: Tab through the panel, Esc closes, focus returns to the kiosk button; DevTools at 390 px: no horizontal scroll, touch targets ≥ 44 px. |

## Ming verification after merge
- Buy as two members on two real devices in the kiosk room (ticket Test plan "Manual: buy as two members").
- The panel on a real phone (390 px class) and with a screen reader (VoiceOver or TalkBack): countdown is not read every second, the result is read once.

## Files to create / modify
No file matches a High path in `loop.config.md`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/clock.ts` (new) | `ServerClock`, `clockFrom`, `serverNowMs`, `msUntil`, `formatCountdown`, `countdownCue`, `drawTimeLabel` | Countdown from server time, skew-free (GAM-05); reused by SIM-220's LED and roll | no |
| `src/lib/lottery/clock.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/lottery/panel.ts` (new) | `panelMode`, `headlineDraw`, `drawPhase`, `buyGate`, `nearKiosk`, `myTicketGroups`, `newResult` | Panel state, near/far (ticket Test plan) | no |
| `src/lib/lottery/panel.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/lottery/picker.ts` (new) | `sanitizeDigits`, `draftNumbers`, `draftIssues`, `buyBlock`, `randomFree` | Number fields, Random, disabled reasons (GAM-05 *Buy*) | no |
| `src/lib/lottery/picker.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/sprites/kiosk.ts` | Add `kioskPlaced(fixtures)` | The check-in page fetches lottery state only in the kiosk's room | no |
| `src/lib/sprites/kiosk.test.ts` (new) | Unit test for `kioskPlaced` | R5 | no |
| `src/lib/sprites/placement.ts` | `art.kiosk?: true` → `DrawList.kiosk?: Rect \| null` (footprint box), mirroring `art.jukebox` at lines 122–123, 232–233, 774–778, 959 | Click target position; opt-in so golden snapshots stay unchanged | no |
| `src/lib/sprites/placement.test.ts` | One `describe("kiosk draw list (SIM-219)")` beside the jukebox block at line 1749 | R5 | no |
| `src/ui/copy/lottery.ts` (new) | All panel copy (and slice 2's card copy later) | D36; spec names `lottery.ts` | no |
| `src/ui/gaming/lottery-api.ts` (new) | `createLotteryApi(fetcher, perfNow)`: `state()`, `buy()`, `readState` guard | Typed calls; refusals with status for D168 | no |
| `src/ui/gaming/lottery-api.test.ts` (new) | Unit tests with a fake fetcher | R5 | no |
| `src/ui/gaming/lottery-sync.ts` (new) | `createLotterySync` (coalesced reads, poll fallback, boundary timers), like `createRoomMusicSync` | AC2; settle-at-countdown-end (GAM-02) | no |
| `src/ui/gaming/lottery-sync.test.ts` (new) | Fake timers | R5 | no |
| `src/ui/gaming/useLotteryState.ts` (new) | React wrapper over the sync; the shape SIM-220 consumes | Shared state hook | no |
| `src/ui/gaming/useServerNow.ts` (new) | 1 s tick of `serverNowMs` while active and the tab is visible | Live countdown | no |
| `src/ui/gaming/lottery-buy-flow.ts` (new) | `settleBuy(result, ctx)` → effects (message, refetch, balance, draft, request id, next draw) | Refusal handling, D168 | no |
| `src/ui/gaming/lottery-buy-flow.test.ts` (new) | Unit tests | R5 | no |
| `src/ui/gaming/useLotteryBuy.ts` (new) | Draft rows, request id, balance read, submit | Buy area state | no |
| `src/ui/gaming/LotteryParts.tsx` (new) | `JackpotBlock`, `DrawCountdown`, `MyTickets`, `ResultsList` (pure views) | Shared by the panel and slice 2's card | no |
| `src/ui/gaming/LotteryBuyForm.tsx` (new) | Pure Buy area view | GAM-05 *Buy* | no |
| `src/ui/gaming/LotteryPanel.tsx` (new) | `LotteryPanelView` (`<dialog>`) + `LotteryPanel` (mounts only while open) | GAM-05 *Panel* | no |
| `src/ui/gaming/LotteryPanel.test.tsx` (new) | `renderToStaticMarkup` view tests (pattern: `src/ui/music/MusicPanel.test.tsx`) | R5, AC1, AC3 | no |
| `src/ui/roomlayout/KioskOverlay.tsx` (new) | `<button data-map-kiosk aria-haspopup="dialog">` over `list.kiosk` (copy of `JukeboxOverlay.tsx`) | GAM-04 *Open* | no |
| `src/ui/roomlayout/KioskOverlay.test.tsx` (new) | Pattern: `JukeboxOverlay.test.tsx` | R5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.kiosk?: { onOpen }` (after line 143); pass `kiosk: true` to `buildDrawList` when given (line 420 area, plus memo deps line 427–442); render `<KioskOverlay>` after the jukebox overlay (line 684–691) | Click target on the check-in map | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | `describe("RoomMap kiosk")` like lines 141–174 | R5 | no |
| `src/ui/checkin/CheckinPage.tsx` | Lottery api, `useLotteryState`, near tracking, `lotteryOpen`, `presenceView.kiosk`, signal wiring (lines 187–207, 243–251), `onListenerTile` composition (line 486), render `<LotteryPanel>` beside `<MusicPanel>` (line 813) | Wiring | no |

## Data model / migration
None.

## API contract
None. The UI uses the existing endpoints unchanged:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery` | — | `LotteryStateDto` (`src/lib/lottery/types.ts:66`) | 200, 503 | any member (`tier: "user"`) |
| POST | `/api/lottery/tickets` | `BuyTicketsInput` | `BuyTicketsResponse` (201, replay 200) | 409 `points_off` `lottery_off` `no_kiosk` `not_checked_in` `price_changed` `draw_closed` (+`next`); 422 `not_allowed` `not_checked_in_here` `too_far` `number_taken` `not_enough_points` `ticket_cap` (+`cap`, `remaining`); 404; 400 | any member; server rechecks *Where* |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/clock.test.ts › clockFrom adds half the round trip, clamps it to 2 s, rejects an unparseable serverNow` | Skew-free server time |
| `clock.test.ts › serverNowMs advances with perf time, not the wall clock` | Clock |
| `clock.test.ts › msUntil is negative after the target` | Countdown |
| `clock.test.ts › formatCountdown: 3725000 → "1:02:05", 65000 → "01:05", 400 → "00:01" (ceil), ≤ 0 → null` | Countdown text |
| `clock.test.ts › countdownCue fires once when crossing 5 min and 1 min, never on a later tick, never on the first reading` | SR: not announced every second |
| `clock.test.ts › drawTimeLabel: same UTC+7 day "16:00"; other day "15 Dec, 16:00"; across UTC+7 midnight (17:30Z is the next day)` | Domain focus: UTC vs UTC+7 |
| `src/lib/lottery/panel.test.ts › panelMode: open / pending (off with a closing or selling draw) / closed (off, nothing pending) / points off counts as off` | Switched-off states (OQ-263) |
| `panel.test.ts › headlineDraw prefers closing over selling` | Close minute |
| `panel.test.ts › drawPhase: selling before salesCloseAt, salesClosed until drawAt, drawing after drawAt or while settling` | Sales close boundary (exact ms) |
| `panel.test.ts › buyGate: every reason in order and the show case` | AC1 near/far |
| `panel.test.ts › nearKiosk: 2 tiles in, 3 out (both axes), diagonal 2/2 in, null tile or kiosk out, fractional tile rounded` | OQ-275 |
| `panel.test.ts › myTicketGroups: closing and selling groups, empty groups dropped` | My tickets this draw |
| `panel.test.ts › newResult: null on first state, the new results[0] when its id changes, null when unchanged` | One-time result announcement; SIM-220 roll trigger |
| `src/lib/lottery/picker.test.ts › sanitizeDigits strips non-digits, keeps leading zeros, caps 3` | Leading zeros |
| `picker.test.ts › draftIssues: incomplete ("47"), duplicate in draft, already held; empty rows ignored` | Validation |
| `picker.test.ts › buyBlock order: sales_closed, empty, invalid, cap (count > remaining), short (total > balance); null balance never blocks` | Disabled reasons |
| `picker.test.ts › randomFree never returns a held or drafted number, returns null when all 1000 are taken, is uniform via rejection (fake uint16 sequence)` | GAM-03 Random |
| `src/ui/gaming/lottery-api.test.ts › state() returns the state with sent/received perf times; malformed body → internal` | Guard |
| `lottery-api.test.ts › readState rejects missing arrays, wrong draw shapes, a non-boolean enabled` | Guard |
| `lottery-api.test.ts › buy() posts the exact body; 201 and 200 (replay) are ok; draw_closed carries next; ticket_cap carries remaining; network error → status null; ApiAccessError → status null` | D168 inputs |
| `src/ui/gaming/lottery-sync.test.ts › refresh coalesces (one in flight, one follow-up)` | Load (UX risk) |
| `lottery-sync.test.ts › polls every 15 s only while not live and visible; stops when live` | AC2 fallback |
| `lottery-sync.test.ts › schedules one re-read at the next boundary + 1 s (sales close, draw time); hidden tab skips it and re-reads on visible` | Settle at countdown end |
| `lottery-sync.test.ts › settling: retries 3 times at 2 s, then waits for a signal` | Settle lag |
| `lottery-sync.test.ts › stop() clears timers and drops a late answer; a failed read keeps the last state` | Lifecycle |
| `src/ui/gaming/lottery-buy-flow.test.ts › success: clears the draft, new request id, balance from the response, refetch, success message` | AC2, D168 |
| `lottery-buy-flow.test.ts › draw_closed with next: keeps the draft, targets next, notice, refetch, new id` | GAM-03 *Pay* |
| `lottery-buy-flow.test.ts › too_far / not_checked_in / not_checked_in_here / no_kiosk / lottery_off / points_off: error, refetch, draft kept` | Server authoritative |
| `lottery-buy-flow.test.ts › number_taken, ticket_cap (remaining in text), price_changed: refetch; not_enough_points: balance re-read` | Refusals |
| `lottery-buy-flow.test.ts › unknown outcome (status null or 5xx) keeps the same request id` | D168 |
| `src/ui/gaming/LotteryPanel.test.tsx › loading, error with Retry` | States |
| `LotteryPanel.test.tsx › open: jackpot, "Draw #N", time (UTC+7), price, full commitment in <code>, fun line` | GAM-05 *Panel* |
| `LotteryPanel.test.tsx › Buy area only when gate shows; otherwise "Walk up to the kiosk to buy"` | AC1 |
| `LotteryPanel.test.tsx › pending: "No new tickets. Draw #12 still settles at 16:00", no Buy; closed: "SiLoteri is closed", results still listed` | OQ-263 |
| `LotteryPanel.test.tsx › results: winners only when non-null, else the count; verify section ids and aria-expanded` | OQ-265, GAM-07 |
| `LotteryPanel.test.tsx › a11y: dialog labelled, countdown aria-hidden + sr-only line, input labels and attrs, aria-describedby on a disabled Buy` | AC3 |
| `LotteryPanel.test.tsx › super-admin: no "My tickets", no Buy` | GAM-03 *Who* |
| `src/ui/roomlayout/KioskOverlay.test.tsx › positions over list.kiosk, label, click calls onOpen, no kiosk → null` | GAM-04 *Open* |
| `src/ui/roomlayout/RoomMap.test.tsx › kiosk button renders only with presenceView.kiosk` | AC1 |
| `src/lib/sprites/placement.test.ts › list.kiosk is the footprint box with art.kiosk, absent without, null in a room without one; ops unchanged` | Opt-in rect |
| `src/lib/sprites/kiosk.test.ts (new) › kioskPlaced true only with a kiosk.lottery fixture` | Fetch gate |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Approach
1. **Pure lib (R1: lib → lib only).**
   - `clock.ts`. `type ServerClock = { serverMs: number; atPerf: number }`.
     `clockFrom({ serverNow, sentAtPerf, receivedAtPerf })` = `{ serverMs: Date.parse(serverNow) + clamp(rtt, 0, 2000) / 2, atPerf: receivedAtPerf }`, null if unparseable.
     `serverNowMs(c, nowPerf) = c.serverMs + (nowPerf - c.atPerf)` (perf time, so wall-clock changes and skew do not matter; same idea as `anchorFrom` in `src/lib/music/sync.ts:41`).
     `msUntil(iso, c, nowPerf)`; `formatCountdown(ms)` rounds seconds up and returns null for ≤ 0; `countdownCue(prevMs, ms)` returns `"5min" | "1min" | null`.
     `drawTimeLabel(iso, serverMs)` reuses the UTC+7 `checkinTime` (`src/lib/presence/whos-here.ts:30`) and adds "d MMM, " when the UTC+7 date differs (`workDateUtc7`).
   - `panel.ts`:
     - `panelMode(s)`: `open` when `enabled && pointsOn && selling`; else `pending` when `closing ?? selling` exists; else `closed`.
     - `headlineDraw = closing ?? selling`.
     - `drawPhase(d, serverMs, settling)`.
     - `buyGate(s, viewer)` with `viewer = { checkedInRoomId: string | null; near: boolean; superAdmin: boolean }`, checks in order:
       1. mode not `open` → `closed`
       2. kiosk null or `kioskClosed` → `no_kiosk`
       3. `superAdmin` → `super_admin`
       4. `checkedInRoomId !== kiosk.roomId` → `check_in`
       5. `!near` → `walk`
       6. otherwise `{ show: true }`
     - `nearKiosk(tile, kiosk)` = `isNearKiosk({ x: Math.round(tile.x), y: Math.round(tile.y) }, { x: kiosk.tileX, y: kiosk.tileY, w: 1, h: 1 })`, the same rect as `src/server/lottery/near.ts:62`.
     - `myTicketGroups`; `newResult(prev, next)`.
   - `picker.ts`:
     - Numbers are strings only, never parsed.
     - `draftNumbers(rows)` drops empty rows.
     - `buyBlock({ rows, held, remaining, price, balance, phase })` returns `"sales_closed" | "empty" | "invalid" | "cap" | "short" | null`.
     - `randomFree(taken, nextUint16)` builds the free list and picks with rejection sampling: accept `u` when `u < floor(65536/len)*len`, then take `free[u % len]`.
     - The UI passes a `crypto.getRandomValues`-backed `nextUint16`.
   - `kiosk.ts`: `kioskPlaced(fixtures) = fixtures.some(f => f.sprite === KIOSK_KEY)`.
2. **Placement rect.** In `buildDrawList`, add `kiosk?: true` to `art` and `kiosk?: Rect | null` to `DrawList`. Set `kioskBox` in `emitItem` like `jukeboxBox` (line 776) and return it only when `art.kiosk` (line 959). This adds no draw ops, so the golden snapshots stay unchanged.
3. **API** `src/ui/gaming/lottery-api.ts`:
   - Own `call` in the `gaming-api.ts` style that returns `status` (null for a thrown fetch or `ApiAccessError`).
   - `state()` stamps `sentAtPerf`/`receivedAtPerf` like `room-music-api.ts:31-47` and guards the body with `readState`.
   - `buy(input)` sends `{ requestId, drawId, numbers, expectedPrice }`.
   - Error body: read `code`, and also `next` (validated as `NextDrawDto` or null) and `remaining`.
4. **Sync + hooks.**
   - `createLotterySync({ api, perfNow, isVisible, setTimer, clearTimer, onState })` with `start()`, `stop()`, `refresh()`, `setLive(b)`, `visible()`, `dispose()`.
   - Constants: `LOTTERY_POLL_MS = 15_000`, `BOUNDARY_MARGIN_MS = 1000`, `SETTLE_RETRY_MS = 2000`, `SETTLE_RETRIES = 3`.
   - `useLotteryState(api, { active, live })` returns `{ snapshot: LotterySnapshot | null; status: "idle" | "loading" | "ready" | "error"; errorCode: string | null; refresh: () => void }`, with `LotterySnapshot = { state: LotteryStateDto; clock: ServerClock }` exported from `useLotteryState.ts`.
   - `useServerNow(clock, active)` returns `number | null`. It ticks with a 1 s `setInterval`, paused while `document.visibilityState !== "visible"`, and resumes on `visibilitychange`.
5. **Buy.**
   - `settleBuy(r, ctx)` maps every code in the API contract to effects. The request id uses `submitOutcome` and `nextRequestId` from `src/ui/points/request-id.ts` (D168: the same id after an unknown outcome).
   - `useLotteryBuy({ lotteryApi, pointsApi, selling, refresh })`:
     - holds `rows` (start `[""]`), `requestId` (`crypto.randomUUID()`), `busy`, `message`, `balance`, `override: NextDrawDto | null`;
     - reads the balance once via `pointsApi.me()` + `balanceFromResult` (`src/ui/points/own-balance-state.ts`);
     - clears `override` when a new snapshot arrives;
     - submits only when `buyBlock` is null and not busy;
     - sends `expectedPrice` = the target draw's `ticketPrice`.
6. **Views.**
   - `LotteryPanelView` copies the `MusicPanelView` dialog mechanics (`src/ui/music/MusicPanel.tsx:57-107`): `showModal`, scrim guard, Esc via `onCancel`, focus returns to `[data-map-kiosk]`. Its width class is the same as the music panel, so it fits 390 px.
   - Panel order:
     1. Title "SiLoteri" and the fun line.
     2. `JackpotBlock`: `cookies(n)`, or "Set when draw #N settles" while `jackpotPending`.
     3. `DrawCountdown`: "Draw #N · 16:00 (UTC+7)", ticking text `aria-hidden`, sr-only static line, "Sales closed" / "Drawing…" by phase, and the price.
     4. Commitment in `<code className="break-all">`.
     5. `MyTickets`: chips per group; hidden for super-admin.
     6. Buy area or the gate line.
     7. `ResultsList`: `<ul>`; each row is a disclosure `<button aria-expanded aria-controls>` with number, winners or "N winning tickets", and prize per winner. Expanded it shows number, salt, hash and the how-to line "SHA-256 of `<org id>:<draw no.>:<number>:<salt>` equals the hash" with the actual org id from `state.orgId`.
   - One polite sr-only live region carries `countdownCue` text, the `newResult` text ("Draw #12: 4 7 2") once, and buy success. Errors use `role="alert"`.
   - `LotteryBuyForm`: rows of `<label>Ticket N number</label><input inputMode="numeric" pattern="[0-9]{3}" maxLength={3} autoComplete="off">` with a remove button per row (when more than one row), then "Add number", "Random", the total "N tickets · X cookies", "Your balance: Y cookies", and the Buy button (`aria-disabled` + `aria-describedby` → visible reason). Rows use `grid-cols-[1fr_auto]` and controls are `min-h-11`.
   - Pixel styling is allowed (spec line 3128) but not required: reuse `Button`, `IconButton`, `CLIP`.
7. **Map + page wiring.**
   - `KioskOverlay` with props `{ list, zoom, onOpen }` and `aria-label={lotteryCopy.kiosk.label}`.
   - `RoomMap` passes `kiosk: presenceView?.kiosk ? true : undefined` into `buildDrawList` (add a boolean dep to the memo) and renders the overlay.
   - `CheckinPage`:
     - `lotteryApi = useMemo(createLotteryApi)`;
     - `kioskHere = mapView && map.roomId === roomId && kioskPlaced(mapView.layout.fixtures)`;
     - `lottery = useLotteryState(lotteryApi, { active: kioskHere, live: events.live })`;
     - `const [kioskNear, setKioskNear] = useState(false)`, reset on `roomId` or `steer` change; a stable `onKioskTile` callback (ref to the latest kiosk) sets `nearKiosk(tile, kiosk)`. React bails out on an equal boolean, so walk frames do not re-render the page;
     - `move.onListenerTile: (t) => { listening.onListenerTile(t); onKioskTile(t); }`;
     - add `lottery` to the `refetch` ref, `onLottery`, and `onReady`;
     - `[lotteryOpen, setLotteryOpen]`, reset on `roomId`;
     - `presenceView.kiosk = kioskHere ? { onOpen } : undefined`;
     - render `<LotteryPanel open snapshot status errorCode refresh viewer={{ checkedInRoomId: my?.roomId ?? null, near: kioskNear, superAdmin: !!session?.superAdmin }} lotteryApi pointsApi onClose />`.
     - Keep the additions about 40 lines: no logic inline beyond the wiring.
8. **Copy** `src/ui/copy/lottery.ts`:
   - Plain strings and small functions, cookie wording via `cookies()` (`src/ui/copy/cookies.ts`).
   - `fun` re-exports `gamingCopy.siloteri.fun`, so the line has one source.
   - Gate lines: `walk` "Walk up to the kiosk to buy" (spec). `check_in` "Walk up to the kiosk to buy" plus the hint "Check in to this room first.". `super_admin` "Super-admin accounts cannot buy tickets.". `no_kiosk` "The kiosk is closed.". `closed` uses the mode copy.
   - Pending: `(n, time) => "No new tickets. Draw #${n} still settles at ${time}."`. Closed: "SiLoteri is closed".
   - Per-code buy errors; `apiErrorMessage` (`src/ui/copy/api.ts:159-166`) is the fallback.

Rules: R1 (all new UI imports `@/lib/...` only; no `src/server` import; `pnpm check:layers`); R3 (no env, no secrets); R4 (art, LED, pose, animation, portal card are out); R5 (tests above); R6/PTS-10 (the UI shows only the caller's own tickets from the DTO and winner names only from `results[].winners`); R7 untouched (no route change); D36 copy file; D168 request id.

**Shape SIM-220 builds on:**
- `useLotteryState(api, { active, live }) → { snapshot: { state: LotteryStateDto; clock: ServerClock } | null; status; errorCode; refresh }`.
  CheckinPage owns one instance (`lottery`) for the shown kiosk room, so SIM-220 reads `lottery.snapshot` and adds nothing to the fetch path.
- `serverNowMs(clock, performance.now())` gives the server time at any frame. Use it for the LED and the roll offset of late viewers, keyed by `results[0].id` / `drawAt`.
- `newResult(prev, next)` is the draw-moment trigger.
- `headlineDraw`, `drawPhase`, `msUntil` and `formatCountdown` drive the LED text and the "last 5 minutes" blink.
- `panelMode` drives LED dark versus countdown.
- `buyGate(...).show && lotteryOpen` is the "buy mode" condition for the facing pose.
- `art.kiosk` (now `true`) can widen to an object carrying LED state.
- `PresenceMapProps.kiosk` (now `{ onOpen }`) can gain `led` / `draw` fields.
- `list.kiosk` is the footprint box to anchor the LED, the bubble and the digits.

## Specialist input used
- **Adopted (both):** server-authoritative near with client hint from the own tile; map `too_far` and the other refusals to copy and refetch; `serverNow` offset countdown; `draw_closed` keeps the draft and moves to `next`; request id stable on unknown outcome (D168, reuse `request-id.ts`); one dialog mirroring MusicPanel; KioskOverlay copied from JukeboxOverlay with an opt-in `kiosk` rect; super-admin sees no Buy; buying pose → SIM-220; Random excludes held and drafted numbers, disabled when none is free; multiple rows with "Add number" (FD Q5, UX §6).
- **Copy location (they differed):** new `src/ui/copy/lottery.ts`. The spec names it (line 3129) and `gaming.ts` is Admin copy. The fun line is re-exported from `gamingCopy`.
- **Polling (they differed: FD 5 s down / 30 s live; UX 15 s while visible):**
  - Down or no stream: 15 s while the tab is visible (UX). 5 s is too much load, because every GET runs `settleDue` (UX risk).
  - Live: no interval poll, like `useRoomMusic`; the client's 60 s silence detection (`src/lib/realtime/client.ts:34`) drops to the fallback when the stream dies.
  - In both cases, boundary re-reads at sales close + 1 s and draw time + 1 s (FD's "drawAt + 1 s", extended to sales close), and a settling retry.
- **Pure-state location (they differed):** `src/lib/lottery/` (FD) rather than `src/ui/gaming/lottery-state.ts` (UX), so SIM-220's map code in `lib/sprites` can import it under R1.
- **Panel vs card sharing (they differed):** shared part components plus two containers, not one view with a `readOnly` flag. The card never imports the Buy form, so Buy cannot leak into My Portal (UX's risk, solved structurally).
- **Near source:** UX's "PRE-09 positions passed as props" is refined to RoomMap's existing `onListenerTile` (per walk frame and at rest, seat spot when seated, `RoomMap.tsx:107-110, 239-245, 562`). That matches the server's position-else-seat-spot rule and needs no new map prop.
- **Fetch scope (new):** only when the shown room has a kiosk fixture (`kioskPlaced`). The overlay exists only there, the signal goes only there, and other rooms add no settle-triggering GETs.
- **Rejected:**
  - UX's hash copy button and "Tickets sold" line: not in the spec (rule 1), and the DTO has no count (privacy, GAM-03).
  - A "Check" button that runs `verifyDraw` in the browser: not in the spec; follow-up candidate.
  - UX's `role="timer"`: one polite region with threshold cues is simpler and meets "not announced every second".
- **Slice 2 (card):** FD 6 and UX 9 are adopted for the card ticket: visibility rule, "Go to the kiosk" link hidden without a kiosk or when `kioskClosed`, placement after `CookieShortcutCards`, my last results as 3 rows plus "Show all".

## Assumptions
- OQ-278 is still open with its PM default (D210 "Still open"). The spec text of GAM-05 already states that default (last 10 results), so it is used; it is not blocking.
- The near hint uses the rounded own tile. The server's in-memory position (last written destination) can differ for a moment while walking, and a `too_far` refusal is shown with the draft kept. No hysteresis.
- The header cookie balance (`AppShell` `useOwnBalance`) refreshes on the next navigation, not right after a buy. The panel shows the new balance from `BuyTicketsResponse.balance`. A cross-page balance bump is a follow-up if Ming wants it.
- The results "verify" section shows the values and the how-to line only. There is no in-browser check.
- AC2 "within a few seconds" holds for viewers in the kiosk's room while the stream is live (signal), and within 15 s on the fallback poll.
- **Hotspots:**
  - `src/ui/checkin/CheckinPage.tsx` and `src/ui/roomlayout/RoomMap.tsx` were also edited by SIM-222 (DONE, lights button / cover, D211); expect a rebase if it merges first.
  - SIM-220 (PLANNING, same batch) will edit `RoomMap.tsx`, `placement.ts`, `KioskOverlay.tsx` and `CheckinPage.tsx` after this ticket.
  - SIM-221 (PLANNING) may touch `src/ui/copy/api.ts` or points history copy; this plan does not modify `api.ts`.

## Blocking questions
None.

## Split proposal
Estimated slice 1: about 1,100 changed production lines plus about 1,000 test lines. That is over the ~400-line guide,
but the panel cannot be split further without shipping a Buy-less panel that fails AC1. Most of the size is pure modules
and their tests.

- **Slice 1 (this plan, SIM-219):** state layer, kiosk click target, panel with Buy, signal wiring. Covers AC1–AC3.
- **Slice 2 (new follow-up ticket, e.g. "SiLoteri card in My Portal → Cookies", depends on SIM-219, ~200 lines + tests):**
  - `src/ui/gaming/SiLoteriCard.tsx` (new): read-only `Card` using `JackpotBlock`, `DrawCountdown`, `MyTickets` and a `MyResultsList` (`myResults`, 3 rows plus "Show all"), the fun line, and a "Go to the kiosk" `Link` to `checkinRoomHref("/checkin", kiosk.roomCode, null)`, hidden when `kiosk` is null or `kioskClosed`. It does not import `LotteryBuyForm`.
  - `src/ui/gaming/SiLoteriCard.test.tsx` (new): hidden when `!enabled` and no pending own tickets; shown off-with-tickets; no Buy control; link hidden without a kiosk.
  - Card copy added to `src/ui/copy/lottery.ts`.
  - `src/ui/points/PointsTabView.tsx`: `lottery?: ReactNode` slot after `<CookieShortcutCards />` (line 46).
  - `PointsTabView.test.tsx`: slot test.
  - `src/ui/points/PointsTab.tsx`: `useLotteryState(api, { active: true, live: false })` (15 s visible poll plus boundary re-reads) and a re-read on window focus.
  - `MyResultDto` helpers in `src/lib/lottery/panel.ts` if needed.
  - Note for that ticket: the Cookies tab is hidden while points are off (`src/ui/portal/portal-state.ts:16`). So "holds tickets in a pending draw after switch-off" is reachable in My Portal only when SiLoteri (not points) was switched off. The kiosk panel covers the points-off case.

If the orchestrator prefers one PR, append slice 2's files to this plan unchanged.
