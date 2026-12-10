Status: READY

# Plan — SIM-172: Thanks dialog from member card, Online card, seat detail and chat

## Scope summary
Sources quoted (spec wins over the ticket).

- `docs/spec-v1.md:2262-2266` **PTS-07 Kudos** bullet 1 (D166): "An active member sends **Thanks** to another active member of the org with a required reason (1–200 code points, NFC), from the member card, the Online card (PRE-06), the seat detail of an occupied seat (SEA-05) and a chat message's author menu (PRE-08). The recipient earns the org's kudos points (source `kudos`); the sender's balance does not change."
- `docs/spec-v1.md:2267-2268` bullet 2: "A sender has the org's weekly budget (default 3 per UTC+7 week, Monday to Sunday); **the dialog shows what is left**. Over budget: 422 `kudos_budget`. Self-kudos: 422 `self_kudos`."
- `docs/spec-v1.md:2269-2270` bullet 3 (refusal only, the limit itself is SIM-171): "above it: 422 `kudos_pair_limit`." Pair window = UTC+7 calendar month (OQ-137, D167, `docs/spec-v1.md:2876-2878`).
- `docs/spec-v1.md:2271-2272` bullet 4: "Kudos are visible to the sender, the recipient (with reason, in their history) and Admins in the member's history; there is no public kudos feed (OQ-145)."
- `docs/spec-v1.md:2244` (PTS-05, same Points UI family): "Keyboard-operable, screen-reader labelled, works at 390 px."
- `docs/spec-v1.md:2891-2893` OQ-141: "while deactivated the member … cannot … send or receive kudos".
- `docs/spec-v1.md:2190-2192` PTS-01 / D168: human-started writes carry a browser request id; a repeat returns the first result.
- `docs/spec-v1.md:2545-2547` OQ-57 uses "member card" for the Members page entry; there is no member card component for Users today (see Q1).
- Ticket `ticket.md:23-27` scope, `:33-36` acceptance criteria. CLAUDE.md R1, R3, R4, R5, R7, D36 (copy in `src/ui/copy/<feature>.ts`).
- Server contract: SIM-171 plan (`/home/user/simap-wt171/work/tickets/SIM-171/plan.md`, *API contract*), built and merged before this ticket.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The dialog opens from all four entry points and sends Thanks with a reason. | Unit: `MembersView.test.tsx` › "Thank button on an active other member's row for every tier"; `WhosHere.test.tsx` › "Thank is a sibling button, not nested"; `SeatDetailPanel.test.tsx` › "Thank beside the occupant of an occupied seat"; `RoomChat.test.tsx` › "Thank beside another author's name"; each also asserts `onOpen` receives `{id, displayName}`. Hide rules: `can-thank.test.ts` and the "hidden for self / points off / deactivated / empty seat / own message" cases in the same files. Send: `kudos-api.test.ts` › "send posts exactly {memberId, reason, requestId}". Manual in `pnpm dev` (two members, points on): send once from Members, Online, seat detail on the check-in map and Rooms → seat list, and chat. |
| 2 | Remaining budget shows and updates after a send; `kudos_budget`, `self_kudos`, `kudos_pair_limit` show clear messages. | `ThanksDialog.test.tsx` › "summary shows N of M left, points and reset, linked to submit"; "budget 0 disables submit and says so"; "sent state shows the new remaining from the send response". `thanks-form.test.ts` › `thanksReducer` "sendOk replaces the budget with the response budget"; "kudos_budget refusal sets remaining 0". `kudos-errors.test.ts` › one case per code (text checked against `kudosCopy`). |
| 3 | Kudos appear in both members' history with the reason. | Recipient: existing ledger history already renders source "Kudos", the reason and "From X" (`HistoryList.tsx:91-105`, `history-format.ts:35-43`); `HistoryList.test.tsx` › new case "a kudos row shows Kudos, the reason and From Lan". Sender: `SentKudosList.test.tsx` › "rows show To Lan, the reason and the UTC+7 date"; `PointsTabView.test.tsx` › "renders the sent slot after History". Manual: after a send, the recipient's My Portal → Points shows the row; the sender's shows it under "Thanks you sent". |
| 4 | Keyboard-operable, labelled, usable at 390 px. | Unit: every Thank button has an `aria-label` "Thank {name}" (`ThanksButton.test.tsx`); textarea labelled with hint via `aria-describedby`; counter `aria-hidden`; error `role="alert"`; sent line `role="status"`. Manual at 390 px (devtools): each entry point reachable by Tab, Enter opens, Esc closes only the Thanks dialog (also when opened from the seat detail dialog) and focus returns to the Thank button; touch targets ≥ 44 px. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/can-thank.ts` (new) | Pure `canThank({pointsOn, viewerId, recipientId, recipientActive})` | One hide rule for all four entry points (rule 6) | No |
| `src/lib/points/can-thank.test.ts` (new) | Unit tests | R5 | No |
| `src/ui/copy/kudos.ts` (new) | All Thanks copy (button, dialog, budget, refusals, sent list) | D36, ticket scope | No |
| `src/ui/kudos/kudos-api.ts` (new) | `createKudosApi(fetcher)`: `viewer()`, `budget()`, `send()`, `sent(before?)` | API client (SIM-171 contract) | No |
| `src/ui/kudos/kudos-api.test.ts` (new) | Fake-fetcher tests | Ticket test plan | No |
| `src/ui/kudos/kudos-errors.ts` (new) | `kudosErrorAction(refusal, name)` → inline / points-off | Refusal messages (AC2) | No |
| `src/ui/kudos/kudos-errors.test.ts` (new) | One case per code | R5 | No |
| `src/ui/kudos/thanks-form.ts` (new) | Pure: `budgetSummary`, `validateThanks`, `toKudosInput`, `thanksReducer`, `sentDate` | Testable dialog logic | No |
| `src/ui/kudos/thanks-form.test.ts` (new) | Unit tests | R5 | No |
| `src/ui/kudos/ThanksDialog.tsx` (new) | Pure `ThanksDialogView` + stateful `ThanksDialog` (keyed per recipient) | The one dialog | No |
| `src/ui/kudos/ThanksDialog.test.tsx` (new) | View states | Ticket test plan | No |
| `src/ui/kudos/ThanksButton.tsx` (new) | `ThanksButton` (`variant: "text" \| "icon" \| "inline"`) and the `ThanksControl` type | Shared entry button | No |
| `src/ui/kudos/ThanksButton.test.tsx` (new) | Labels, variants, 44 px target | AC4 | No |
| `src/ui/kudos/useThanks.tsx` (new) | Hook: viewer id, gate, recipient state; returns `{control, dialog}` | Mount once per page | No |
| `src/ui/kudos/SentKudosList.tsx` (new) | Pure `SentKudosView` + container `SentKudosCard` | Sender history (AC3) | No |
| `src/ui/kudos/SentKudosList.test.tsx` (new) | View tests | R5 | No |
| `src/lib/icons.ts` | Add `"volunteer_activism"` in alphabetical order | Thank icon (icon font subset) | No |
| `src/ui/members/MembersView.tsx` | Optional `thank?: ThanksControl`; actions column shown when `canManage \|\| thank`; Thank button first in the cell; manager buttons stay behind `canManage` (:135, :249-316) | Entry 1 (member card, Q1) | No |
| `src/ui/members/MembersView.test.tsx` | New cases; existing ones unchanged | R5 | No |
| `src/ui/members/MembersPage.tsx` | `const thanks = useThanks()`; pass `thank={thanks.control}`; render `{thanks.dialog}` (:70-105) | Wiring | No |
| `src/ui/checkin/WhosHere.tsx` | Optional `thank?: ThanksControl`; `<li>` becomes a flex row: existing focus button (`flex-1 min-w-0`) + sibling icon Thank button (:54-96) | Entry 2 (Online card) | No |
| `src/ui/checkin/WhosHere.test.tsx` | New cases; the "one button per row" count test (:49-53) stays valid without `thank` | R5 | No |
| `src/ui/checkin/RoomChat.tsx` | Optional `thank?: ThanksControl` on `RoomChat` and `MessageRow`; inline Thank button after the author name in the group header (:132-135) | Entry 4 (chat author, Q2) | No |
| `src/ui/checkin/RoomChat.test.tsx` | New cases | R5 | No |
| `src/ui/seats/SeatDetailPanel.tsx` | Optional `thank?: ThanksControl` passed to `SeatBody`; Thank button in the Occupant field when `occupant && !seat.mine && thank.can(occupant.id)` (:45, :71-80, :139-156, :257) | Entry 3 (seat detail) | No |
| `src/ui/seats/SeatDetailPanel.test.tsx` | New cases | R5 | No |
| `src/ui/checkin/CheckinPage.tsx` | `useThanks()`; pass `thank` to `RoomChat` (:702), `WhosHere` (:733), `SeatDetailPanel` (:769); render `{thanks.dialog}` as a top-level sibling (not inside `SeatDetailPanel`) | Wiring | No |
| `src/ui/seats/SeatsPage.tsx` | Same for its `SeatDetailPanel` (:198) | SEA-05 also opens here (Q5) | No |
| `src/ui/points/PointsTabView.tsx` | Optional `sent?: ReactNode` prop, rendered after the History card (:39-44) | Sender history slot | No |
| `src/ui/points/PointsTabView.test.tsx` | One case for the slot | R5 | No |
| `src/ui/points/PointsTab.tsx` | Pass `sent={<SentKudosCard />}` (one prop line, :30-50) | Wiring | No |
| `src/ui/points/HistoryList.test.tsx` | One case: kudos row shows source, reason, "From Lan" | AC3 recipient proof | No |
| `src/ui/copy/points.ts` | `kudosNote` (:40) text only: no longer "not available yet" (Q6) | Stale copy (SIM-171 assumption) | No |

No server, API route, migration or High-path file changes.

## Data model / migration
None.

## API contract
None new. This ticket consumes SIM-171's routes (all tier `user`, bearer via `apiFetch`):

| Method | Path | Used for | Response read | Codes handled in the UI |
|---|---|---|---|---|
| GET | `/api/me` | viewer member id (`member.id`, null for an account with no member row) | `{ memberId: string \| null }` | any failure → `viewerId = null` (entry points hidden) |
| GET | `/api/kudos/budget` | dialog open | `KudosBudgetDto` (`weeklyBudget, used, remaining, points, weekStart, resetsAt`) | `points_off` → `gate.markOff()` + close; `no_linked_member`; others via `apiErrorMessage` |
| POST | `/api/kudos` | send | body exactly `{ memberId, reason, requestId }`; 201/200 `KudosSendResponse` (`{kudos, budget}`) | 400/422 `invalid_reason`; 409 `points_off`; 422 `no_linked_member`; 409 `not_allowed`; 404 `not_found`; 422 `self_kudos`; 422 `member_not_assignable`; 422 `kudos_budget` `{cap, remaining: 0}`; 422 `kudos_pair_limit` `{cap}`; 503 |
| GET | `/api/kudos/sent?limit=&before=` | sender's list | `{ items: SentKudosItem[], nextCursor }` | `points_off` → `markOff`; others → error + retry |

Types `KudosBudgetDto`, `SentKudosItem`, `KudosSendResponse` are imported from `@/lib/points/kudos` (SIM-171; ui → lib, R1). Reason validation uses `pointsReason` from `@/lib/validate/points` (the same function SIM-171's `validateKudosBody` uses), so client and server agree on NFC, trim, one line, 1–200 code points.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/can-thank.test.ts` › true for an active other member with points on; false when points off; viewer null (unknown or no member row); recipient = viewer; `recipientActive: false`; `recipientActive` omitted counts as active | Hide rules |
| `src/ui/kudos/kudos-api.test.ts` › `viewer()` reads `member.id`, `member: null` → null, malformed → `internal`; `budget()` parses the DTO and rejects a malformed body; `send()` POSTs to `/api/kudos` with `content-type: application/json` and exactly `{memberId, reason, requestId}`; 201 and 200 both `ok` with `{kudos, budget}`; 422 `kudos_budget` → `{code, status: 422, cap, remaining: 0}`; 422 `kudos_pair_limit` → `cap`; network throw → `unavailable`, `status: null`; `ApiAccessError("signed_out")` → `unauthenticated`; `sent()` builds `?limit=<POINTS_PAGE_DEFAULT>` and `&before=<encoded>` | API client with a fake fetcher |
| `src/ui/kudos/kudos-errors.test.ts` › `points_off` → points-off; `kudos_budget` → inline budget text, `remaining: 0`; `self_kudos` → inline self text; `kudos_pair_limit` with and without `cap` (name in text); `member_not_assignable` and `not_found` → "Lan cannot receive thanks right now."; `no_linked_member`; `invalid_reason`; unknown code → `apiErrorMessage` | AC2 messages |
| `src/ui/kudos/thanks-form.test.ts` › `budgetSummary`: "2 of 3", `noBudget` at 0 and when `remaining` < 0 is floored; `validateThanks`: empty/whitespace → required; 201 code points → invalid; newline → invalid; NFD "Cảm ơn" accepted and NFC-normalised; 200 code points with an astral emoji ok; `toKudosInput` trims + NFC; `thanksReducer`: `budgetLoaded`, `submit`, `sendOk` replaces the budget and sets `sent`, refusal with `remaining` updates it, refusal keeps the reason text; `sentDate`: `2026-12-31T17:00:00Z` → `2027-01-01` (UTC+7 rollover), `2026-12-31T16:59:59Z` → `2026-12-31`, invalid ISO returned as is | Dialog logic, UTC vs UTC+7, diacritics |
| `src/ui/kudos/ThanksDialog.test.tsx` › title + recipient subtitle (Vietnamese name "Nguyễn Thị Lan" intact); loading summary disables submit; summary "Thanks left this week: 2 of 3. Lan gets 5 points. Resets on Monday (UTC+7)." with `aria-describedby` on submit; budget 0 → submit disabled + no-budget text; error rendered as `role="alert"`; textarea labelled, hint id in `aria-describedby`, counter `aria-hidden` "n/200"; sent state: `role="status"` "Thanks sent to Lan.", updated summary, no textarea, no Cancel, submit "Close" | AC2, AC4 |
| `src/ui/kudos/ThanksButton.test.tsx` › each variant has `aria-label="Thank Lan"`, `type="button"`; icon variant uses the 44 px `size-control` box; inline variant has the 44 px `before:h-control` touch target | AC4 |
| `src/ui/kudos/SentKudosList.test.tsx` › heading "Thanks you sent (UTC+7)"; rows "To Lan", the reason, `<time dateTime>` with the UTC+7 date; `to.displayName: null` → "To a former member"; empty text; error alert + retry; Load more shown only with `hasMore`; no "+N" amount on any row | AC3 sender |
| `src/ui/members/MembersView.test.tsx` › with `thank` and `canManage=false`: actions column present with only Thank on active rows, none on deactivated / left / removal-pending rows or on the viewer's own row; without `thank` and `canManage=false`: no actions column (existing :347 still passes); with both: Thank before Grant | Entry 1 |
| `src/ui/checkin/WhosHere.test.tsx` › with `thank`: two sibling buttons per row inside the `<li>` (no `<button>` inside a `<button>`), the Thank label "Thank Lan"; hidden for the viewer's row; unnamed row uses the "unnamed" text in the label; without `thank` the existing markup is unchanged | Entry 2 |
| `src/ui/seats/SeatDetailPanel.test.tsx` › occupied seat with `thank` shows "Thank {occupant}"; hidden for an empty seat, for `mine: true`, when `thank.can` is false, and without `thank` | Entry 3 |
| `src/ui/checkin/RoomChat.test.tsx` › Thank button in the header of another author's first message only (not on follow-ups); none on own messages, with `ownMemberId: null`, when `can` is false, or without `thank` | Entry 4 |
| `src/ui/points/PointsTabView.test.tsx` › renders the `sent` slot after the History card | AC3 wiring |
| `src/ui/points/HistoryList.test.tsx` › a `kudos` row shows "Kudos", the reason and "From Lan" | AC3 recipient |
| `src/lib/icons.test.ts` (existing) stays green: sorted, unique | icon added |

## Approach
1. **Pure rules** (`src/lib/points/can-thank.ts`, lib → lib only, R1):
   `canThank({ pointsOn, viewerId, recipientId, recipientActive = true }) = pointsOn && viewerId !== null && recipientId !== viewerId && recipientActive`.
2. **Copy** `src/ui/copy/kudos.ts` (`kudosCopy`), English (D36). Sketch: `button: "Thank"`, `buttonLabel: (n) => \`Thank ${n}\``, `title: "Send thanks"`, `reasonLabel: "Reason"`, `reasonHint: (n) => \`Up to 200 characters on one line. ${n} sees this reason.\``, `counter`, `submit: "Send thanks"`, `submitting: "Sending…"`, `budgetLoading`, `budget: (left, of) => \`Thanks left this week: ${left} of ${of}.\``, `earns: (n, pts) => \`${n} gets ${pts} points.\``, `resets: "Resets on Monday (UTC+7)."`, `noBudget: "You have no thanks left this week."`, `sent: (n) => \`Thanks sent to ${n}.\``, `close: "Close"`, `refusals.{budget, self: "You cannot thank yourself.", pair: (n, cap|null), gone: (n), noMember, reasonRequired, reasonInvalid}`, `sentList.{title: "Thanks you sent", zone: "(UTC+7)", to, toFormer, empty, loadMore, loadingMore, retry, showing}`. The dialog does not state the pair window length beyond "this month" (OQ-137 fixes the UTC+7 calendar month; the number comes from `cap`).
3. **API client** `src/ui/kudos/kudos-api.ts`, shaped like `src/ui/points/points-member-api.ts:90-126` (resolve, never throw; `ApiAccessError` → code; error body `cap`/`remaining` copied). Result type reuses `PointsMemberResult` and `PointsPage` from `../points/points-member-api` so `usePointsHistory` (`src/ui/points/usePointsHistory.ts:27`) drives the sent list unchanged. No retry beyond `apiFetch`'s own (R7); the request id makes that re-send a replay (D168).
4. **Dialog logic** `thanks-form.ts`: `budgetSummary(b)`, `validateThanks(reason)` (uses `pointsReason`; required vs invalid text like `grant-form.ts:46-56`), `toKudosInput(reason, memberId, requestId)`, `thanksReducer` (state `{budget, reason, error, submitting, sent}`), `sentDate(iso)` = `workDateUtc7(new Date(iso))` (`src/lib/presence/work-date.ts:4`) guarded for invalid input; `REASON_MAX`/`reasonLength` imported from `../points/grant-form`.
5. **ThanksDialog** copies the `GrantPointsDialog` pattern (`src/ui/points/GrantPointsDialog.tsx:22-200`): `EntityFormDialog` + `DialogTextarea`; outer component returns null for no recipient and renders `<ThanksInner key={recipient.id}>` so each open gets a fresh request id; budget fetched on open (`:140-155`), `points_off` → `markOff()` + `onClose()`; `busy` ref against double submit; `nextRequestId(…, submitOutcome(r), newId)` (`src/ui/points/request-id.ts`). On success the dialog stays open in the **sent** state (Q4): status line, budget from `r.value.budget`, Close only. The recipient `{id, displayName}` is a copy taken at open, so a poll that drops the row does not close the dialog.
6. **ThanksButton + ThanksControl**: `type ThanksControl = { can(id: string, active?: boolean): boolean; open(r: { id: string; displayName: string }): void }`. Variants: `text` = `Button variant="tonal" size="sm" icon="volunteer_activism"` (Members row, seat detail); `icon` = `IconButton` (44 px, Online card); `inline` = the small icon with the invisible 44 px `::before` target used by the Unsend button (`src/ui/checkin/MessageActions.tsx:37-45`), always visible (no hover reveal) (chat header).
7. **useThanks** (`"use client"`): `useApiFetch()`, `createKudosApi` (memo), `usePointsGate()`. While `gate.on`, load `viewer()` once (ref-guarded, as `useChatPanel.ts:34-49`). `control.can = (id, active) => canThank({pointsOn: gate.on, viewerId, recipientId: id, recipientActive: active})`. `dialog = <ThanksDialog recipient={recipient} api={api} onClose={() => setRecipient(null)} />`. Each page renders `dialog` at its top level, never inside another dialog's React subtree, so Esc and scrim handlers of `SeatDetailPanel` (`:198-216`) never see the Thanks dialog's events; the native top layer stacks the two modals. `EntityFormDialog` returns focus to the Thank button on close (`EntityFormDialog.tsx:69-75`).
8. **Entry points** (each prop optional, so existing tests and other callers are unaffected):
   - Members (`MembersView.tsx`): header cell when `p.canManage || p.thank`; in `MemberRow` the cell renders `{p.thank?.can(m.id, canGrantTo(m)) && <ThanksButton variant="text" …/>}` then the existing buttons wrapped in `p.canManage && (<>…</>)`. `canGrantTo` (`grant-form.ts:71-73`) is the active check (status active, not left, no removal pending).
   - Online card (`WhosHere.tsx`): `<li className="flex items-stretch gap-2">`, existing `<button>` gets `flex-1 min-w-0` (keeps `w-full` behaviour, still `min-h-control`), sibling `<ThanksButton variant="icon">` when `thank?.can(row.memberId)`. Checked-in members are active (Assumptions).
   - Seat detail (`SeatDetailPanel.tsx`): `SeatBody` gets `thank`; the occupant line becomes `flex flex-wrap items-center gap-2` with the button after the name when `seat.occupant && !seat.mine && thank?.can(seat.occupant.id)`.
   - Chat (`RoomChat.tsx`): header `<p>` (`:133-135`) gets `gap-1`; after the `<bdi>` render `<ThanksButton variant="inline">` when `first && !own && thank?.can(author.memberId)`. The recipient name is `author.displayName` (or `presenceCopy.unnamed`).
   - Wiring: `MembersPage`, `CheckinPage`, `SeatsPage` call `useThanks()` once and pass `thanks.control`.
9. **Sender history**: `SentKudosCard` (`"use client"`) = `createKudosApi` + `usePointsHistory(api.sent)` + `markOff` on `points_off` (as `PointsTab.tsx:20-27`), rendering pure `SentKudosView` in a `Card` with heading "Thanks you sent (UTC+7)". `PointsTabView` gains `sent?: ReactNode` rendered after the History card; `PointsTab` passes `<SentKudosCard />`. Rows show no amount (the sender's balance does not change, spec:2265).
10. **Stale copy**: `pointsCopy.kudosNote` text → "Members send kudos with Thanks from the Members page, the Online list, a seat's details and room chat." (`PointsSettingsView.test.tsx:65` reads the constant, so it stays green.)
11. Run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Then the manual pass in `pnpm dev` from AC1/AC4.

Rules: R1 — `src/ui/kudos/**` imports only `@/lib/**` and `../` ui files; `can-thank.ts` is pure lib; `pnpm check:layers`. R3 — no env, no logging; the reason is never put in a URL, `console` call or error report (PTS-10). R4 — only the files above. R5 — tests above. R7 — no new route; the UI never retries a send itself. D36 — all copy in `src/ui/copy/kudos.ts`.

## Specialist input used
- **Adopted (both)**: copy the `GrantPointsDialog` view/inner split, budget on open, request id per open, `points_off` → `markOff` (`consult-frontend-developer.md` Findings; `consult-ux-architect.md` 4).
- **Adopted (both)**: one shared dialog, mounted once per page, with a small hook (FE "useThanks", UX R-B) and a pure `canThank` in lib (UX R-C).
- **Adopted (both)**: Online card restructure into two sibling buttons, never nested (FE entry 2, UX 3).
- **Adopted (UX)**: no popup menu in chat; one visible action button (UX 3 "Chat author menu") — placed beside the author name in the group header rather than beside every bubble, so it is one control per run and needs no hover reveal (Q2).
- **Rejected (FE option A)**: author name as a menu trigger reusing `ActionMenu` — `ActionMenu` opens upward only (`ActionMenu.tsx:128`) and clips in the scrolling list; one item does not need a menu. Kept as Q2's alternative.
- **Adopted (UX risk)**: nested modal from the seat detail — the Thanks dialog is mounted as a page-level sibling, not inside `SeatDetailPanel`; manual Esc/focus check.
- **Adopted (both)**: refusal messages for `member_not_assignable`/`not_found` as well, since chat and Online rows carry no deactivated flag.
- **Answered by SIM-171's plan**: contract (FE Q4, UX 1); send response carries the new budget, no refetch (UX Q7); reasons are one line (UX Q4); idempotency via `requestId` (both); sent list `GET /api/kudos/sent` ships in SIM-171 (both, Q1 default there); `kudosNote` is removed/reworded by SIM-172 (UX Q6).
- **Adopted (UX Q5)**: show the points the recipient earns (`budget.points`), one clause in the summary line.
- **Rejected (FE)**: shared validator in `src/lib/validate/` — `pointsReason` already is that shared validator.

## Assumptions
- **Depends on SIM-171** (same batch 2026-12-10-2, built and merged first). This plan uses its contract exactly: `POST /api/kudos` (`{memberId, reason, requestId}` → `{kudos, budget}`), `GET /api/kudos/budget` (`KudosBudgetDto`), `GET /api/kudos/sent` (`{items: SentKudosItem[], nextCursor}`), error bodies `kudos_budget {cap, remaining: 0}` and `kudos_pair_limit {cap}`, DTOs in `src/lib/points/kudos.ts`, error copy for the three codes in `src/ui/copy/api.ts`. If SIM-171 merges with a different shape, only `kudos-api.ts` and its test change. SIM-171's Q1 default (the sent list ships in SIM-171) is assumed; if Ming chooses otherwise, drop `SentKudosList.tsx`, the `PointsTabView`/`PointsTab` lines and their tests, and AC3 becomes recipient-only until the follow-up.
- The recipient side of AC3 needs no UI change: SIM-171 writes the ledger row with `reason` and `actor = sender sub` (its AC1), which the existing history query and `HistoryList` already render; the same holds for the Admin's `MemberPointsDialog`.
- Checked-in members (Online card) are active: `withAuth` refuses deactivated members, so they cannot check in. Chat authors and seat occupants may not be active; the server refuses (`member_not_assignable`) and the dialog shows "{name} cannot receive thanks right now." There is no client-side flag for them.
- A D86 super-admin without a member row has `viewerId = null`, so no Thank button shows anywhere. Admins and Managers with a member row thank like any member.
- `/api/me` is read once per page mount while points are on (the check-in page already reads it for chat; one extra GET is accepted to keep the hook independent).
- The sender's Points tab refreshes on its next mount; there is no live update of the recipient's open history.
- Size: about 550 production lines (copy and two new views are most of it) plus tests, above the ~400 guide, the same order as SIM-171. Natural cut if the reviewer asks: see *Split proposal*.
- **Hotspots** (batch 2026-12-10-2):
  - `src/ui/points/PointsTabView.tsx` (+ test): SIM-173 adds `<RankingLink />` after `PointsCard` (:36-38); SIM-174 adds a `crossOrg?: ReactNode` slot below `PointsCard`. This plan adds only `sent?: ReactNode` (props type) and one render line after the History card (:39-44). Expect a trivial rebase in the props type.
  - `src/ui/points/PointsTab.tsx`: SIM-174 passes `crossOrg`; this plan adds one `sent=` prop line.
  - `src/ui/copy/points.ts`: SIM-174 adds `crossOrg` copy; this plan changes only the `kudosNote` string (:40). SIM-173 uses its own `src/ui/copy/ranking.ts`.
  - `src/lib/icons.ts`: one alphabetical insert; rebase if another ticket adds an icon.
  - SIM-171 adds `src/lib/points/kudos.ts`; this plan adds a separate `src/lib/points/can-thank.ts` and does not edit SIM-171's files.

## Blocking questions
None blocks planning; the plan implements every default. Listed for Ming's batch approval round.

1. **What is the "member card" for Thanks?** There is no member card for Users: the Members page is a table whose actions column is Manager-only (`MembersView.tsx:135`), and the code's "member card" is the Manager's edit dialog. *Default: a "Thank" button on each active member's row of the Members page, for every tier* (Users see the Members page, OQ-58). Alternatives: also on Find a colleague results (PRE-12), or a new member card component (separate ticket).
2. **Chat "author menu" shape?** *Default: a small always-visible "Thank" icon button (accessible name "Thank {name}", 44 px touch target) right after the author's name in the message group header, only on other members' messages.* Alternatives: (A) the author name becomes a menu button with one item "Thank {name}" (room for future items; needs a downward-opening menu); (B) a hover/tap-revealed button beside every message bubble, like Unsend.
3. **Where does the sender see kudos they sent?** *Default: a separate "Thanks you sent" card below History on My Portal → Points*, from SIM-171's `GET /api/kudos/sent`, rows "To Lan", reason, date, no amount. Alternative: merged into the History list (needs a server-side merged read; follow-up).
4. **Feedback after a send?** *Default: the dialog stays open in a "sent" state ("Thanks sent to Lan.", the new "Thanks left this week: 1 of 3.", a Close button)*, the same on all four surfaces (there is no toast system). Alternative: close the dialog and show a page notice line (only the Members page has one).
5. **Seat detail in both places?** *Default: the Thank button shows in the seat detail on the check-in map and on Rooms → seat list* (both open SEA-05). Alternative: check-in map only.
6. **Points settings kudos note.** *Default: replace "Saved now. Kudos are not available yet." with "Members send kudos with Thanks from the Members page, the Online list, a seat's details and room chat."* Alternative: remove the note.

## Split proposal
None. If the reviewer finds the diff too large for one cycle, the natural cut is the sender list: move `SentKudosList.tsx`, the `PointsTabView`/`PointsTab` lines and their tests (about 120 production lines) to SIM-172.1; AC3 is then recipient-only in this ticket.
