## Findings

Sources read: SIM-199 ticket, spec PTS-13 (lines 2492-2554), PTS-11, PTS-12, OQ-205 to OQ-211, D183, D185, and the code named below.

**Reuse**
- `src/ui/points/RankingPage.tsx` is the container pattern: `useApiFetch`, `createPointsMemberApi`, `usePointsGate`, `useLoaded`. If the settings call answers `points_off`, it calls `gate.markOff`.
- `RankingView.tsx` is the view pattern:
  - Root `div.page-content flex flex-col gap-4`.
  - `h1 text-display`, then a `Card p-4` per section with an `h2 text-subtitle`.
  - Rows are `<ol>` or `<ul>` with `flex min-w-0 items-center gap-3`.
  - The label is `min-w-0 flex-1`, and the amount is `shrink-0 font-mono text-label` with `CookieIcon`.
  - The off state is `rankingCopy.off.*`. Loading is `Card h-48 animate-pulse`, with `aria-busy`. The error state is `role=alert` plus a retry `Button`.
- The route file is `src/app/(app)/missions/rules/page.tsx`, with the same shape as `ranking/page.tsx`. Export the page from `src/ui/index.ts`.
- `src/ui/copy/cookies.ts` has `cookies(n)`, `signedCookies(n)`, `cookieWord` and `cookieNumber`.
- `pointsCopy.tab.notEvaluated` and `pointsCopy.tab.browserNote` already hold the fair-play lines. Reuse them; do not re-type them.

**Settings reader**
- `readSettings` in `points-member-api.ts` checks only `enabled` and the three music prices. The ticket calls for a "stricter browser reader".
- The settings type has these keys:
  - Rule flags and points: `checkinOn`, `checkinPoints`, `checkinEarlyOn`, `checkinEarlyPoints`, `deviceReturnOnTimeOn`, `deviceReturnOnTimePoints`, `profileCompleteOn`, `profileCompletePoints`.
  - `checkinCutoffMinutes`.
  - Kudos: `kudosPoints`, `kudosWeeklyBudget`, `kudosPairLimit`.
  - Music: `musicUploadPrice`, `musicQueuePrice`, `musicSkipPrice`.
- The reader must validate booleans, whole numbers, and a cutoff of 0-1439. Do this in a separate reader so the lounge cost code, which uses `settings()`, is not tightened by accident.

**Pinned key test**
- The existing `history.test.ts` "drops the three cap/budget keys" test derives its expected list from `POINTS_DEFAULTS`. A new settings field would pass it silently.
- SIM-199 needs a hard-coded, sorted literal of the 16 public keys: `enabled`, the 8 auto-rule keys, `checkinCutoffMinutes`, the 3 kudos keys and the 3 music prices.
- It must also assert that none of `managerGrantCap`, `managerMonthlyBudget` or `adminGrantCap` is present.

**Check-in rules**
- `src/server/presence/presence.ts` (lines 226-232 and 323-328) calls `grantAuto` for `checkin` and `checkin_early` separately, with the same `ref` (the work date). Early pays only when `beforeCutoff` is strictly true.
- So the rules are independent. Early pays on its own when `checkinOn` is off. When both are on, a member gets both on one check-in.
- Wording must say "before", not "by". The cutoff is `checkinCutoffMinutes`, in minutes after 00:00 UTC+7. 540 formats as "09:00".

**Refund rules that run (D183, with spec OQ-195 to OQ-200)**
- Item removed before it starts (Admin remove, track hidden or deleted, room disabled or unmarked, day end): full queue-price refund.
- Item cut short while playing: 50% of the queue price paid.
- Item skipped by another member: 50% of the queue price paid, rounded up.
- Member deactivated: no refund.
- Upload price: never refunded.
- Server restart: the pending queue is lost with no refund.
- Day-end refunds are written on the first lounge read or write of the new work date.
- Refunds use what was actually paid, not today's price.

PTS-13 line 2530-2533 omits the "cut short while playing" case and the deactivated case. D183 is the later and more exact source.

## Recommendations

**1. Page structure** (`src/ui/copy/cookie-rules.ts`, a new copy file per D36)

| Part | Copy |
|---|---|
| `h1` | "Cookie rules" |
| Intro `<p class="text-caption">` | "What earns and costs cookies in your organization right now." |
| Points off | Same as `rankingCopy.off`: title "Cookies are turned off", body "Cookie rules are available while cookies are turned on for your organization." Gate states are the same as ranking: `unknown` and loading show the skeleton, `off` shows the card. |

**2. Section 1: `h2` "How to earn cookies"**

Each row has a label, an optional detail line, and an amount on the right. Only rules that are on are listed.
- First check-in:
  - Label: "Your first check-in of the day".
  - Detail: "Once per work day (UTC+7)."
  - Amount: `signedCookies(checkinPoints)`.
- Early check-in:
  - Label: `Your first check-in before ${HH:MM} (UTC+7)`.
  - Detail: "Counts on the honour system." When `checkinOn` is also on, add " On top of the first check-in bonus."
  - Amount: `signedCookies(checkinEarlyPoints)`.
- Device returned:
  - Label: "Your device return is confirmed on time".
  - Detail: "An Admin confirms the return on or before the expiry date. An approved extension counts. Devices with no expiry date do not count."
  - Amount: `signedCookies(deviceReturnOnTimePoints)`.
- Profile:
  - Label: "Complete your profile".
  - Detail: "Change your display name, add a profile photo and save your character. One time only."
  - Amount: `signedCookies(profileCompletePoints)`.
- Send a cookie (listed when `kudosPoints > 0`):
  - Label: "A colleague sends you a cookie".
  - Detail: `${n} per week (Monday to Sunday). The same two people can exchange at most ${m} per month. Sending costs you nothing.`, with `n` from `kudosWeeklyBudget` and `m` from `kudosPairLimit`. Wording of the limits must use `cookieWord` for 1 vs many (for example "1 cookie", "3 cookies").
  - Amount: `signedCookies(kudosPoints)`.
  - If `kudosPoints` is 0, hide the row. This follows OQ-206 (not listed when off). A zero reward is the only "off" signal for kudos. This is an assumption, so flag it to the PM.
- Missions:
  - Label: "Do a mission".
  - Detail: "A Manager approves it. The reward is set per mission."
  - Summary line below the row: "N open missions" (singular: "1 open mission", zero: "No open missions right now"), plus a link "See missions" to `/missions`.
  - No amount on the right. Use an em dash or leave the slot empty, but keep the row structure.
- Grants:
  - Label: "Help from a Manager or Admin".
  - Detail: "A Manager or Admin can give you cookies for help, with a reason."
  - No limits and no amount.

**3. Empty state when no automatic rule is on**
- Condition: all of `checkinOn`, `checkinEarlyOn`, `deviceReturnOnTimeOn` and `profileCompleteOn` are false.
- Show in section 1, as the first item: `<p>` "No automatic rules are on right now." Keep the Send a cookie, missions and grants rows below it, as the spec requires.

**4. Section 2: `h2` "What costs cookies"**

Rows with the price on the right. Price is `cookies(n)` for n > 0 and the word "free" for 0 (no icon on "free").
- "Add a track to the lounge queue": `musicQueuePrice`.
- "Upload an MP3 and queue it": `musicUploadPrice + musicQueuePrice`. Detail: "Upload ${upload} + queue ${queue}". If the sum is 0, show "free".
- "Skip someone else's playing track": `musicSkipPrice`.
- "Skip your own track": always "free".
- Refund lines (a `<ul>` of `text-caption` lines under the music rows; they are hidden when the queue price is 0, since there is nothing to refund):
  - "If your track is skipped, you get back half of what you paid to queue it, rounded up."
  - "If your track is removed before it plays (by an Admin, the track is removed, the room closes or the day ends), you get back the queue price you paid."
  - "If your track is cut short while it plays, you get back half of the queue price, rounded up." (D183; confirm against SIM-196.1 code before copying.)
  - "The upload price is never refunded."
  - "If the server restarts, tracks still waiting in the queue are lost and not refunded." (Reuse the existing `music.ts` line 106.)
- If all three music prices are 0, replace the refund lines with one line: "Music in the lounge is free." Keep the rows, each showing "free".
- Wardrobe shop (one row):
  - Label: "Unlock wardrobe items".
  - Summary: "N priced items, from X to Y". Use "1 priced item, X" for one item, and "from X to X" collapses to a single price when min = max.
  - Detail: "Unlocks are permanent and final."
  - Link "Open the character picker" to My Portal → Profile.
  - Items are those from `GET /api/wardrobe-items` with hidden ones filtered out. Count only items with price > 0.
  - If none is priced: "All wardrobe items are free."

**5. Section 3: `h2` "Fair play"**
- `pointsCopy.tab.notEvaluated` ("Cookies are for fun and are never used to evaluate your work").
- "Cookies cannot be bought, sold or given away from your balance."
- `pointsCopy.tab.browserNote`.
- Render as a `<ul>`.

**6. Wording rules**
- Every amount goes through `cookies`, `signedCookies` and `cookieWord`. No raw "points" in member-facing text and no template that hard-codes "cookies".
- Zero: "free" for prices only. Rewards are never 0 when shown (a rule with 0 points is shown as it is, or hidden; pick one and test it).
- Negative amounts never occur in the page.
- Use `CookieIcon` with `aria-hidden` next to each amount. The icon is never shown alone.
- Tests: singular/plural for 1, 0, 2, and "free" for price 0.

**7. 390 px layout**
- One column, `Card` per section, no `<table>`, no horizontal scroll.
- Row: `flex min-w-0 items-start gap-3`. Left block `min-w-0 flex-1` (label plus wrapping detail). Right amount `shrink-0 whitespace-nowrap text-right font-mono text-label` with `CookieIcon`.
- Longest amount is "+500 cookies" or "1,000 cookies", which fits.
- Links: `min-h-11 inline-flex items-center` (44 px), keyboard focusable, with visible focus styles from the existing UI kit.

**8. Headings and accessibility**
- One `h1`, then `h2` per section, each linked with `aria-labelledby` to its `<ul>` or `<section>`.
- Rows are `<li>`. The amount span gets an `sr-only` prefix where needed, for example "Reward: ".
- Wrap the page in `aria-busy` while loading, `role="alert"` on errors, and a retry button.
- Links have descriptive text and no "click here".

**9. Row builder** (`src/ui/points/cookie-rules-rows.ts`, pure)
- Signature: `buildCookieRules(settings: PointsPublicSettings, openMissions: number, items: {price: number; hidden?: boolean}[])` returning `{ earn: Row[]; earnEmpty: boolean; costs: Row[]; refunds: string[]; shop: ... }`.
- Pure and imports only from `@/lib`. Tests per the ticket's test plan, plus the combination of check-in and early check-in, the cutoff 540 => "09:00" and 0 => "00:00", and 1439 => "23:59".

**10. Data loading**
- Three parallel reads: `settings`, `GET /api/missions`, `GET /api/wardrobe-items`. A missing mission or item read should degrade only its own row (show the row without the number, with the link), not the whole page. Settings failure shows the error card.

## Risks

- **Refund wording drift:** PTS-13 lists fewer refund cases than D183. Wording from the spec alone would understate refunds (partial refund while playing, no refund for deactivation). Confirm the exact behaviour in the SIM-196.1 code under `src/server/points/music-charge.ts` and the lounge queue before the copy is final.
- **Kudos "off" signal:** there is no on/off flag for Send a cookie. Treating `kudosPoints = 0` as off is a guess.
- **Unvalidated cutoff:** a bad `checkinCutoffMinutes` in the response would render a wrong time; the stricter reader must reject out-of-range values.
- **Stale numbers:** the page reads on open only; values the Admin changes later show on the next open (accepted by the spec).
- **Wardrobe API shape:** I did not check how `GET /api/wardrobe-items` marks hidden items. The builder and its reader must confirm that field before filtering.
- **Existing key test is self-referential,** so it will not catch new public fields. Fixing it is part of SIM-199 scope.
- **Layer rule R1:** the page imports only from `@/ui` and `@/lib`, never `@/server`. `check:layers` will catch a slip.

## Open questions

1. Are the refund lines final as listed in Recommendation 4, in particular the "cut short while playing" line? Please confirm against SIM-196.1.
2. Is `kudosPoints = 0` meant to hide the Send a cookie row, or should the row stay and show "+0 cookies"?
3. Should the Missions row show an amount slot at all (an em dash), or no amount?
4. How does `GET /api/wardrobe-items` mark hidden items, and does it need the unlock state to be ignored for the price summary?
5. For the shop summary, does "from X to Y" count the items the member already owns? (The default here is yes: it describes the shop, not the member.)
6. SIM-200 owns the entry links. Should this page also carry a back link to My Portal → Cookies, or is that left to SIM-200 since the header balance now points here and the history would otherwise be one more tap away? (Spec says history stays reachable through My Portal → Cookies; a single text link on the page would help but is not in the ticket scope, so it needs a decision.)
