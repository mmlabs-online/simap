# Consult — frontend-developer — SIM-198 (2026-12-10)

## SIM-198 consult (frontend, read-only)

Caveat: SIM-195/196/197 are still BACKLOG tickets. No skip route, no `requestId`/`expectedPrice` handling and no music price fields exist in code yet. I checked `src/lib/points/settings.ts` (only `enabled` matched) and `src/lib/validate/points.ts` (nothing). Everything about the API shape below comes from the tickets and spec, so SIM-198 must match what SIM-195/196/197 actually merge. In particular, confirm the field names for the prices (`musicUploadPrice`, `musicQueuePrice`, `musicSkipPrice` are placeholders), the skip route path and the response body.

### Findings

**Panel structure**
- `src/ui/music/LoungePanel.tsx` has a pure `LoungePanelView` (l.79-222) and a `LoungePanel` wrapper (l.391-454). The wrapper builds the `add`, `mine` and `upload` prop groups from `useLoungePanel` (`src/ui/music/useLoungePanel.ts`).
- Queue rows render at l.120-159. The head item (`head`, l.121) is the playing one. The only per-item action today is Admin `Remove` (l.146).
- Add track (l.166-174) and Upload MP3 (l.180-188) are tonal toggle buttons, so the price label goes on the toggle: "Add · 1 cookie". The real action sits inside `TrackPicker` (`actionLabel={copy.addLabel}`, l.253) and in the upload form's submit button (`LoungeUploadForm.tsx` l.134-140, label `upload.submit`).
- `loungeView` (`src/lib/music/lounge-view.ts:16`) is a pure gate: `canAdd`, `canRemove`, `playing`. A `canSkip` gate is natural there. Skip is visible when `checkedInHere` and there is a playing item, and the item is the viewer's own, or (another's and points on). The server enforces it.
- `LoungeItemDto.addedBy` carries a name. I did not check whether it has a member id. Own-item detection needs the viewer's member id or a server flag such as `mine`. Check `src/lib/music/types.ts`, and ask SIM-196 to add `mine: boolean` if it is missing. Do not compare names.

**Actions and state**
- `createLoungeActions` (`src/ui/music/lounge-actions.ts:31`) runs one call at a time through `run()`. Errors go through `message(code, own)`, which reads `copy.errors[code]` and falls back to `apiErrorMessage`. After every call it does `o.refresh()` (l.74), and the panel reads the shared snapshot instead of keeping its own queue copy. That fits the stale-skip 200: the refresh shows the real state.
- `run()` only handles `ok`/`code`, so `price_changed` and `not_enough_points` need extra effects (reload prices and balance). Follow the `reloadLibrary` pattern at l.61 and l.70-71.
- `createLoungeApi` (`src/ui/music/lounge-api.ts:29-31`) has `add(roomId, trackId)` and `remove`. It needs `add(..., {requestId, expectedPrice})`, `skip(roomId, itemId)` (POST `.../queue/:itemId/skip`) and upload support. Upload sends the MP3 as the body with metadata in the query string (l.42, `uploadQuery` in `music-state.ts:98`), so `requestId` and `expectedPrice` go in the query for upload and in the JSON body for add.
- `apiCall` and `RoomMusicResult` come from `../mapItems/map-items-api` and `./room-music-api`. Their error shape is `{ok:false, code}`. I did not check whether the HTTP status is passed through. `submitOutcome` needs a `status`. Check this before reusing `submitOutcome`.

**Prices, balance and the points gate**
- Points on/off: `usePointsGate()` (`src/ui/points/points-gate.tsx:66`), provided by `AppShell` (`AppShell.tsx:70`), so `CheckinPage` is inside it. One `GET /api/points/settings` per org. Hiding is UX only.
- Prices: `createPointsMemberApi(...).settings()` (`src/ui/points/points-member-api.ts:159`) returns `PointsPublicSettings` (`src/lib/points/history.ts:67`, which is `PointsSettings` minus the grant caps). SIM-197 adds the three prices to `PointsSettings`, so they arrive here automatically. The gate stores only a boolean (`gateFromSettings`), so the lounge needs its own prices fetch. Options: add the prices to the gate context, or call `pointsApi.settings()` in the lounge hook. A hook is the smaller change and keeps the gate untouched. Also fix `readSettings` (l.54-55): it only checks `enabled`, so it would pass a body with missing prices. Validate the three prices as numbers.
- Balance: `pointsApi.me()` (l.160) returns `PointsBalanceDto.spend` (the spend balance of the current org only, D161). Never ask while points are off, because the server answers 409 (see `usePixelLook.ts:102` comment). `r.code === "points_off"` means call `gate.markOff()` (`usePixelLook.ts:74-76`).
- Best template: `src/ui/portal/wardrobe-shop-state.ts` and `usePixelLook.ts:62-140`. It has a `ShopState` with `balanceStatus` loading/ready/failed, `unlockCheck` (affordable when balance >= price, l.42-52, fail closed while loading), `checkReason` ("You need N more cookies", `portal.ts:215`) and `settleUnlock` with a `not_enough_points` case that reloads the balance and a `generation` counter against stale replies. Mirror this as a pure `lounge-cost-state.ts`.

**Request-id rules (D168)**
- `src/ui/points/request-id.ts`: `submitOutcome(r)` returns success, refused (4xx) or unknown (network or 5xx), and `nextRequestId(current, outcome, gen)` keeps the id only on unknown. `unlockRequestId(prev, itemId, gen)` (`wardrobe-shop-state.ts:63`) keeps the id only for the same item.
- Apply the same rule to add: key the ref on trackId. For upload, key it on the file plus metadata, because the id is also the "no second track" guard.
- Reset the id on success, any 4xx refusal (including `price_changed`, `not_enough_points`, 409/422), and when the track or file changes. Keep it on a network error or 5xx. Upload also keeps it after the user Cancels, because the abort is an unknown outcome and the server may have written. Cancel then re-submit of the same file should reuse the id. A different file or edited title makes a new id. `useLoungeUpload.reset()` (l.68-72, collapse) should clear the id only after a definite outcome.
- Skip needs no ledger request id, since the server dedupes by item id (one skip row per member per item). The item id in the URL is the idempotency key, so a double click is safe.

**Skip and confirm**
- Existing inline-confirm pattern: `OwnRow` (`LoungePanel.tsx:304-376`) uses `confirmId` state, a `role="group"` with `aria-labelledby`, focus moved to the "Keep" button on open and back to the row button on close, and `cancelOnEscape` (l.294) so Esc does not close the surrounding dialog. Reuse this for the paid skip confirm. A new `skipConfirm: { itemId, price } | null` state in `useLoungePanel` is needed. Do not reuse `confirmId`: `toggleAdd`, `toggleMine` and `toggleUpload` reset it (l.113, 121, 130), which is right for the My uploads confirm but wrong to share.
- Store the confirm against the item id and the price shown. On submit, send the item id the member saw. Close the confirm when that item stops being the head (derive from `state`, as the `focus` effect does at l.81-88).
- Stale-skip 200: the response is 200 with nothing skipped, so the client cannot tell from `ok` alone. Compare the returned state against the pre-call state, or check whether `itemId` is still in the queue or still the head. If it is not the head, show the neutral notice "That track had already ended. Nothing was charged." via `announce`, then refresh the balance anyway. Clarify with SIM-196 whether the 200 body carries a `skipped: boolean`. A flag is far more reliable than diffing, so request one.
- After a successful skip, reload the balance. The playing row is replaced, so move focus to the heading, like the existing `focus` effect (l.81-88).
- Anonymity: the skipper's name must not appear anywhere. Do not put the actor in announcements or `aria-label`. Use "Skip" labels only.

**Cookie copy and icon**
- `src/ui/copy/cookies.ts`: `cookies(n)` gives "1 cookie" / "2 cookies" with the single plural rule and `cookieNumber` for thousands. For zero use "free", for example `const price = (n) => n === 0 ? "free" : cookies(n)`. Do not add another plural rule.
- `src/ui/CookieIcon.tsx` is decorative (`aria-hidden`). It must sit next to the word "cookie(s)", never alone.
- Strings go in `src/ui/copy/music.ts` (`musicCopy.lounge`, l.64), as functions of price or balance, plus `errors` entries for `not_enough_points` and `price_changed`. Existing `message()` maps `not_allowed` to a per-action text (l.42-43), and the points-off skip of another's item returns `not_allowed`, so add a `skipNotAllowed` string. Keep UI copy in `src/ui/copy/` (D36); a `copy-ok:` comment exists for exceptions.

**History labels**
- `src/ui/copy/points.ts:119-129` `sources` map is keyed by ledger source and `sourceLabel` (`history-format.ts:32`) falls back to `history.otherSource`. SIM-195/196 add `music_upload`, `music_queue`, `music_skip`, `music_refund` to `POINTS_SOURCES` (`src/lib/points/sources.ts:2`). Add labels there: "Music upload", "Music queue", "Music skip", and for refund "Your track was skipped".
- The spec wants the title with the refund label. `PointsHistoryItem` (`history.ts:9`) has `reason` (nullable). Verify that SIM-196 puts the track title in `reason` for `music_refund`, then render it on its own line. Confirm what SIM-196 returns. Keep `actor` null for system rows, and `granterText` (`history-format.ts:36-44`) already ignores sources outside `grant` and `mission`, so no skipper leaks.
- `canReverse` (`history-format.ts:54-58`) only excludes `purchase` and `reversal`. Music spend and refund rows should not be reversible either, so extend it. That change is small but needed; check whether SIM-195/196 already cover it.
- `src/ui/copy/cookie-copy.test.ts` and `history-format.test.ts` show the test style to follow for the new labels.

### Recommendations (tie to acceptance criteria)
1. AC1 (prices and balance only while points are on): new hook `useLoungeCost` (or inside `useLoungePanel`) reads `usePointsGate().on`. While on, it fetches `settings()` and `me()` with generation counters (pattern `usePixelLook.ts:62-77`). While off, it returns `null` and the view shows nothing. Pass `cost: {prices, spend, status} | null` into `LoungePanelView` as a new prop group.
2. AC3 (disabled with a reason): pure `addCheck(cost, price)` like `unlockCheck`: ok, short (need N), loading, unavailable. Use `aria-disabled` plus `aria-describedby` to a hint, as `LoungeUploadForm` does (l.134-140), not the HTML `disabled` attribute. Reasons: "You need N more cookies". Fail closed while the balance is loading or failed. Upload total is `uploadPrice + queuePrice`. Add a `short` reason to `loungeUploadGate` (`lounge-upload.ts:15-29`) next to `queueFull`.
3. AC3 (`price_changed`): on 409 `price_changed`, reload prices and balance, keep the confirm or form open, show "Prices changed. Check the new price and try again." and reset the request id (definite 4xx). Send `expectedPrice` on add, upload and skip. For skip, the price on the button is the `expectedPrice`.
4. AC2 (paid skip needs a confirm, free own skip does not): own item calls `skip` directly. Another's item opens the inline confirm: "Skip {title} for 2 cookies? Your balance is N." with Skip and Keep (keep focus handling per `OwnRow`).
5. Skip button on the head row only. Button names: "Skip (free)" and "Skip · 2 cookies"; `aria-label` includes the track title, for example "Skip {title} for 2 cookies". Admins keep Remove on every item, per the spec ("An Admin removes instead of skipping"), so hide Skip for an Admin. Hidden on another's item while points are off (`loungeView` gate). A zero skip price reads "Skip (free)" on another's item too, but still confirm only when price > 0; check this against the spec ("paid skip needs a confirm").
6. AC5: all targets `min-h-11`; the head row uses `flex-wrap` already (l.127), so buttons wrap at 390 px. Announce results through the existing `aria-live` region (l.217).
7. Split the work as the repo does: pure state in `src/ui/music/lounge-cost-state.ts` (price labels, checks, settle), thin hook, view props. Keep `src/lib` free of copy.

### Tests (R5)
- Pure unit tests, no DOM: button label and disabled reason per price (0, 1, 2, plural), balance (short, exact, loading, failed) and points on/off, for Add, Upload, Skip own, Skip other, Skip other with points off; request-id keep or reset per outcome (success, 4xx, network, 5xx) and per changed track or file; `settle` for `not_enough_points`, `price_changed`, stale 200, `not_allowed`.
- Component tests in the style of `LoungePanel.test.tsx` and `NowPlaying.test.tsx`: confirm opens, focus moves to Keep, Esc cancels without closing the dialog, no confirm on own skip, no price or balance text at all when points are off, no skipper name in the DOM.
- `lounge-api.test.ts`: body and query shape (`requestId`, `expectedPrice`), skip URL and method.
- History: label tests in `history-format.test.ts` for the four new sources, `canReverse` false for them.
- Run `pnpm typecheck`, `pnpm check:layers` (UI imports only `lib`), `pnpm format:check`, `pnpm test`.

### Risks
- Contract drift: SIM-198 depends on three unmerged tickets. Field names, the skip response (does it say whether anything was skipped?) and `reason` carrying the track title are unverified.
- Stale-skip 200 is indistinguishable from success without a flag or a diff of the state. A diff can misjudge when the queue refreshes between the call and the response.
- Balance staleness: the balance changes by other tabs, refunds and check-in earnings. The server stays authoritative (`not_enough_points`), so on that code reload the balance. Never disable permanently on a stale client balance without a reload path.
- Upload `requestId` in the query string appears in access logs. It is a random UUID with no personal data, which is acceptable, but confirm that SIM-195 reads it from the query and not a header.
- `readSettings` currently accepts any body with `enabled`, so a missing price field could show as `undefined` or NaN. Validate.
- Anonymity leak path: any DOM text, `aria-label` or announcement that includes the skipper. The history refund row is the main place; keep the label static.

### Open questions
1. Own-item detection: does `LoungeItemDto` carry the owner's member id or a `mine` flag? If not, SIM-196 or SIM-195 must add it (a name comparison is unsafe).
2. Exact skip 200 body and `price_changed` body (does it return the current prices so the client can skip a refetch?).
3. Does `/api/points/settings` expose the prices to Users, and under which field names (SIM-197)?
4. Zero skip price on another's item: label "Skip (free)" with no confirm? Spec says only the paid skip needs a confirm.
5. Admin: Remove only (spec) or Skip too? Recommend Remove only.
6. Should the balance appear persistently in the panel header or only inside the Add and Upload sections and the skip confirm? The spec says "show the price and the balance" on those actions; a single "Your balance: N cookies" line in the panel is simplest and avoids repeating it.
7. Should the points gate context itself carry prices, so other screens can reuse them, or stay lounge-local?

Key files: /home/user/simap/src/ui/music/LoungePanel.tsx, /home/user/simap/src/ui/music/useLoungePanel.ts, /home/user/simap/src/ui/music/lounge-actions.ts, /home/user/simap/src/ui/music/lounge-api.ts, /home/user/simap/src/ui/music/useLoungeUpload.ts, /home/user/simap/src/ui/music/LoungeUploadForm.tsx, /home/user/simap/src/lib/music/lounge-view.ts, /home/user/simap/src/ui/points/points-member-api.ts, /home/user/simap/src/ui/points/points-gate.tsx, /home/user/simap/src/ui/points/request-id.ts, /home/user/simap/src/ui/portal/wardrobe-shop-state.ts, /home/user/simap/src/ui/portal/usePixelLook.ts, /home/user/simap/src/ui/copy/cookies.ts, /home/user/simap/src/ui/copy/music.ts, /home/user/simap/src/ui/copy/points.ts, /home/user/simap/src/ui/points/history-format.ts, /home/user/simap/src/lib/points/sources.ts, /home/user/simap/src/lib/points/history.ts, /home/user/simap/src/ui/CookieIcon.tsx.
