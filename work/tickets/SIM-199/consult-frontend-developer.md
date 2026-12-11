## Findings

### Data sources
- **Settings:** the client call is `createPointsMemberApi(fetcher).settings()` in `src/ui/points/points-member-api.ts:164`.
  - The route `GET /api/points/settings` returns `toPublicSettings(s)` with no-store.
  - The loose reader `readSettings` (lines 57-60) checks only `enabled` and the three music prices, then casts to `PointsPublicSettings`.
  - That is too weak for this page: the checkin, early, device and profile on/off flags and points, the cutoff, the kudos values and the music prices are all unchecked.
  - `settings()` also feeds `PointsGateProvider` and the Admin settings page. Do not tighten it, because the gate fails closed on a reader mismatch. Add a second method, e.g. `publicSettings()`, with a strict reader.
  - The strict reader should check the 16 public keys: booleans for the on flags, integers in range for points, prices 0..1000, the cutoff via `minutesToTime(n) !== null`, and the kudos values.
  - `src/ui/points/points-member-api.test.ts` already exists and is the place for its tests.
- **Missions:** `createMissionsApi(apiFetch).open()` in `src/ui/missions/missions-api.ts:203` calls `/api/missions`, which is user-tier.
  - It is cursor-paged. The default `POINTS_PAGE_DEFAULT` is 20 (`src/lib/points/history.ts:5`) and the max is 50. The page returns `{items, nextCursor, waiting}`.
  - A true "number of open missions" would need every page. One read gives `items.length` plus `nextCursor !== null`. Show the count as "N+" (or "Several") when `nextCursor` is set, or word it with no number (default in the first Recommendation).
  - A `points_off` error code means treat the gate as off, as `MissionsPage` does.
  - Any other failure should degrade to a row with no count and must not break the page.
- **Wardrobe:** `createWardrobeApi(apiFetch).load()` in `src/ui/characters/wardrobe-api.ts:36` calls `GET /api/wardrobe-items`, which is user-tier.
  - It returns `{items: Record<slot, WardrobeItemDto[]>}`.
  - `hidden: boolean` and `price: number | null` (null = free) are in `src/lib/wardrobe/types.ts:32-44`.
  - The builder should flatten all slots, drop `hidden`, keep `price !== null` (and `> 0` to be safe), then count and take min and max.
  - Hidden items the member owns are still left out. That is correct for a rules page.
- **Ranking page wiring** (the pattern to copy):
  - `src/app/(app)/missions/ranking/page.tsx` is `import { RankingPage } from "@/ui"; return <RankingPage />`.
  - `src/ui/index.ts:50` exports `RankingPage`.
  - `RankingPage` (client) uses `useApiFetch`, `useMemo(createPointsMemberApi)`, `usePointsGate()` and `useLoaded`. It calls `markOff()` when the error code is `points_off`.
  - `RankingView` is pure. For `gate === "off"` it renders the h1 plus a Card "Cookies are turned off" (copy `rankingCopy.off`). It is an in-page fallback, not a redirect. The gate is `unknown | on | off`, and `unknown` shows a skeleton.
  - Mirror this for `/missions/rules`. Add `src/app/(app)/missions/rules/page.tsx` and export a `CookieRulesPage` from `src/ui/index.ts`.
  - Link constants live in `RankingLink.tsx` (`RANKING_PATH`). Add `RULES_PATH` for SIM-200.
  - The page calls settings itself (a second call after the gate's). `gateFromSettings` is reusable on that result, so the page can set its own state from `enabled`.
  - A super-admin grant account may open it read-only, so do not block on tier or membership.
  - `/missions` and `/missions/ranking` are the only `/missions` paths I found, with no route table. I did not check the Missions nav highlight (prefix match on `/missions`). Check it in manual QA.

### How first check-in and early bonus combine (`src/server/presence/presence.ts:225-232` and `:317-328`, `src/server/points/auto.ts`)
- They are two independent rules, each with its own on flag and points (`AUTO_RULES` in `src/lib/points/auto.ts`).
- Both are tried in sequence on the same check-in: `grantAuto(checkin)` then `grantAuto(checkin_early, when beforeCutoff)`.
- Each is gated by `grantCore`: points on, that rule on, member active, not leaving, and one ledger row per (member, source, work date) via the ledger key.
- They only fire when the decision is `insert`, which means the first check-in row of the UTC+7 work date. A reopen after check-out pays nothing.
- A provider-synced check-in pays only if its work date is today.
- `beforeCutoff` is strictly before: a check-in at exactly 09:00:00 is not early. The cutoff is in minutes after 00:00 UTC+7.
- Real behaviour:
  - Early on and first-check-in off: the early bonus pays alone.
  - Both on: two rows, e.g. +2 and +5, on the same first check-in.
  - So "on top of the first check-in" is only true when both are on. Wording must be conditional.
- Defaults: `checkinOn` false (2 points), `checkinEarlyOn` true (5 points).
- Suggested rows:
  - First check-in: "Your first check-in of the day", once per work date (UTC+7).
  - Early: "First check-in of the day before HH:MM (UTC+7)". Add "on top of the first check-in reward" only when `checkinOn` is also true. Add the honour-system line.

### Refund rules running after SIM-196.1 (merged, PR #427)
- Source: `src/lib/music/lounge.ts` (`refundAmount`, `refundsOf`, `exitRefunds`, `dropRefund`) and `src/lib/points/music-charge.ts`.
- Amount rule: `refundAmount` is 0 if `paid <= 0`, half rounded up (`ceil(paid/2)`) if the item was playing when cut short, else the full `paid`. "paid" is what was paid at queue time, not the current price.
- Where it applies:
  - Skip of another member's playing item: the owner gets `ceil(paid/2)`. The skipper pays the skip price. That money is not passed to the owner (spec out of scope). Skipping your own item is free with no refund.
  - Admin remove, track hidden or deleted, room disabled, lounge mark cleared and room deleted: a pending item gets the full queue price, the playing head gets half.
  - Day end (UTC+7 midnight) on the first read of the new date: items that ended before midnight are played (no refund), the one playing at midnight gets half, the rest get the full amount.
  - Upload failure: the queue price is refunded, never the upload price (`lounge-upload.ts`).
  - A deactivated member gets no refund on any path.
  - A server restart loses the queue with no refund (OQ-196).
  - Refunds are written even while points are off.
- Where the spec sketch is looser than the code: PTS-13 says "if your track is removed before it plays ... you get the queue price back". The code gives half when the removed item is already playing, including an Admin remove of the playing head. Suggested honest wording:
  - "If your track is skipped, removed or cut short while it plays, you get half of what you paid to queue it back, rounded up."
  - "If it is removed before it plays (track removed, room closed or day ends), you get all of it back."
  - "The upload price is not refunded."
  - "A server restart clears the queue without a refund."
- Show the refund lines only when the queue price is above 0. With queue price 0 there is nothing to refund.
- Open item from SIM-196.1 handoff: Ming had A1 pending (the uploader's own item is refunded) and A2 (align `removeFromLounge`). I did not check whether those were resolved. Do not state anything on those two edges.

### Cutoff formatter
- `minutesToTime(minutes): string | null` exists at `src/ui/points/points-state.ts:74` ("09:00"; null for invalid, negative or at least 1440).
- It is already reused by `celebration-lines.ts` (`celebrationCutoffText`).
- The builder should take a `string | null` or call `minutesToTime` and, if null, drop the time and show the generic line. The strict reader should already reject invalid cutoffs.

### Pure row builder location
- A `src/ui` module fits: `src/ui/points/cookie-rules-rows.ts` (it needs `minutesToTime` from `points-state`, and `lib` must not import `ui`).
- Input: public settings, an optional mission count (`{count, more}`) and the wardrobe items (nullable on failure). Output: sections of typed rows `{key, label, note?, amount (number|"free"), kind}`.
- It imports nothing server-side, so `pnpm check:layers` stays clean.
- Copy goes in a new `src/ui/copy/cookie-rules.ts`, reusing `cookies`, `signedCookies` and `cookieWord` from `./cookies` (plural rule) and the PTS-10 / OQ-188 lines from `pointsCopy`. Check the existing copy before adding new strings.
- Add plural and singular cases to the copy test pattern in `src/ui/copy/cookie-copy.test.ts`, or a new `cookie-rules.test.ts`.

### Pinned key test for `toPublicSettings`
- The current test in `src/lib/points/history.test.ts:59-67` derives its expectation from `POINTS_DEFAULTS` keys minus the three limits. A new `PointsSettings` field is therefore exposed automatically and the test still passes. That is exactly the gap SIM-199 names.
- Replace or add a test with a literal sorted array of the 16 keys:
  - `adminGrantCap`, `managerGrantCap` and `managerMonthlyBudget` are absent.
  - The rest: `enabled`, `checkinOn`, `checkinPoints`, `checkinEarlyOn`, `checkinEarlyPoints`, `deviceReturnOnTimeOn`, `deviceReturnOnTimePoints`, `profileCompleteOn`, `profileCompletePoints`, `checkinCutoffMinutes`, `kudosPoints`, `kudosWeeklyBudget`, `kudosPairLimit`, `musicUploadPrice`, `musicQueuePrice`, `musicSkipPrice`.
- The failure message should say a new key needs a deliberate decision to expose it.
- Also pin the strict reader: it rejects a body with missing keys, and it ignores extras.

### Testability
- Vitest runs with `environment: "node"` and the existing view tests use `renderToStaticMarkup` (e.g. `RankingView.test.tsx`).
- Split as the ranking page does:
  - The pure view `CookieRulesView({gate, status, rows, ...})` is testable with `renderToStaticMarkup`. Check the h1, one h2 per section, the right-aligned amount class with `whitespace-nowrap`, and that grant limit numbers do not appear.
  - The container with hooks (`CookieRulesPage`) stays untested, as `RankingPage` is.
- Row builder tests cover: each rule on and off, no rule on (a section note plus Send a cookie, missions and grants still listed), cutoff formatting, price 0 as "free", refund lines on and off with queue price 0, singular and plural, no grant limits, and no wardrobe items priced.
- For the 390 px criterion (amounts right-aligned, no wrap, one column), use semantic markup, e.g. a `<dl>` or `<ul>` with `flex justify-between gap`, `min-w-0` on the label and `whitespace-nowrap shrink-0 text-right` on the amount. This can only be checked by class names in tests, so do a manual check.

## Recommendations (each tied to an acceptance criterion)
1. Strict reader plus `publicSettings()`, leaving `settings()` alone (criteria 1 and 3). Missions: read page 1 only. Show a count (with "+" when `nextCursor` is set) or avoid a number and say "Missions with a reward set per mission". A missions or wardrobe read failure must not block the page.
2. Early/first-check-in wording follows the real code as above (criterion 1). Use "first check-in of the day", UTC+7, strictly before the cutoff.
3. Refund copy as above (criterion 2). Make the builder emit refund lines only when the queue price is above 0. Use "half ... rounded up" for a playing item and "all of it" for items not yet playing. Keep the upload line (upload price never refunded) and the restart line.
4. Do not include `managerGrantCap`, `managerMonthlyBudget` or `adminGrantCap`, and do not type the builder input so it could accept them. Use a `Pick<...>` of the public keys. Keep the pinned-key test literal (criterion 3).
5. The off gate renders the h1 plus an "off" Card, copied from `RankingView`. A new `rules` copy block mirrors `rankingCopy.off` (criterion 4). While `gate === "unknown"` show a skeleton.
6. Fair play section: PTS-10 line, "cannot be bought, sold or given away", and the OQ-188 browser-cookie note. Reuse existing strings in `pointsCopy`.
7. One h1 plus one h2 per section and landmark-labelled lists (e.g. `aria-labelledby`). Links are plain `<Link>`s: `/missions` and the character picker at `portalTabHref("/portal", "profile")` (see `AppShellView.tsx:205`) (criterion 5).
8. Files: `src/app/(app)/missions/rules/page.tsx`, `src/ui/points/CookieRulesPage.tsx`, `CookieRulesView.tsx`, `cookie-rules-rows.ts` (+ tests), `src/ui/copy/cookie-rules.ts` (+ test), `src/ui/index.ts` export, the `points-member-api.ts` addition (+ test), and the key pin in `src/lib/points/history.test.ts`.

## Risks
- **Wording drift:** the PTS-13 wardrobe/refund text in the spec is slightly inconsistent with the code (the "removed before it plays" line above). Follow the code and flag the difference in the PR. The spec wins on disagreement, so state it as a spec clarification (the ticket also says "must match").
- **Mission count:** with page-1 only, the count can be wrong. The default above avoids a false exact number.
- **Gate `unknown` flicker** and a second settings call per open: both accepted by the ticket.
- **Prices change after queueing:** the page shows today's prices, but refunds use what the member paid. The wording "what you paid" covers it.
- **Strict reader vs. rolling deploys:** a stricter reader may reject if the server image is older than the client (e.g. missing `checkinOn`). It falls back to an error state. Use the same retry Card as the ranking page rather than showing "off".
- **R7/R6:** the page makes no writes and uses no new endpoints, so nothing there changes.

## Open questions
- Missions count: show "N+" or leave the number out? (Default: number only when it is not truncated, otherwise no count.)
- A1 and A2 from SIM-196.1 (does the uploader's own removed item refund?). The page does not need to mention it.
- Should the page list a priced wardrobe item that is hidden but owned by the viewer? Default no (hidden items are filtered per the ticket).

Files read: `/home/user/simap/work/tickets/SIM-199/ticket.md`, `/home/user/simap/work/tickets/SIM-196.1/ticket.md`, `/home/user/simap/docs/spec-v1.md` (PTS-13 section), `/home/user/simap/src/server/points/auto.ts`, `/home/user/simap/src/server/presence/presence.ts`, `/home/user/simap/src/lib/points/auto.ts`, `/home/user/simap/src/lib/points/settings.ts`, `/home/user/simap/src/lib/points/history.ts`, `/home/user/simap/src/lib/points/history.test.ts`, `/home/user/simap/src/lib/music/lounge.ts`, `/home/user/simap/src/server/music/lounge.ts`, `/home/user/simap/src/ui/points/points-member-api.ts`, `/home/user/simap/src/ui/points/RankingPage.tsx`, `/home/user/simap/src/ui/points/RankingView.tsx`, `/home/user/simap/src/ui/points/points-gate.tsx`, `/home/user/simap/src/ui/points/points-state.ts`, `/home/user/simap/src/ui/points/celebration-lines.ts`, `/home/user/simap/src/ui/copy/cookies.ts`, `/home/user/simap/src/ui/copy/ranking.ts`, `/home/user/simap/src/ui/copy/cookie-copy.test.ts`, `/home/user/simap/src/ui/missions/missions-api.ts`, `/home/user/simap/src/ui/characters/wardrobe-api.ts`, `/home/user/simap/src/lib/wardrobe/types.ts`.
