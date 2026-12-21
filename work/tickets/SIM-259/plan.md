Status: READY

# Plan — SIM-259: Gift cookies dialog and entry points (PTS-16)

## Scope summary
`docs/spec-v1.md` §6 **PTS-16 Gift cookies to another member** (lines 3433-3470):
- *UI and copy* (3461-3465): "A **Gift cookies** action next to **Send a cookie** in the same places (member card, Online
  card, seat detail of an occupied seat, chat author menu; PTS-07) opens a dialog with the recipient, the amount (shows
  the sender's balance), the optional message and a confirmation ("Give 20 cookies to An?"). Clean UI kit (D52),
  keyboard-operable, screen-reader labelled, works at 390 px. Words in `src/ui/copy/points.ts` (D36), cookie wording
  per PTS-11. The Cookie rules page (PTS-13) mentions gifts."
- *What people see* (3458-3460): "The sender's and the recipient's history show the gift with the other member's name
  and the message (unlike grants, D217, the giver is named). The recipient gets the NTF-01 notification and the PTS-14
  celebration. Admins see gifts in a member's history like kudos (OQ-145); there is no public gift feed."
- *Who and to whom* (3441-3444): "Giving to oneself: 422 `self_gift` … A recipient who is deactivated, left … 422
  `not_found` (R6). While points are off the action is hidden and the API answers 409 `points_off`."
- *Amount* (3445-3446): "A whole positive number. The only limit is the sender's balance … more than the current spend
  balance is 422 `not_enough_points`". *Message* (3449): "Optional, 0–200 code points after NFC and trimming".
- *Writes* (3450-3453): "both with ref = the browser request id (UUID, D168) … A re-send or double click writes nothing
  new and returns the first result."
- PTS-07 (3050-3053): the four entry points: "the member card, the Online card (PRE-06), the seat detail of an occupied
  seat (SEA-05) and a chat message's author menu (PRE-08)".
- PTS-11 (3115-3116): "Every member-facing text that names the currency says **cookie** (one) or **cookies** (other
  counts …)". `src/ui/copy/copy.test.ts:60-71` also bans "points", "thanks", "kudos" in copy.
- PTS-13 *Fair play* (3259-3260) still says "Cookies cannot be bought, sold or given away from your balance"; D233
  amends it: "a gift is the one allowed transfer; points are still never bought, sold or turned into money". PTS-16
  (newer, D233) wins; this ticket updates the PTS-13 line in the spec and the page copy together.
- PTS-14 (3306-3308): "Only positive credits to the member … kudos (PTS-07), grants …"; PTS-16 adds `gift_received`.
- `work/decisions.md` D233 (line 240): "Only limit: the sender's balance … Optional message (0–200 code points),
  recipient notified (NTF-01), both histories name the other member. … Tickets SIM-258 (schema, service, API, boards)
  and SIM-259 (UI)."

Already on main from SIM-258 (no change needed): `POST /api/points/gifts` (`src/app/api/points/gifts/route.ts`),
`GiftSendResponse` / `GIFT_MESSAGE_MAX` / `GIFT_AMOUNT_MAX` (`src/lib/points/gifts.ts`), `validateGiftBody` /
`giftMessage` / `GiftInput` (`src/lib/validate/points.ts:206-250`), `PointsHistoryItem.gift` (`src/lib/points/history.ts:33`,
filled for own and Admin history, `src/server/points/history.ts:60-68,110`), ledger `reason` = the gift message on both
rows (`src/server/points/gifts.ts:145-160`), notification text `notificationsCopy.kinds.gift_received`
(`src/ui/copy/notifications.ts:87`, tested in `src/ui/copy/cookie-copy.test.ts:39-45`), source labels
(`src/ui/copy/points.ts:163-164`), `self_gift` / `invalid_gift_message` in `src/ui/copy/api.ts:162-163`, and
`gift_received` stays reversible by an Admin (not in `NOT_EARNED_SOURCES`, `src/lib/points/sources.ts:45-49`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | **Gift cookies** appears next to **Send a cookie** in all four PTS-07 entry points, only while points are on and never for oneself | `WhosHere.test.tsx › Gift cookies (PTS-16)`, `RoomChat.test.tsx › Gift cookies (PTS-16)`, `SeatDetailPanel.test.tsx › Gift cookies (PTS-16)`, `MembersView.test.tsx › Gift cookies (PTS-16)`: present for another member when `gift.can` is true; absent for own row/message/seat, when `can` is false, and without the `gift` prop. The hide rule is `canThank` (`src/lib/points/can-thank.ts`, already tested: points off, unknown viewer, self). `useThanks` builds both controls from the same `canThank` call (code read). `/dev/gift-cookies?view=entries` screenshots |
| 2 | Dialog: whole positive amount ≤ shown balance, optional message with 0-200 counter, confirmation "Give 20 cookies to An?", one request id per gift, refusals `not_enough_points`, `self_gift`, `not_found`, `points_off` in plain words | `gift-form.test.ts` (validation, reducer steps, request-id lock), `GiftDialog.test.tsx` (view per step: balance line, disabled submit, counter, confirm prompt and buttons, sent line, error line), `gift-errors.test.ts` (one row per code), `points-member-api.test.ts › gift` (body, never throws, 200/201 both ok). Screenshots `form`, `confirm`, `error`, `empty`, `sent` |
| 3 | After a gift the sender's balance refreshes; recipient notification "<sender> gave you N cookies" with the message and the PTS-14 celebration; both histories show the gift with the other member's name | Header refresh: `GiftDialog` calls `useCookieCelebration().balanceChanged()` after `ok` (code read; `CookieCelebrationProvider` passes it to the shell's re-read). Notification: existing `cookie-copy.test.ts › gift_received` (unchanged). Celebration: `celebration.test.ts › gift_received is celebrated with the giver's name` and `celebration-lines.test.ts › gift line`. History: `history-format.test.ts › gift rows name the other member` and `HistoryList.test.tsx › gift row shows label and message`. Screenshots `history`, `celebration` |
| 4 | Cookie rules page mentions gifts; copy follows PTS-11 | `cookie-rules-rows.test.ts` (earn row `gift_received`, cost row `gift`, new fair-play line), `CookieRulesView.test.tsx` (new fair-play text), `cookie-copy.test.ts › gift copy singular/plural` (1, 0, 2), `copy.test.ts` (no "points/thanks/kudos" words, unchanged test) |
| 5 | Keyboard-operable, screen-reader labelled, works at 390 px; component tests; screenshots in the PR | `GiftButton.test.tsx` (each variant has `aria-label="Gift cookies to Lan"`, text variant shows "Gift cookies"), `GiftDialog.test.tsx` (amount input labelled with `aria-describedby` to hint and balance; `aria-invalid` on an amount error; counter `aria-hidden`; confirm prompt has `tabIndex=-1` and is the submit's `aria-describedby`). Screenshots at 390 px and 1280 px under `work/tickets/SIM-259/screenshots/`, linked in the PR body with `?raw=true` |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green |

## Ming verification after merge
- A real gift between two accounts in one org: the sender's header balance drops at once, both My Portal → Cookies
  histories show "Gift to …" / "Gift from …" with the message, the recipient's bell shows "<sender> gave you N cookies"
  and the celebration pop-up opens on the recipient's next navigation or notification (needs sign-in and a DB).
- The four entry points on a phone (390 px), especially the Online card and the chat author header with two icons.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/gifts/gift-form.ts` (new) | Pure: `validateGift(amount, message, spend)`, `toGiftInput(...)`, `giftReducer` / `initialGift` / types (steps `form`/`confirm`/`sent`, `locked`) | Dialog logic as plain module (planner rule 6) | No |
| `src/ui/gifts/gift-form.test.ts` (new) | Unit tests, see Tests | R5 | No |
| `src/ui/gifts/gift-errors.ts` (new) | `giftErrorAction(r, name)` refusal → inline text / points-off / refetch balance | Plain words for each refusal | No |
| `src/ui/gifts/gift-errors.test.ts` (new) | Table test | R5 | No |
| `src/ui/gifts/GiftButton.tsx` (new) | `GiftButton` variants `text`/`icon`/`inline` (mirror `src/ui/kudos/ThanksButton.tsx:12-48`, icon `redeem`); `export type GiftControl = ThanksControl` | Entry action | No |
| `src/ui/gifts/GiftButton.test.tsx` (new) | Labels per variant | R5 | No |
| `src/ui/gifts/GiftDialog.tsx` (new) | `GiftDialogView` (pure) + `GiftDialog` (keyed by recipient id) + `GiftInner` (state, request id, API) on `EntityFormDialog` | The dialog | No |
| `src/ui/gifts/GiftDialog.test.tsx` (new) | `renderToStaticMarkup` view tests | R5 | No |
| `src/ui/kudos/useThanks.tsx` | Also return `gift: GiftControl` (same `canThank` rule, own `recipient` state) and render `<GiftDialog>` inside `dialog`; build `createPointsMemberApi(apiFetch)` | One viewer read, one prop per surface, pages change one line | No |
| `src/ui/points/points-member-api.ts` | Add `gift: (input: GiftInput) => call("/api/points/gifts", readGift, post(input))` and `readGift` (lines ~151-167 readers, ~288 methods) | Reuse the never-throwing `call()` and `me()` (spend) | No |
| `src/ui/points/points-member-api.test.ts` | `gift` tests | R5 | No |
| `src/ui/points/CookieCelebrationProvider.tsx` | Context value gains `balanceChanged: () => void` (calls the existing `onOwnCheckIn` shell re-read, without the check-in flow event), lines 28-35, 195-199 | Header balance refresh after a gift | No |
| `src/ui/checkin/WhosHere.tsx` | Optional `gift?: GiftControl`; `GiftButton variant="icon"` after the Thanks button (lines 18, 29-30, 128-134) | Online card entry | No |
| `src/ui/checkin/WhosHere.test.tsx` | Gift cases | R5 | No |
| `src/ui/checkin/RoomChat.tsx` | Optional `gift?: GiftControl` threaded like `thank` (lines 75, 90, 229, 254-255, 340); `GiftButton variant="inline"` after the Thanks button (145-151), with `ml-1` so the 32 px-wide touch areas do not overlap | Chat author entry | No |
| `src/ui/checkin/RoomChat.test.tsx` | Gift cases (next to `describe("RoomChat Thanks (PTS-07)")`, line 458) | R5 | No |
| `src/ui/seats/SeatDetailPanel.tsx` | Optional `gift?: GiftControl` threaded like `thank` (lines 49, 53, 166, 176-177, 280); `GiftButton variant="text"` after the Thanks button (85-94) | Seat detail entry | No |
| `src/ui/seats/SeatDetailPanel.test.tsx` | Gift cases (next to line 170) | R5 | No |
| `src/ui/members/MembersView.tsx` | Optional `gift?: GiftControl` (54-55); actions column shown for `p.canManage \|\| p.thank \|\| p.gift` (160, 317); `GiftButton variant="text"` after the Thanks button (320-326) with `p.gift?.can(m.id, canGrantTo(m))` | Member card entry | No |
| `src/ui/members/MembersView.test.tsx` | Gift cases (next to line 361) | R5 | No |
| `src/ui/checkin/CheckinPage.tsx` | Pass `gift={thanks.gift}` to RoomChat (891), WhosHere (924), SeatDetailPanel (970) | Wiring | No |
| `src/ui/seats/SeatsPage.tsx` | Pass `gift={thanks.gift}` (201) | Wiring | No |
| `src/ui/members/MembersPage.tsx` | Pass `gift={thanks.gift}` (114) | Wiring | No |
| `src/lib/icons.ts` | Add `"redeem"` to `ICON_NAMES` in sorted position (test `icons.test.ts:7` requires sorted) | Distinct gift icon | No |
| `src/ui/copy/points.ts` | New `pointsCopy.gift` block (button, dialog, refusals) and `history.giftTo/giftFrom` (lines 113-146) | D36, ticket scope | No |
| `src/ui/copy/cookie-copy.test.ts` | Gift copy singular/plural | PTS-11 copy tests | No |
| `src/ui/points/history-format.ts` | `entryLabel` (57-77): `gift_sent` → "Gift to {name}", `gift_received` → "Gift from {name}"; falls back to `sourceLabel` when `gift` is absent or the name is null; signature gains `gift?` | Histories name the other member | No |
| `src/ui/points/history-format.test.ts` | Gift label cases | R5 | No |
| `src/ui/points/HistoryList.test.tsx` | Gift row renders label + message (`reason`) | R5 | No |
| `src/lib/points/celebration.ts` | Add `"gift_received"` to `CELEBRATED_SOURCES` (10-19); `CelebrationLine` gains `{ kind: "gift"; amount; from: string \| null; reason }` (32-48); `selectCelebration` pushes it (108-121), name from `c.gift?.member.displayName ?? c.actor?.displayName ?? null` | PTS-14 for gifts | No |
| `src/lib/points/celebration.test.ts` | Gift cases | R5 | No |
| `src/ui/points/celebration-lines.ts` | `case "gift"` → `copy.gift(name, amount)`, quote = message (19-45) | Exhaustive switch | No |
| `src/ui/points/celebration-lines.test.ts` | Gift line | R5 | No |
| `src/ui/copy/cookie-celebration.ts` | `gift: (name, n) => \`${name ?? "Someone"} gave you ${count(n)}\`` (next to `kudos`, line 18) | Celebration copy | No |
| `src/ui/copy/cookie-rules.ts` | `earn.gift.label`, `costs.gift.{label, details}`; `fairPlay.noTrade` → "Cookies cannot be bought, sold or turned into money." (lines 47-54, 67-90, 102-104) | PTS-13 mentions gifts; D233 wording | No |
| `src/ui/points/cookie-rules-rows.ts` | Earn row `gift_received` after `kudos` (after line 126); cost row `gift` after `shopRow(items)` (151); both `amount: null` | PTS-13 mentions gifts | No |
| `src/ui/points/cookie-rules-rows.test.ts` | Update exact earn-key arrays (42-50, 82), fair-play text (161-166); add gift rows test | R5 | No |
| `src/ui/points/CookieRulesView.test.tsx` | Update the fair-play string (line 83); assert the gift rows render | R5 | No |
| `docs/spec-v1.md` | PTS-13 *Fair play* (3259-3260): replace "Cookies cannot be bought, sold or given away from your balance" with "Cookies cannot be bought, sold or turned into money" and add "; the rows list cookie gifts (PTS-16, D233)". No other spec edit | Spec and UI must agree (spec is source of truth; D233 amends) | No |
| `src/app/dev/gift-cookies/page.tsx` (new) | Dev-only page (`NODE_ENV === "development"`, else `notFound()`), `?view=form\|confirm\|error\|empty\|sent\|entries\|history\|celebration` | Screenshots without sign-in/DB (CLAUDE.md UI PR rule) | No |
| `src/app/dev/gift-cookies/page.test.tsx` (new) | Copy of `src/app/dev/whos-here/page.test.tsx` | Dev page never ships in prod | No |
| `src/app/dev/gift-cookies/GiftCookiesDemo.tsx` (new) | Fixture rendering: `GiftDialogView` per step; `entries` = `WhosHere` (rows as in `WhosHereDemo.tsx:12-36`) and a `RoomChat`-like author header via `RoomChat` if its props allow a static fixture, else the Online card alone, with fake `{can: () => true, open: noop}` controls; `history` = `HistoryList` with one `gift_sent` and one `gift_received` row; `celebration` = `CookieCelebrationDialog` with a gift line | Screenshots | No |
| `work/tickets/SIM-259/screenshots/*.png` (new) | Playwright shots, see Approach step 10 | UI PR rule | No |

No file matches a High path in `.claude/loop.config.md` (no migration, no server, no auth, no config).

## Data model / migration
None (SIM-258 shipped the schema).

## API contract
None changed. The UI calls the existing endpoints:
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/me` (existing) | — | `PointsBalanceDto` (`spend` = the balance the server checks, `src/server/points/gifts.ts:118`) | 200, 409 `points_off` | user |
| POST | `/api/points/gifts` (existing, SIM-258) | `{ memberId, amount, requestId, message: string \| null }` | `GiftSendResponse` `{ gift, spend }` | 201 new, 200 replay; 422 `self_gift` / `not_found` / `not_enough_points` / `no_linked_member` / `member_not_assignable` / `invalid_points` / `invalid_gift_message`; 409 `points_off` / `not_allowed`; 400 `invalid_request` | user |
| GET | `/api/me` (existing, via `kudosApi.viewer()`) | — | viewer member id | 200 | user |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/gifts/gift-form.test.ts › validateGift amount` | "" / "0" / "-1" / "1.5" / "1e3" / "01" / " 20 " (trimmed ok) / over `GIFT_AMOUNT_MAX` → amount error; amount > spend → "You have only N cookies." (1 cookie / 0 cookies); amount = spend ok |
| `… › validateGift message` | empty and spaces → `null`; NFD input normalised to NFC; 200 emoji ok, 201 code points refused; "a\nb" refused (one line, `giftMessage`) |
| `… › toGiftInput` | body `{memberId, amount: number, requestId, message}` with trimmed NFC message or null |
| `… › giftReducer steps` | `balanceLoaded`; `review` → `confirm`; `back` → `form`; `submit` sets submitting and clears error; `sendOk` → `sent` with returned amount and spend; `refused` → `form` with error; `unknown` → stays `confirm`, `locked: true`; `amount`/`message`/`back` ignored while `locked` |
| `src/ui/gifts/gift-errors.test.ts › each code` | `points_off` → points-off; `not_enough_points` → text + `refetch: true`; `self_gift`; `not_found` → "{name} cannot receive cookies right now."; `no_linked_member`; `invalid_gift_message`; `invalid_points`; unknown code → `apiErrorMessage`. Generic api.ts "for this item" text never returned for `not_enough_points` |
| `src/ui/gifts/GiftButton.test.tsx › variants` | text/icon/inline all carry `aria-label="Gift cookies to Lan"`; text shows "Gift cookies"; icon `redeem` |
| `src/ui/gifts/GiftDialog.test.tsx › form step` | title "Gift cookies", recipient name intact (Vietnamese), "Loading your balance…" and submit disabled while spend null; "Your balance: 1 cookie." / "… 20 cookies."; spend 0 → "You have no cookies to give yet." and submit disabled with `aria-describedby` = balance id; amount input label, `inputmode="numeric"`, `aria-describedby` hint+balance; counter "5/200" `aria-hidden`; submit label "Review" |
| `… › confirm step` | prompt "Give 20 cookies to An?" (and "Give 1 cookie to An?"), message echoed in quotes when present, submit "Give 20 cookies", cancel "Back", prompt `tabindex="-1"`, no amount input |
| `… › locked confirm` | error shown, cancel label "Close", submit "Try again" |
| `… › sent step` | `role="status"` "You gave 20 cookies to An.", balance line with new spend, single "Close" button, no Cancel |
| `… › error` | `role="alert"` text; amount error sets `aria-invalid="true"` on the amount input |
| `src/ui/points/points-member-api.test.ts › gift` | POST body exact keys, 201 and 200 both `ok`, 422 code passed through with status, network error → `unavailable` with status null, malformed body → `internal` |
| `src/ui/checkin/WhosHere.test.tsx › Gift cookies (PTS-16)` | shown for others, hidden for self / can false / no prop; both buttons present |
| `src/ui/checkin/RoomChat.test.tsx › Gift cookies (PTS-16)` | shown on another author's first message, hidden on own, can false, no prop |
| `src/ui/seats/SeatDetailPanel.test.tsx › Gift cookies (PTS-16)` | shown for an occupied other seat; hidden for empty seat, mine, can false, no prop |
| `src/ui/members/MembersView.test.tsx › Gift cookies (PTS-16)` | shown for active others; hidden for removal-pending/inactive (`canGrantTo`) and self; actions column present with only `gift` |
| `src/ui/points/history-format.test.ts › gift rows` | "Gift to An" (`gift_sent`), "Gift from Lan" (`gift_received`), null name or no `gift` → "Cookies given"/"Cookies received" |
| `src/ui/points/HistoryList.test.tsx › gift row` | label, amount, message line |
| `src/lib/points/celebration.test.ts › gift_received` | celebrated (`isCelebratedCredit`), line `{kind:"gift", from:"Lan", reason}`; reversed gift skipped; `gift_sent` never celebrated |
| `src/ui/points/celebration-lines.test.ts › gift line` | "Lan gave you 20 cookies" / "Lan gave you a cookie" / "Someone gave you 3 cookies", quote = message |
| `src/ui/points/cookie-rules-rows.test.ts` | earn keys include `gift_received` after `kudos` (also in the no-auto-rule case); costs include `gift` with `amount: null`; fair play line is the new text |
| `src/ui/points/CookieRulesView.test.tsx` | new fair-play text; gift rows rendered |
| `src/ui/copy/cookie-copy.test.ts › gift copy` | `pointsCopy.gift.confirm`, `give`, `sent`, `balance`, `refusals.overBalance` for 1, 0, 2 |
| `src/app/dev/gift-cookies/page.test.tsx` | production/test → `notFound`, development renders |
| `src/lib/icons.test.ts` (unchanged) | still sorted with `redeem` |

## Approach
1. **Copy** (`src/ui/copy/points.ts`, D36, PTS-11, no "points/thanks/kudos" words per `copy.test.ts:60-71`). Add
   `pointsCopy.gift`: `button: "Gift cookies"`, `buttonLabel: (name) => \`Gift cookies to ${name}\``, `title: "Gift cookies"`,
   `balanceLoading: "Loading your balance…"`, `balance: (n) => \`Your balance: ${cookies(n)}.\``,
   `noBalance: "You have no cookies to give yet."`, `amountLabel: "Cookies to give"`,
   `amountHint: "A whole number, up to your balance."`, `messageLabel: "Message (optional)"`,
   `messageHint: (name) => \`Up to 200 characters on one line. ${name} sees this message.\``, `counter`,
   `review: "Review"`, `confirm: (n, name) => \`Give ${cookies(n)} to ${name}?\``, `give: (n) => \`Give ${cookies(n)}\``,
   `giving: "Giving…"`, `back: "Back"`, `retry: "Try again"`, `close: "Close"`,
   `sent: (n, name) => \`You gave ${cookies(n)} to ${name}.\``, `refusals: { amountInvalid: "Enter a whole number of
   cookies, 1 or more.", overBalance: (n) => \`You have only ${cookies(n)}.\`, notEnough: "You do not have enough cookies.
   Your balance was refreshed.", self: "You cannot give cookies to yourself.", gone: (name) => \`${name} cannot receive
   cookies right now.\`, noMember: "Your account has no member profile in this organization.", messageInvalid: "A
   message can be up to 200 characters on one line." }`. Add `history.giftTo(name)` "Gift to {name}" and
   `history.giftFrom(name)` "Gift from {name}".
2. **Pure form module** `src/ui/gifts/gift-form.ts`: amount parse as `grant-form.ts:26-30` (`/^[1-9]\d*$/`, safe integer,
   ≤ `GIFT_AMOUNT_MAX`), then ≤ `spend`; message via `giftMessage` from `@/lib/validate/points` (ui → lib allowed, R1);
   counter via `reasonLength` (`src/ui/points/grant-form.ts:18`) with `GIFT_MESSAGE_MAX`. Result carries `field:
   "amount" | "message"` for `aria-invalid`. Reducer state: `{ spend: number | null, amount, message, step: "form" |
   "confirm" | "sent", submitting, error, errorField, locked, sent: { amount, spend } | null }`.
3. **API**: `points-member-api.ts` gains `gift(input: GiftInput)` posting to `/api/points/gifts`, `readGift` checks
   `gift.id` string, `gift.amount` and `spend` numbers. Balance uses the existing `me()` (`spend` is what the server
   checks; answers the UX open question on "spendable").
4. **Dialog** `src/ui/gifts/GiftDialog.tsx`, mirroring `src/ui/kudos/ThanksDialog.tsx`:
   - `GiftDialog({recipient, api, onClose})` returns null without a recipient, else `<GiftInner key={recipient.id}>`
     (fresh request id per opening).
   - On mount `api.me()`: ok → `balanceLoaded(spend)`; `points_off` → `gate.markOff()` + close; other → error.
   - **Form step**: subtitle = recipient name (read-only recipient, no picker); balance line `<p id=balanceId>` with
     `CookieIcon` (decorative, PTS-11); `DialogField` amount (`icon="redeem"`, `inputMode="numeric"`,
     `autoComplete="off"`, `aria-describedby` hint + balance, `aria-invalid` on an amount error, focused via
     `initialFocusRef`); `DialogTextarea` message (2 rows, hint + `aria-hidden` counter, as `ThanksDialog.tsx:91-103`);
     submit "Review" (Enter in the amount field reviews; it never sends). Submit disabled while `spend` is null or ≤ 0
     (`submitDescribedBy` = balance id). `scrollable` so the footer stays pinned with the phone keyboard; not `wide`.
   - **Confirm step** (always, every amount: the spec asks for a confirmation with no threshold): prompt
     `<p id=confirmId tabIndex={-1}>` "Give 20 cookies to An?" plus the message in quotes; focus moves to the prompt
     on entering the step (effect on `step`); submit "Give 20 cookies" with `submitDescribedBy=confirmId`; Cancel is
     "Back" and `onClose` goes back to the form (precedent `MemberPointsDialog.tsx:55,278`: Esc also goes back).
     `dismissible={!submitting}`.
   - **Send**: `busy` ref guard (double click), `api.gift(toGiftInput(...requestId.current))`, then
     `requestId.current = nextRequestId(current, submitOutcome(r), newId)` (`src/ui/points/request-id.ts`). Ok (201
     new or 200 replay) → `sendOk` with `r.value.gift.amount` and `r.value.spend` (a replay shows the first gift's
     amount), then `useCookieCelebration().balanceChanged()`. Refused (4xx) → `giftErrorAction`: points-off → markOff
     + close; else back to the form step with the text; `not_enough_points` also re-reads `me()`. Unknown outcome
     (status null or ≥ 500) → stay on confirm, `locked`: fields cannot change, Cancel becomes "Close" (closes), submit
     "Try again" re-sends the same id and values, so a retry replays and never double-gifts (consult risk).
   - **Sent step** (in-dialog only, no toast; sender gets no celebration): `role="status"` "You gave 20 cookies to An.",
     balance line with the new spend, submit "Close", no Cancel (as `ThanksDialog.tsx:47-68`).
5. **Header balance**: `CookieCelebrationProvider` context adds `balanceChanged` = `useCallback(() => onOwnCheckIn(),
   [onOwnCheckIn])` (the shell callback only bumps `balanceTick`, `AppShell.tsx:37-50`; no `ownCheckIn` flow event).
   A drop never triggers a history read (PTS-14 checks only on a rise). Default context value is a no-op (dev page).
6. **Entry points**: `GiftButton` mirrors `ThanksButton` with icon `redeem` (added to `ICON_NAMES`, loaded through the
   font URL in `iconFontHref`). `useThanks` keeps its viewer read and adds `gift: { can, open }` with the same
   `canThank` rule and a second `recipient` state; `dialog` renders `<>{ThanksDialog}{GiftDialog}</>`. Each surface takes
   an optional `gift?: GiftControl` (existing tests and dev pages keep compiling) and renders `GiftButton` right after
   `ThanksButton` with the same variant and the same guard (`!own`, `!seat.mine`, `canGrantTo(m)`). Two labelled
   buttons everywhere, as the spec says "next to"; no menu (see Specialist input).
7. **History**: `entryLabel` gains the `gift` field in its `Pick` and returns `giftTo/giftFrom`; `HistoryList`
   already renders `reason` (the message) and shows no granter for gift rows (`granterText` returns null). Admin
   history uses the same `HistoryList` and gets the same labels (OQ-145). No reverse change.
8. **Celebration**: add `gift_received` to `CELEBRATED_SOURCES`, the `gift` line kind, its `selectCelebration` branch
   and `celebrationLineText` case with `copy.gift`. The recipient's bell arrival already triggers the balance re-read
   (PTS-14 *When it checks*), so no trigger change.
9. **Cookie rules**: earn row `{ key: "gift_received", label: "A colleague gives you some of their cookies", details:
   [], amount: null }` after kudos; cost row `{ key: "gift", label: "Give cookies to a colleague", details: ["Any
   amount up to your balance, with an optional message."], amount: null }` after the shop row; fair play line
   "Cookies cannot be bought, sold or turned into money." (D233 wording). Update `docs/spec-v1.md` PTS-13 Fair play to
   match.
10. **Dev page + screenshots**: `/dev/gift-cookies` as in the file table (one `<dialog>` per URL since
    `EntityFormDialog` calls `showModal`). Run `pnpm dev`, take Playwright shots (Playwright from outside the repo, e.g.
    `npx playwright` in the scratchpad; nothing added to `package.json`) at 390×844 and 1280×800:
    `form-390`, `confirm-390`, `error-390`, `sent-390`, `empty-390`, `entries-390`, `form-1280`, `entries-1280`,
    `history-390`, `celebration-390`. Commit under `work/tickets/SIM-259/screenshots/` and link with `?raw=true`.
11. Run the Checks. Rules: R1 (gifts code in `src/ui/**` imports only `@/lib/**` and ui; dev page imports ui/lib;
    `pnpm check:layers`), R4 (only listed files), R5 (tests above), R7 (no auth code from the UI; access errors are
    handled by `call()`), R6/R3 untouched (no server change; the message is only ever in a POST body).

## Specialist input used
- frontend-developer: adopted the file set mirroring kudos (form, errors, button, dialog), the reducer with steps,
  `nextRequestId`/`submitOutcome`, `markOff()` on `points_off`, the balance via `/api/points/me` `spend`, locking the
  fields after an unknown outcome, the history/celebration/rules gaps (all confirmed in code), and the dev demo page.
  Changed: no separate `gifts-api.ts` (the `gift` call goes into `points-member-api.ts`, which already owns `me()` and
  the same `call()`); no `useGiving()` wrapper: `useThanks` returns `gift` so pages keep one hook and one viewer read.
  Header refresh: context callback (its own suggestion), via the existing `CookieCelebrationProvider` context instead
  of a new one.
- ux-architect: adopted the dialog layout (read-only recipient in subtitle, balance line wired to the disabled submit,
  numeric amount, optional message with counter, confirm step in the same dialog with focus moved to the prompt,
  Enter reviews and never gives, in-dialog success only, no sender celebration), `aria-label` "Gift cookies to {name}",
  a distinct icon, and own refusal text instead of api.ts "for this item". Rejected the menu for the Online card and
  chat header: the spec says "next to **Send a cookie**", `ActionMenu` lives in `src/ui/checkin` and would change the
  existing Send a cookie control (R4); two labelled 44 px buttons fit (the name already truncates) and the 390 px
  screenshots check it. Rejected a "message as second line with quotes" variant in history: `HistoryList` already shows
  `reason` like kudos.
- Open questions resolved: free amount input, no chips (spec: "a whole positive number"); confirm every amount (spec);
  message shown in history like the kudos reason (ledger `reason` = message, `gifts.ts:150,158`); in-dialog success
  only; header refresh via context; balance shown = `spend`, the value the server checks.

## Assumptions
- Copy wording above is the PM default (PTS-11 wording, no new product rule); Ming may tune it in review.
- `GiftControl` reuses the `ThanksControl` shape; the prop name `thank` stays as is (no rename churn).
- The Online card fits a second 44 px icon at 390 px; if the screenshot shows the name cut to nothing, the implementer
  records it in impl-log and keeps two buttons (no menu without a new plan).
- The dev page `entries` view includes the chat author header only if `RoomChat` can render from a static fixture;
  otherwise the Online card alone, noted in impl-log (chat placement is covered by `RoomChat.test.tsx`).
- Hotspots: no open ticket (IN_PROGRESS/REVIEW/DONE: GAME-051 db seed, SIM-257 cursor) touches these files.
- Size: about 600-700 changed lines of product code plus tests, a bit above the ~400 guide, but one coherent UI slice
  (the history/celebration/rules parts are ~80 lines); no split.

## Blocking questions
None.

## Split proposal
None.
