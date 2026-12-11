Status: READY

# Plan — SIM-198: Lounge panel: prices, balance and Skip

Batch 2026-12-10-6, re-planned 2026-12-10 after main moved (see `## Re-plan changes`). Ming approved the batch with
every question at its default (ticket.md Notes: "duyệt hết, theo mặc định"); questions 1 to 9 below keep their
defaults as decisions.

Dependency state on `ticket/SIM-198` (rebased on `origin/main`):
- **Merged**: SIM-194 (sources and labels), SIM-195 (#420, add/upload charge contract), and the solo PR #417 that
  rewrote the lounge panel and upload form. The contract this plan takes from them is checked against the merged code
  (A1, A2).
- **Not merged**: SIM-196 (skip route, being implemented) and SIM-197 (PR #422, prices in the public settings read).
  This plan relies on their approved plans (A3, A4). The implementer starts the Skip and price parts only after both
  are merged and `ticket/SIM-198` is rebased on them.

## Scope summary
- PTS-12 *UI* (spec:2445-2449): "(OQ-201). "Add track" and "Upload MP3" show the price ("Add · 1 cookie", "Upload and
  queue · 2 cookies") and the balance, disabled with a reason when the balance is short. The playing item shows
  **Skip** to a member checked in there: "Skip (free)" on their own item, "Skip · 2 cookies" on another's, with a
  confirm step for the paid skip. Zero prices read "free". Words in `src/ui/copy/` (D36), cookie wording and icon per
  PTS-11; keyboard operable, screen-reader labelled, works at 390 px."
- PRE-15 *Queue panel* (spec:1985-1992): "While points are on, both show the price and the member's balance, and a
  member checked in there gets **Skip** on the playing item ("Skip (free)" on their own item, the price on another's;
  OQ-201). An Admin gets remove on every item instead of the paid skip; … Nothing in the panel says who skipped (Ming
  2026-12-10)."
- PTS-12 *Points off* (spec:2442-2444): "the panel shows no prices or balance; … (OQ-203 default: own item yes, free;
  another's item no, 422 `not_allowed`, as before PTS-12)."
- PTS-12 *Refund to the skipped owner* (spec:2434-2435): "The refund row's actor is `system` and its history label
  says "Your track was skipped" with the track title, never the skipper (OQ-202)."
- PTS-11 (spec:2366-2379): "cookie (one) or cookies (other counts, including 0 …)"; the icon "is decorative (empty
  `alt`, `aria-hidden`) and always sits next to the word or a number plus the word, never alone … The 🍪 emoji is not
  used in the UI."
- OQ-200 (D183): "the add, upload and skip requests carry the price the member saw and a mismatch is 409
  `price_changed` with nothing charged".
- OQ-201 (D183): "Add, Upload and Skip show the price and the member's balance; the paid skip asks to confirm; the
  skipped owner gets no NTF-01 notification, only the refund row in their history ("Your track was skipped", track
  title, no name)."
- OQ-203 (D183): "skipping another member's item is 422 `not_allowed` and its button is hidden."
- OQ-196 / D183: "a server restart loses paid pending items with no refund (the panel says so …)".
- D168 (request ids): a definite answer ends the request id; an unknown outcome keeps it so a retry replays the first
  write (`src/ui/points/request-id.ts:3-14`).
- Ticket: "Handle `not_enough_points`, `price_changed` (reload prices and balance) and the stale-skip 200."

Conflict flagged (spec wins, resolved by Ming's approval of Q7's default): one `music_refund` source covers both skip
refunds (half) and drop refunds such as Admin remove (full). The merged SIM-194 label is "Track refund"
(`src/ui/copy/points.ts:133`); the title is the row's reason (`src/server/points/music-charge.ts:95-108`). This plan
keeps that label (Q7 default, approved).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Prices and balance show on Add, Upload and Skip while points are on, and nowhere while points are off. | `pnpm test`: `lounge-cost.test.ts › labels: off → "Add track" / "Upload MP3" / "Upload" / "Skip"; on → "Add · 1 cookie", "Upload MP3 · 2 cookies", "Upload and queue · 2 cookies", "Skip (free)", "Skip · 2 cookies"; 0 → "free"`. `LoungePanel.test.tsx › points on: balance line, priced tabs and priced Skip on another's head` and `› points off: no "cookie", no balance line, no CookieIcon in the markup; Skip only on one's own head`. `LoungeUploadForm.test.tsx › submit reads "Upload and queue · 2 cookies" when priced, "Upload" when price is null`. |
| 2 | A paid skip needs a confirm; a free own skip does not. | `LoungePanel.test.tsx › paid Skip opens an inline confirm (role=group, labelled question with price and balance after, Skip for 2 cookies + Keep playing)` and `› own Skip (free) has no confirm markup`. `lounge-cost.test.ts › skipControl: confirm only when another's item and price > 0`. `lounge-actions.test.ts › skip: own sends {}; another's sends { expectedPrice }`. Manual: Esc in the confirm cancels without closing the dialog (`cancelOnEscape`, `LoungePanel.tsx:360-369`, existing test `LoungePanel.test.tsx:349`). |
| 3 | A short balance disables the action with a reason; `price_changed` refreshes the prices. | `lounge-cost.test.ts › costCheck: spend == price ok, spend < price short (need, spend), loading and failed fail closed, price 0 needs no balance`. `LoungePanel.test.tsx › short balance: Add rows aria-disabled with the "You need 1 more cookie" note linked by aria-describedby; paid Skip aria-disabled with the reason`. `LoungeUploadForm.test.tsx › costBlock: submit aria-disabled, hint linked; queue-full hint wins over the balance hint`. `lounge-actions.test.ts › price_changed and not_enough_points call reloadCost and show the lounge text`. `lounge-upload.test.ts › reloadCost per code`. |
| 4 | No screen names the skipper; history shows the refund row anonymously. | `lounge-actions.test.ts › skip: announcements are "Skipped {title}." or the stale text; no name is ever passed`. `LoungePanel.test.tsx › skip markup and confirm contain the title only (no viewer name)`. `HistoryList.test.tsx › music_refund row: "Track refund", the title on the reason line, no "From …" line, no Reverse button`. Reviewer reads the diff: no copy function in `musicCopy.lounge.skip*` takes a name. |
| 5 | Keyboard operable, screen-reader labelled, works at 390 px. | `LoungePanel.test.tsx › Skip has an aria-label that starts with its visible text and names the track; the confirm is a labelled group; every new button has min-h-11; the balance line is plain text (not a live region); a priced tab label has no truncating class`. Manual in `pnpm dev`, width 390 px: the three tabs ("Add · 1 cookie", "Upload MP3 · 2 cookies", "My uploads") show their full text (wrapping to two lines is fine, no ellipsis); Tab reaches Skip, Enter opens the confirm and focus lands on "Keep playing", Esc returns focus to Skip; the confirm wraps under the title; the balance line wraps. |
| 6 | Stale-skip 200 is handled (ticket scope). | `lounge-actions.test.ts › skip 200 skipped:false announces "That track already ended. Nothing was charged.", sets focus to the heading and refreshes`. `lounge-api.test.ts › skip: POST …/queue/{itemId}/skip, body shape, a 200 without a boolean skipped is internal`. |
| 7 | Request ids follow D168 (ticket "Handle …", OQ-200). | `lounge-cost.test.ts › loungeOutcome: ok success; listed domain codes refused; unavailable, internal, cancelled, drive_error and access codes unknown` and `› requestIdFor: same key keeps the id, another key mints one`. `lounge-actions.test.ts › add: the same track after "unavailable" reuses the id; after a refusal or success a new id; another track a new id`. `lounge-api.test.ts › add body { trackId, requestId, expectedPrice? }; upload query carries requestId and expectedPrice`. Upload id rules in `lounge-cost.test.ts › uploadRequestKey`. |

## Ming verification after merge
- Release SIM-194..SIM-198 together (SIM-195 Q7). In an org with points on, with two members checked in to one
  lounge, on a phone-sized window (390 px):
  - A adds a track. A's balance line drops by 1 and A's history shows "Track queued".
  - B skips it through "Skip · 2 cookies" and the confirm. B's balance drops by 2. A's panel shows the next track
    and never B's name. A's history shows "Track refund" with the title and no name.
  - A skips their own playing track with "Skip (free)". No confirm opens and the balance is unchanged.
- In an org with points off: no prices, no balance and no restart note show. Skip appears only on one's own playing
  track.

## Files to create / modify
Line numbers are those of `ticket/SIM-198` after the rebase on `origin/main` (with #417, SIM-194, SIM-195).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/music/lounge-cost.ts` (new) | Pure module, no React. Types `LoungePrices { upload; queue; skip }` and `LoungeCost` = `{ kind: "off" }` \| `{ kind: "loading" }` \| `{ kind: "failed" }` \| `{ kind: "on"; prices; spend: number \| null; balance: "loading" \| "ready" \| "failed" }`. `costFromSettings(r)` (`enabled:false` → off; failure → failed; on → prices from `musicUploadPrice` / `musicQueuePrice` / `musicSkipPrice`). `costWithBalance(cost, r)` → `{ cost, pointsOff }` (`points_off` → off). Price pickers `addPrice = p.queue`, `uploadPrice = p.upload + p.queue` (same total as the merged `musicChargePlan`, `src/lib/points/music-charge.ts:23-25`), `skipPrice = p.skip`. `expectedPriceOf(cost, pick)` → number or null (null unless on). `costCheck(cost, pick)` → `ok` / `short { need, spend }` / `loading` / `unavailable` (off → ok; price 0 → ok without a balance; fail closed otherwise; same rule as the server, `music-charge.ts:28`: spend ≥ price). `costReason(check)` → copy or null. `skipControl({ cost, own, title })` → `{ text, priceShown: number \| null, aria, confirm: boolean } \| null` (null: another's item while not on). `loungeOutcome(r)` → `SubmitOutcome` (see Approach 4). `requestIdFor(prev, key, same, gen)`. `uploadRequestKey(form)` and `sameUploadKey`. | Pure logic first (rule 6); AC1, AC3, AC7 | No |
| `src/ui/music/lounge-cost.test.ts` (new) | Unit tests (see Tests). | R5 | No |
| `src/ui/music/useLoungeCost.ts` (new) | `"use client"` hook `useLoungeCost(pointsApi, enabled)`. `enabled` = `checkedInHere`. On mount it calls `pointsApi.settings()`, and when on, `pointsApi.me()` (`src/ui/points/points-member-api.ts:159-160`). Both use generation counters and a `mounted` ref (pattern `src/ui/portal/usePixelLook.ts:52-77`). `me()` is never called while off (409, `usePixelLook.ts:102`). It returns `{ cost, reload }`. `reload()` re-reads both. When its own read disagrees with `usePointsGate().on` it calls `gate.refresh()`; on `points_off` it calls `gate.markOff()` (`src/ui/points/points-gate.tsx:18-23`). | AC1, AC3 (reload on `price_changed`) | No |
| `src/ui/music/LoungePrice.tsx` (new) | Tiny view piece. `PricedText({ lead, price })` renders `lead · <CookieIcon/> 1 cookie` or `lead · free` (`CookieIcon` from `src/ui/CookieIcon.tsx`, used with `className="shrink-0"` as in `MissionCard.tsx:61`). `BalanceLine({ cost, onRetry })` renders "Your balance: <CookieIcon/> 12 cookies", or the loading text, or the failed text with a Try again button (`min-h-11`). The icon always sits right before the number and word (PTS-11). | AC1, PTS-11 | No |
| `src/lib/music/lounge-view.ts` | `loungeView` (lines 16-29): `who` gains optional `memberId?: string \| null` and `pointsOn?: boolean` (default null / false, so existing calls compile). `LoungeView` (lines 3-13) gains `skip: { itemId: string; own: boolean } \| null`. It is non-null only when `playing` is set, `checkedInHere` is true, `isAdmin` is false and `memberId !== null`, and the item is own (`playing.addedBy.memberId === memberId`) or `pointsOn` is true. | Display gate (OQ-203, Admin keeps Remove, Q5) | No |
| `src/lib/music/lounge-view.test.ts` | `skip` gate cases (see Tests). | R5 | No |
| `src/ui/music/lounge-api.ts` | `add` (line 29): `add(roomId, trackId, opts: { requestId: string; expectedPrice: number \| null })` sends `{ trackId, requestId }` plus `expectedPrice` only when not null (exact keys of the merged `validateLoungeAddBody`, `src/lib/validate/music.ts:205-231`). New `skip(roomId, itemId, body: { expectedPrice?: number })` does `POST …/queue/{itemId}/skip` with its own reader: `validState(b) && typeof b.skipped === "boolean"` into `{ state, skipped }` (else `internal`). `upload` (lines 33-58): args gain `requestId: string` and `expectedPrice: number \| null`. It copies `args.query` and sets both keys there (the merged `parseLoungeUploadQuery`, `music.ts:55-97`, accepts each once; `expectedPrice` integer 0..2000 without leading zeros, so `String(n)`), so `music-state.ts` `uploadQuery` (shared with the Music page, whose Admin route still refuses both keys, `music.test.ts:252`) is unchanged. | SIM-195/196 contracts, AC6, AC7 | No |
| `src/ui/music/lounge-api.test.ts` | Body, URL and query cases (see Tests). | R5 | No |
| `src/ui/music/lounge-actions.ts` | `createLoungeActions` options (lines 31-39) gain `reloadCost: () => void` and `newId?: () => string` (default `crypto.randomUUID`). `run()` (lines 45-75) gains an optional `onResult(r)` and an `announceOf(value)` alternative to the fixed `announce`. `add` (lines 78-83) becomes `add(roomId, track, expectedPrice)`; it keeps a closure `addRef` via `requestIdFor` keyed on the track id, and resets it unless `loungeOutcome` is `unknown`. New `skip(roomId, item: { id; title }, o: { own; expectedPrice })`: own sends `{}`, another's sends `{ expectedPrice }`; success announces `skipped(title)` or `skipStale` from `value.skipped`; `focus: { removed: item.id, next: null }` (the heading gets focus once the item is gone, existing effect `useLoungePanel.ts:79-88`). `reloadCost()` runs after a successful add or skip, on `price_changed`, `not_enough_points` and skip `not_allowed`, and on an unknown outcome. `not_allowed` for skip uses `copy.skipNotAllowed` (the existing `message()` at lines 42-43 already maps `not_allowed` to the per-action text). | AC2, AC3, AC6, AC7 | No |
| `src/ui/music/lounge-actions.test.ts` | New cases (see Tests). The existing `add` calls (lines 72-127) pass the new `expectedPrice` arg (null); the fake `api.add` (line 32) records the third arg. | R5 | No |
| `src/ui/music/useLoungePanel.ts` | Takes `pointsApi` and `ownMemberId` (options at lines 20-27). Calls `useLoungeCost(pointsApi, checkedInHere)` (new `checkedInHere` option; `LoungePanel` passes it). New state `skipConfirm: { itemId; price } \| null` next to `confirmId` (line 34). Its own effect closes it when the head id changes or the cost is no longer `on`. `toggleAdd`, `toggleMine` and `toggleUpload` (lines 108-132) also clear it. It does not reuse `confirmId` (frontend consult). Passes `reloadCost: cost.reload` to `createLoungeActions` (lines 66-77). `after()` (lines 48-58) calls `cost.reload()` when `e.reloadCost`. Passes `price` (`expectedPriceOf(cost, uploadPrice)`) and `canPay` (`costCheck(...).ok`) to `useLoungeUpload` (lines 59-65). Returns `cost`, `skipConfirm`, `setSkipConfirm`. | AC1–AC3 | No |
| `src/ui/music/useLoungeUpload.ts` | Options (lines 17-23) gain `price: number \| null` and `canPay: boolean`. `submit` (lines 37-58) returns early unless `canPay`. A `reqRef` holds `{ key: uploadRequestKey(form), id }` via `requestIdFor`. It sends `{ file, query: uploadQuery(form), requestId, expectedPrice: price }`. After the answer it clears `reqRef` unless the outcome is `unknown` (Cancel, network or 5xx keep it, so a re-submit of the same file, title and artist replays). A different file, title or artist mints a new id through the key. `reset()` (lines 68-72, only after a save) clears it. | AC3, AC7 (D168, SIM-195 upload replay) | No |
| `src/ui/music/lounge-upload.ts` | `LoungeUploadEffects` (lines 45-52) gains `reloadCost: boolean`, set in `loungeUploadEffects` (lines 74-95): true on success, `price_changed`, `not_enough_points`, and `cancelled` / `unavailable` / `internal` / `drive_error`. No other change: both cost codes are already outside `INPUT_REFUSALS` (lines 55-62), so they already refresh the state. `loungeUploadGate` is unchanged. | AC3 | No |
| `src/ui/music/lounge-upload.test.ts` | `reloadCost` per code. | R5 | No |
| `src/ui/music/LoungeUploadForm.tsx` | Props (lines 19-35) gain `price: number \| null` and `costBlock: string \| null`. Submit (lines 199-208, `icon="upload"` kept): children `PricedText({ lead: copy.uploadAndQueue, price })` when `price !== null`, else `upload.submit`. Hint (lines 194-198): the gate reason first (busy, queue full, file, title, licence, quota), then `costBlock`; `showHint` and the `aria-describedby` cover both. `aria-disabled` covers both. The `onSubmit` guard (lines 49-52) checks both. | AC1, AC3 | No |
| `src/ui/music/LoungeUploadForm.test.tsx` | Label and hint cases. The `props` helper (lines 15-29) gets `price: null`, `costBlock: null`. | R5 | No |
| `src/ui/music/LoungePanel.tsx` | Adapted to the #417 layout. (1) `LoungePanelViewProps` (lines 25-61) gain `ownMemberId: string \| null`, `cost: LoungeCost`, `onRetryCost`, and the `skip` group `{ confirm: { itemId; price } \| null; onAsk(itemId, price); onCancel(); onSkip(item, own, price) }`. `upload` becomes `Omit<LoungeUploadFormProps, "full" \| "price" \| "costBlock">`; the view computes `price` and `costBlock` from `cost` at line 243. `LoungePanelProps` (lines 445-455) gain `pointsApi` and `ownMemberId`. (2) Line 85: `loungeView(…, { …, memberId: p.ownMemberId, pointsOn: p.cost.kind === "on" })`. (3) Actions section (lines 202-249): when `v.canAdd` and the cost is not off, `BalanceLine` and (only when on) the restart note (Q8) come first, before the action-bar `role="group"` (line 204). (4) `TabToggle` (lines 263-289): `children` becomes `ReactNode` and a new `wrap?: boolean` replaces the truncating `CLIP` on the label span (line 286) with `break-words text-center leading-tight`, so a priced label wraps instead of being cut at 390 px. While on, the Add tab reads `PricedText({ lead: copy.addPriced, price: addPrice })` and the Upload tab `PricedText({ lead: copy.uploadPriced, price: uploadPrice })`, open or closed (the #417 tabs have one static label); off they read `copy.addOpen` / `copy.uploadOpen` as now. My uploads is unchanged. (5) `AddSection` (lines 291-324) gains `cost`: `disabledNote` (line 319) = `full ? copy.full : costReason(costCheck(cost, addPrice)) ?? undefined`; `actionLabel` (line 320) is `(t) => copy.addLabelPriced(t, price)` when on. (6) Head `<li>` (lines 149-196): a new `SkipControl` in the Remove slot (lines 183-194, only reachable when `v.canRemove` is false, since `v.skip` is null for Admins) when `v.skip` and `item.id === v.skip.itemId`. It follows the `OwnRow` pattern (lines 371-443): `data-skip-item-id` button, `variant="text"`, `min-h-11`; inline `role="group"` confirm with `aria-labelledby`; focus to `data-skip-keep` on open and back to the Skip button on cancel; `cancelOnEscape` (lines 360-369). While the confirm is open the `<li>` adds `flex-wrap` and the group takes `basis-full`, so the buttons sit under the title at 390 px. The paid button is `aria-disabled` with the `costReason` hint (linked by `aria-describedby`) when short, loading or failed. (7) `LoungePanel` (lines 458-521) passes `pointsApi`, `ownMemberId` and `checkedInHere` to `useLoungePanel`, and `cost`, `onRetryCost: m.cost.reload`, the `skip` group and the add `onAdd` with `expectedPriceOf(m.cost, addPrice)` to the view. | AC1–AC5 | No |
| `src/ui/music/LoungePanel.test.tsx` | New cases (see Tests). The `props` helper (lines 54-99) gets defaults `ownMemberId: null`, `cost: { kind: "off" }`, `onRetryCost: noop` and `skip: { confirm: null, onAsk: noop, onCancel: noop, onSkip: noop }`. Existing tests stay green (points off renders today's markup). | R5 | No |
| `src/ui/copy/music.ts` | `musicCopy.lounge` (lines 64-126) gains: `priceFree: "free"`, `addPriced: "Add"`, `uploadPriced: "Upload MP3"`, `uploadAndQueue: "Upload and queue"`, `addLabelPriced(title, price)` ("Add {title} to the queue, 1 cookie" / ", free"), `balance(n)` ("Your balance:" + amount), `balanceLoading`, `balanceFailed`, `retryCost: "Try again"`, `needMore(need, spend)` ("You need 1 more cookie. You have 0 cookies."), `costLoading: "Loading prices…"`, `costFailed: "Prices or your cookies could not be loaded."`, `restartNote` (Q8), `skip: "Skip"`, `skipFree: "Skip (free)"`, `skipPriced: "Skip"` (lead for `PricedText`), `skipAria(visible, title)` → "{visible}, {title}", `skipConfirm(title, price, spend)` ("Skip {title} for 2 cookies? You have 12 cookies; 10 left after."), `skipConfirmGo(price)` ("Skip for 2 cookies"), `skipKeep: "Keep playing"`, `skipped(title)` ("Skipped {title}."), `skipStale: "That track already ended. Nothing was charged."`, `skipNotAllowed: "You cannot skip this track now."`. `errors` (lines 97-102) and `uploadErrors` (lines 117-125) gain `not_enough_points: "You do not have enough cookies. Your balance was refreshed."` and `price_changed: "Prices changed. Check the new price and try again."` (lounge wording ahead of the generic `src/ui/copy/api.ts:150-151`). All amounts go through `cookies()` / `cookieNumber` / `cookieWord` (`src/ui/copy/cookies.ts:6-13`); no new plural rule; no "points"; no emoji. | D36, PTS-11 | No |
| `src/ui/copy/cookie-copy.test.ts` | New `it("lounge prices")`: every new amount template agrees in number for 0, 1, 2 and 1000, and 0 reads "free" where a price is shown. | PTS-11 copy tests | No |
| `src/ui/checkin/CheckinPage.tsx` | `const pointsApi = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch])` next to `loungeApi` (line 447). `<LoungePanel … pointsApi={pointsApi} ownMemberId={chatPanel.view.ownMemberId} />` (lines 814-823; `chatPanel` at line 230). `ownMemberId` is null for the D86 super-admin and until `/api/me` answers (`useChatPanel.ts:108`, exposed at line 195), so Skip stays hidden until then. | Own-item detection (SIM-196 Q4 default) | No |
| `src/ui/points/HistoryList.test.tsx` | Test only: a `music_refund` row (actor null, reason = title) and a `music_skip` row render the merged labels ("Track refund", "Skipped a track", `src/ui/copy/points.ts:132-133`) and the title, with no "From …" line and no Reverse button (same pattern as lines 50-66). | AC4 | No |

Files **not** changed (owned by the dependencies, or used as is): `src/ui/copy/points.ts` (SIM-194 labels, merged),
`src/ui/points/history-format.ts` (SIM-194 `canReverse`, merged), `src/ui/points/points-member-api.ts` (SIM-197
`readSettings`), `src/ui/copy/api.ts` and `src/lib/api/error.ts` (SIM-195 `price_changed`, merged at
`api.ts:150` and `error.ts:147`), `src/ui/music/TrackPicker.tsx` (only the existing `disabledNote` and `actionLabel`
props are used), `src/ui/music/music-state.ts`, `src/ui/points/request-id.ts` (used, not changed), `src/lib/icons.ts`
(no new icon: the cookie is `CookieIcon`, the tabs keep their #417 icons).

No file matches a High path.

## Data model / migration
None.

## API contract
None. No endpoint is added or changed. The client uses the endpoints of SIM-195 (merged), SIM-196 and SIM-197 as
listed in Assumptions A2 to A4.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/music/lounge-cost.test.ts › costFromSettings: enabled false → off; failure → failed; on → prices from musicUploadPrice/musicQueuePrice/musicSkipPrice, balance loading` | AC1 |
| `lounge-cost.test.ts › costWithBalance: spend ready; failure → balance failed; points_off → off with pointsOff true` | AC1 |
| `lounge-cost.test.ts › costCheck: off ok; price 0 ok while the balance is loading or failed; spend == price ok; spend < price short {need, spend}; settings loading → loading; failed → unavailable` | AC3 (edges 0, equal, one short) |
| `lounge-cost.test.ts › uploadPrice is upload + queue (1+1 → 2; 0+1 → 1; 0+0 → 0); expectedPriceOf is null unless on` | AC1, SIM-195 total |
| `lounge-cost.test.ts › labels: off → "Add track" / "Upload MP3" / "Upload" / "Skip"; on → "Add · 1 cookie", "Upload MP3 · 2 cookies", "Upload and queue · 2 cookies", "Add · free" at 0, 1000 → "1,000 cookies"` (via the copy functions the view uses) | AC1, PTS-11 |
| `lounge-cost.test.ts › skipControl: own on → "Skip (free)", no confirm; own off → "Skip"; another's on, price 2 → "Skip · 2 cookies" with confirm; price 0 → "Skip (free)", no confirm; another's while off, loading or failed → null; aria starts with the visible text and ends with the title` | AC1, AC2, Q6 |
| `lounge-cost.test.ts › costReason: short → "You need 1 more cookie. You have 0 cookies." (and 2 / 3 plural); loading and unavailable texts` | AC3 |
| `lounge-cost.test.ts › loungeOutcome: ok → success; not_found, invalid_request, not_a_lounge, not_allowed, not_checked_in, not_checked_in_here, track_hidden, already_queued, queue_limit, queue_full, price_changed, not_enough_points, licence_not_confirmed, invalid_option, audio_*, library_full, member_quota → refused; unavailable, internal, cancelled, drive_error, unauthenticated, forbidden, an unknown code → unknown` | AC7 (D168, fail-safe) |
| `lounge-cost.test.ts › requestIdFor keeps the id for the same key and mints for another; uploadRequestKey differs by file object, title and artist but not licence` | AC7 |
| `src/lib/music/lounge-view.test.ts › skip: null when stopped, not checked in here, Admin (own item too), memberId null; own item → { own: true } with points off or on; another's → only with pointsOn; only the head` | Display gate, OQ-203, Q5 |
| `src/ui/music/lounge-api.test.ts › add sends { trackId, requestId } and expectedPrice only when not null` | SIM-195 body |
| `lounge-api.test.ts › skip POSTs /api/rooms/{room}/music/queue/{item}/skip with an encoded item id and the body; 200 { …state, skipped } → value; a 200 without boolean skipped → internal; 409 price_changed → code` | SIM-196 contract, AC6 |
| `lounge-api.test.ts › upload query carries requestId and expectedPrice next to title/artist/licence; no expectedPrice key when null; the caller's URLSearchParams is not mutated` | SIM-195 query |
| `src/ui/music/lounge-actions.test.ts › add: passes requestId and expectedPrice; same track after "unavailable" reuses the id; after success, a refusal or for another track a new id` | AC7 |
| `lounge-actions.test.ts › add: price_changed and not_enough_points show the lounge text and call reloadCost; success calls reloadCost` | AC3 |
| `lounge-actions.test.ts › skip: own sends {} and announces "Skipped {title}."; another's sends { expectedPrice: 2 }; skipped:false announces the stale text; both set focus { removed, next: null } and refresh` | AC2, AC6 |
| `lounge-actions.test.ts › skip: not_allowed shows skipNotAllowed and reloads the cost; not_enough_points / price_changed reload the cost; a second call while busy does nothing` | AC3, OQ-203 |
| `lounge-actions.test.ts › skip announcements and errors never contain a member name (the item's adder name is in the fixture and absent from every set() call)` | AC4 |
| `src/ui/music/lounge-upload.test.ts › reloadCost: success, price_changed, not_enough_points, cancelled, unavailable, internal → true; audio_invalid, licence_not_confirmed → false; price_changed and not_enough_points refresh the state` | AC3 |
| `src/ui/music/LoungeUploadForm.test.tsx › submit reads "Upload and queue · 2 cookies" (CookieIcon aria-hidden next to the amount) when price 2, "Upload and queue · free" at 0, "Upload" when null` | AC1 |
| `LoungeUploadForm.test.tsx › costBlock: submit aria-disabled with the hint linked; a queue-full gate shows its own hint instead` | AC3 |
| `src/ui/music/LoungePanel.test.tsx › points on: the balance line "Your balance: 12 cookies", the restart note, "Add · 1 cookie" and "Upload MP3 · 2 cookies" tabs (open and closed), the priced tab label has no truncating class` | AC1, AC5 |
| `LoungePanel.test.tsx › points off: the markup contains no "cookie", no balance line and no restart note; tabs read "Add track" and "Upload MP3"; Skip only on the own head and reads "Skip"` | AC1, OQ-203 |
| `LoungePanel.test.tsx › balance loading and failed: the loading text; the failed text with a Try again button` | AC3 |
| `LoungePanel.test.tsx › short balance: Add rows aria-disabled with the need-more note linked by aria-describedby` | AC3 |
| `LoungePanel.test.tsx › Skip only on the head row; Admin sees Remove and no Skip; viewer not checked in sees no Skip` | Q5 |
| `LoungePanel.test.tsx › paid Skip: "Skip · 2 cookies" with aria-label "Skip · 2 cookies, {title}"; with skip.confirm set, the row shows a role=group labelled by the question "Skip {title} for 2 cookies? You have 12 cookies; 10 left after.", buttons "Skip for 2 cookies" and "Keep playing" (data-skip-keep), all min-h-11` | AC2, AC5, Q4 |
| `LoungePanel.test.tsx › own Skip (free) renders no confirm markup even when skip.confirm names another item` | AC2 |
| `LoungePanel.test.tsx › paid Skip short: aria-disabled with the reason linked` | AC3 |
| `LoungePanel.test.tsx › the skip area and confirm contain the track title and never the viewer's name` | AC4 |
| `src/ui/copy/cookie-copy.test.ts › lounge prices agree in number (0, 1, 2, 1000) and price 0 reads free` | PTS-11 |
| `src/ui/points/HistoryList.test.tsx › music rows: music_refund shows "Track refund" and the title, no granter line, no Reverse; music_skip the same with "Skipped a track"` | AC4 |

Focus moves (Keep on open, Skip on cancel, heading after a skip) run in `useEffect` and cannot be seen by
`renderToStaticMarkup`. They are checked by hand (AC5 row) and follow the tested `OwnRow` code.

## Approach
1. **Rebase** `ticket/SIM-198` on main once SIM-196 and SIM-197 are merged (SIM-194, SIM-195 and #417 already are).
   Check A3 and A4 against the merged code: the skip route, body and `skipped` flag; the three price keys in the
   public settings and the hardened `readSettings`. If anything differs, adapt to the merged code and record it in
   impl-log. The pure parts (steps 2, 3) and the add/upload request ids (A2, merged) can start before that.
2. **Pure first**: write `lounge-cost.ts` and the `lounge-view.ts` `skip` gate, with their tests.
3. **Copy**: add the strings in `musicCopy.lounge` and the `cookie-copy` test. Every amount uses `cookies()`. The view
   puts `CookieIcon` (aria-hidden) right before the amount. "free" never gets an icon.
4. **Request ids (D168).** The lounge results carry no HTTP status (`apiCall` / `sendAudio` return `{ ok:false,
   code }`), so `submitOutcome` (`request-id.ts:4-9`) cannot be used as is. `loungeOutcome` classifies by code
   instead:
   - a listed domain refusal (4xx, nothing written) is `refused`;
   - every other code is `unknown` (network `unavailable`, 5xx `internal` / `unavailable` / `drive_error`, `cancelled`,
     access codes, any unknown code).

   Keeping an id too long is harmless because the id is keyed on the track (add) or on file + title + artist
   (upload). A replay never covers a different action (SIM-195 Q8). Dropping it too early could double-charge.
   Skip sends no request id (SIM-196 Q1); the item id is the key.
5. **API, actions and upload** as in Files. Send `requestId` always. Send `expectedPrice` only while the cost is `on`.
   It is the price shown: queue price for add, upload + queue for upload, the confirm's stored price for a paid skip.
6. **Hook** `useLoungeCost` and the wiring in `useLoungePanel`: the `skipConfirm` state, the close-on-head-change
   effect, and `reloadCost` from the actions and from upload `after()`.
7. **View** (the #417 layout): the balance line above the action bar, priced tab labels that wrap, the Add note, the
   upload submit, `SkipControl` with the inline confirm. A paid skip calls `skip.onAsk(itemId, price)`. The confirm's
   Skip button calls `onSkip(item, false, confirm.price)` after `setSkipConfirm(null)`. An own skip calls
   `onSkip(item, true, null)` directly.
8. **CheckinPage** passes `pointsApi` and `ownMemberId`.
9. Run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Then do the
   manual 390 px and keyboard run in `pnpm dev` with points on and off.

Rules:
- **R1**: `src/lib/music/lounge-view.ts` stays pure lib with no copy. All new files are `src/ui/**` and import only
  `@/lib/*` and ui. No server import.
- **D36**: every word lives in `src/ui/copy/music.ts`. The `no-literals` test (`src/ui/copy/no-literals.test.ts`)
  covers components.
- **R6/D161**: the balance is `GET /api/points/me` of the current org only. No cross-org sum.
- **R7**: client side only. `apiFetch`'s single re-send on 401/403 carries the same body, so the same `requestId`
  goes with it.
- **R4**: no endpoint, label or reversal change. Those belong to SIM-194/195/196/197.
- **R5**: the tests listed.
- **Anonymity**: no skip copy takes a name. The skip response carries no actor (SIM-196). Other viewers' panels only
  see the queue advance on the next refresh, with no announcement.

## Specialist input used
- Frontend: pure state module, pattern `wardrobe-shop-state.ts` (`costCheck` = `unlockCheck`, fail closed, generation
  counters): **adopted**.
- Frontend: lounge-local price fetch instead of putting prices in the points gate context: **adopted**. The hook reads
  `/api/points/settings` itself, because the gate keeps only a boolean. Gate interplay is limited to `refresh` /
  `markOff`.
- Frontend: `aria-disabled` + `aria-describedby`, never native `disabled`; upload total = upload + queue; reasons
  "You need N more cookies": **adopted**. The short-balance hint is not added to `loungeUploadGate`. It is a separate
  `costBlock` shown after the gate reasons, which keeps the gate and its tests unchanged and matches the ux order
  (queue full and form issues first, balance last).
- Frontend: request-id keyed on track / file + metadata, kept on unknown, Cancel keeps it: **adopted**, with the
  code-based `loungeOutcome` (see Approach 4) because the lounge results have no status.
- Frontend: separate `skipConfirm` state (not `confirmId`), close when the item stops being the head: **adopted**.
- Frontend: request a `skipped` flag from SIM-196: **adopted there** (SIM-196 Q3 default (a)). This plan relies on it.
- Frontend: own-item detection by member id, never by name: **adopted** via `addedBy.memberId` and
  `ChatMe.memberId` (SIM-196 Q4 default (a)). No `mine` flag.
- Frontend / ux: Admin keeps Remove only: **adopted** (Q5).
- Frontend / ux: history labels for the four sources, `canReverse`: **not done here**. SIM-194 owns them (merged).
  This ticket adds only a render test (AC4); Q7 keeps "Track refund".
- ux 1: one balance line at the top of the Add/Upload area, not a live region; spend results go through the
  existing live region: **adopted**. The balance is not put in the announcement text (it is reloaded after the
  action).
- ux 2 vs frontend (where the Add price goes): **merged**. The Add tab reads "Add · 1 cookie" (spec wording, seen
  before opening). Each picker row's accessible name carries the price. A short balance reuses `disabledNote` (Q1).
- ux 3: submit "Upload and queue · 2 cookies": **adopted**. The Upload tab also reads "Upload MP3 · 2 cookies" (Q2).
- ux 5/6: Skip in the Remove slot, `variant="text"`, `min-h-11`; inline confirm "Skip {title} for 2 cookies? You have
  12; 10 left after." with "Skip for 2 cookies" and "Keep playing" (focus on Keep): **adopted** (Q4).
- ux 5: `aria-label` "Skip {title}, costs 2 cookies": **changed** to start with the visible text ("Skip · 2 cookies,
  {title}"), per the ux risk "label in name" for voice control.
- ux 8: `price_changed` closes the confirm and does not auto-retry: **adopted** (frontend preferred keeping it open).
  The new price then shows on the button.
- ux 9: points off shows "Skip" (not "Skip (free)") on one's own item: **adopted** (Q6). AC1 says no prices while off.
- Frontend: zero skip price on another's item → "Skip (free)" with no confirm: **adopted** (Q6). The spec confirms
  only the paid skip.

## Assumptions
- **A1. SIM-194 (merged, checked).** `POINTS_SOURCES` has `music_upload`, `music_queue`, `music_skip`, `music_refund`
  (`src/lib/points/sources.ts:12-15`); `pointsCopy.sources` reads "Track upload", "Track queued", "Skipped a track",
  "Track refund" (`src/ui/copy/points.ts:130-133`); `canReverse` is false for every music row
  (`history-format.test.ts:88`). SIM-198 adds no label.
- **A2. SIM-195 (merged #420, checked).**
  - `POST /api/rooms/{id}/music/queue` body `{ trackId, requestId?, expectedPrice? }`, exact keys, `requestId` a
    uuid, `expectedPrice` integer 0..1000 (`src/lib/validate/music.ts:205-231`, `EXPECTED_PRICE_MAX_ADD`).
  - The lounge upload query adds `requestId` and `expectedPrice` (integer 0..2000, the upload + queue total, no
    leading zero) (`music.ts:55-97`).
  - Response shapes are unchanged (`MusicStateDto`; upload `{ track, state }`, a replay 200). The client readers in
    `lounge-api.ts` need no change for them.
  - The server ignores `expectedPrice` while points are off; `price_changed` is checked before `not_enough_points`
    (`src/lib/points/music-charge.ts:22-28`).
  - Codes 409 `price_changed` and 422 `not_enough_points` with the standard body (`src/server/music/lounge.ts:40-41`,
    `library.ts:42-55`); both are in `API_ERROR_CODES` (`src/lib/api/error.ts:146-147`) and `src/ui/copy/api.ts:150-151`.
- **A3. SIM-196 (not merged; approved plan `/tmp/claude-0/s/530852725506/scratchpad/SIM-196-plan.md`, being
  implemented).**
  - `POST /api/rooms/{id}/music/queue/{itemId}/skip` takes `{ expectedPrice? }` (integer 0..1000, exact keys). `{}` is
    valid. There is no `requestId`.
  - The response is 200 `MusicStateDto & { skipped: boolean }`. `skipped: false` is the stale no-op.
  - Codes: 404, 400, 503, 409 `not_a_lounge`, 422 `not_allowed` (D86 / points off for another's item), 409
    `not_checked_in`, 422 `not_checked_in_here`, 409 `price_changed`, 422 `not_enough_points`.
  - Own-item detection compares `LoungeItemDto.addedBy.memberId` with `ChatMe.memberId` (its Q4 default (a)).
  - The refund row has actor `system` (null in history) and reason = track title, under the generic "Track refund"
    label (its Q5 default (a)).
  - An Admin may call the skip API, but this UI shows Admins Remove only.
- **A4. SIM-197 (not merged; PR #422, approved plan `/tmp/claude-0/s/530852725506/scratchpad/SIM-197-plan.md`).**
  - `PointsPublicSettings` gains `musicUploadPrice`, `musicQueuePrice` and `musicSkipPrice` (its A3).
  - `GET /api/points/settings` returns them to every member, always 200, also while off.
  - `points-member-api.ts` `readSettings` (today lines 54-55, only `enabled` checked) rejects a body with a missing or
    out-of-range price, so the lounge sees `{ ok:false, code:"internal" }` → cost `failed`.
  - This re-plan could not read the PR branch (no shell in the planner); the implementer checks these three points in
    Approach step 1.
- **A5.** The balance shown is `PointsBalanceDto.spend` from `GET /api/points/me` (current org, D161). It is reloaded
  after every add, upload or skip and on the two cost codes. The server stays the authority (`not_enough_points`).
- **A6.** While the prices are loading or failed, priced actions are blocked with a reason and a Try again button
  (fail closed, Q9). This also applies in a points-off org for the moment the settings read is pending, and while
  that read fails. Showing a price the member never saw would break OQ-200.
- **A7.** The stale-skip text is the same for one's own and another's item, and it never says who skipped or who
  played.
- **A8. Hotspots.** SIM-196 is IN_PROGRESS: per its plan it edits `src/lib/validate/music.ts`,
  `src/lib/points/music-charge.ts`, `src/server/**` and the queue route tests, none of the files in this plan.
  SIM-197 (PR #422) edits `src/ui/points/points-member-api.ts`, `src/ui/copy/points.ts` and `PointsSettingsView.tsx`;
  this plan reads the first and edits none of them. `src/ui/checkin/CheckinPage.tsx` is a frequent hotspot; the edit
  is a few lines, so a rebase is likely to be clean. #417 is already in the base, so no rebase conflict is expected on
  the music UI files.
- **A9. Size.** About 480 production lines and about 450 test lines:
  - `lounge-cost.ts` ~130
  - `LoungePanel.tsx` ~130 (the `TabToggle` wrap adds ~10)
  - copy ~50
  - actions ~45
  - `useLoungeCost` ~55
  - upload hook and form ~40
  - api ~25
  - `useLoungePanel` ~35
  - `lounge-view` ~12
  - `LoungePrice` ~30

  The production part is above the ~400 guide but in pure, well-patterned UI code. See the Split proposal fallback.

## Blocking questions
None. Questions 1 to 9 were answered at their defaults in the batch approval (ticket.md Notes, 2026-12-10) and are
kept as decisions:
1. Add price on the Add tab ("Add · 1 cookie"); each picker row's spoken name says the price.
2. Upload tab reads "Upload MP3 · 2 cookies"; the form's submit reads "Upload and queue · 2 cookies".
3. One balance line, "Your balance: 12 cookies", at the top of the Add/Upload area, only while points are on.
4. The paid skip confirm shows the balance after.
5. Admins see Remove, never Skip.
6. Another's item at skip price 0 reads "Skip (free)" with no confirm; one's own item reads "Skip" while points are
   off.
7. The refund row keeps "Track refund" with the title, no name.
8. The restart note shows in the Add/Upload area while points are on.
9. Prices or balance not loaded: priced actions blocked with a reason and Try again.

## Re-plan changes
Versus the approved plan (batch 2026-12-10-6). None changes behaviour Ming approved.
1. **Dependencies.** SIM-194 and SIM-195 are now merged; A1 and A2 cite the merged code instead of plans. The field
   names (`requestId`, `expectedPrice`), ranges (0..1000 add, 0..2000 upload), codes and the "price before balance"
   order match what the approved plan assumed, so no logic changes. SIM-196 and SIM-197 stay on their approved plans
   (A3, A4); Approach step 1 now names only those two for the post-merge check.
2. **#417 panel layout.** The approved plan placed the priced labels on disclosure toggles whose text changed when
   open ("while closed; open and off labels are unchanged"). #417 replaced them with a segmented tab bar
   (`TabToggle`, `LoungePanel.tsx:263-289`) whose labels are static and truncated with `CLIP`. The plan now:
   - shows the priced label on the Add and Upload tabs whether open or closed (the tabs have one label; the price
     is still seen before opening, as approved in Q1/Q2);
   - makes `TabToggle` accept a `ReactNode` label and a `wrap` mode, so "Upload MP3 · 2 cookies" wraps instead of
     being cut at 390 px (AC5).
   The wording is unchanged.
3. **Balance line placement.** "Starts the `v.canAdd` section" now means: above the #417 action-bar group
   (`LoungePanel.tsx:204`), inside the actions section (lines 202-249). Same place for the user (top of the
   Add/Upload area, Q3).
4. **Skip slot and confirm.** The Remove slot is now `LoungePanel.tsx:183-194` and the `OwnRow` pattern is at
   lines 371-443 (`cancelOnEscape` at 360-369). The head `<li>` is a single `items-center` row, so the plan adds
   `flex-wrap` / `basis-full` while the confirm is open (same behaviour as approved: buttons under the title).
5. **Upload form.** `LoungeUploadForm` was rewritten (drop zone, icon submit). The price and `costBlock` props keep
   the same meaning; line references now point at the new hint (194-198) and submit (199-208). `LoungePanelViewProps
   .upload` omits `price` and `costBlock`, which the view computes from `cost`.
6. **`lounge-upload.ts`.** The approved plan said the two cost codes "join the refresh path". They already refresh
   (not in `INPUT_REFUSALS`, lines 55-62), so the only change is the new `reloadCost` flag.
7. **Line numbers** updated throughout (`useLoungePanel.ts` focus effect 79-88, toggles 108-132; `lounge-actions.ts`
   `run` 45-75; `usePixelLook.ts` 52-77; CheckinPage 447 and 814-823; `useChatPanel.ts` 108/195). History labels
   now cite the merged `copy/points.ts:130-133`.
8. **Copy.** The new strings are the same. The approved plan's lounge texts for `price_changed` and
   `not_enough_points` are kept; they take precedence over the merged generic texts in `copy/api.ts:150-151`
   (the generic `not_enough_points` reads "…for this item", wardrobe wording).
9. **Size** estimate +10 lines for the `TabToggle` wrap.

## Split proposal
None by default. If the implementer passes about 550 production lines, the fallback split is:
- **SIM-198**: prices, balance, the restart note, request ids, the cost errors on Add and Upload, and the history test.
- **SIM-198.1**: Skip with the confirm (lounge-view `skip`, `SkipControl`, `actions.skip`, `api.skip`, skip copy and
  tests).

SIM-198.1 depends on SIM-198's `lounge-cost.ts` and `useLoungeCost`.
