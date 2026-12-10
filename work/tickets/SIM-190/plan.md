Status: READY

# Plan — SIM-190: Rename Points to Cookies in UI copy and notifications

## Scope summary
Display-only rename. The sources:

- `docs/spec-v1.md` PTS-11 (line 2336):
  > Every member-facing text that names the currency says **cookie** (one) or **cookies** (other counts, including
  > 0 and negatives: "1 cookie", "0 cookies", "−3 cookies"): the My Portal tab **Cookies** (POR-01), the cookie card and
  > history (PTS-05), grant and reversal dialogs (PTS-03), mission rewards (PTS-06), **Send a cookie** with its dialog,
  > entry buttons and the sender's list (PTS-07), the ranking (PTS-08), shop prices, the Unlock action and its
  > refusals (PTS-09), the fairness lines (PTS-10), notification text (NTF-01) and the user messages for API error codes.
  > Admin-facing text (Configurations page, Admin member history) follows OQ-186.

  > Only copy changes: all words live in `src/ui/copy/` … No route, field, error code, URL, table, column, ledger
  > source or audit action is renamed; no migration (R2 not triggered).

  > [The icon] is decorative (empty `alt`, `aria-hidden`) and always sits next to the word or a number plus the word,
  > never alone … The 🍪 emoji is not used in the UI. Placement and size per OQ-189.

  > Browser-cookie confusion is handled per OQ-188 …  Copy tests (Vitest) cover singular and plural for 1, 0, 2 and a negative amount.
- PTS "Display name (D179)" (line 2191): code, API routes and fields, error codes, URLs (`?tab=points`), DB tables
  and columns, ledger sources and audit actions keep the name `points`.
- PTS-05 (line 2260): the cookie card has the line "Cookies are for fun and are never used to evaluate your work" (D179; plus the OQ-188 line).
- SHL-05 (line 1172): the Configurations sub-entry is **Cookies** (URL unchanged).
- NTF-01 (line 1275): "The text says cookies, not points … e.g. "You received 10 cookies." and "Lan sent you a cookie:
  +5 cookies."; the text is rendered from the notification kind and payload, so earlier notifications show the new
  wording with no data change."
- OQ-186 (D181 default): "the same word everywhere a person reads it: Configurations sub-entry and page title
  **Cookies**, page line "Turn cookies on or off and set how many cookies each rule gives", "Grant cookies" and
  "Reverse" in the member page, "Cookie history" in the Admin member view, audit-log labels ("Cookies granted"); audit
  action names and URLs keep `points`."
- OQ-187 (D181 default): "the button and dialog title say **Send a cookie**, the dialog says "Lan gets 5 cookies", the
  budget line says "Sends left this week: 2 of 3" (it counts sends, not cookies), the sender's list is "Cookies you
  sent", the history source label is "Cookie from <name>", the notification says "<name> sent you a cookie: +5 cookies"."
- OQ-188 (D181 default): "one short line on the cookie card, "simap cookies are rewards from your team, not browser
  cookies.", and the cookie icon next to every amount; no other notice."
- OQ-189 (D181 default): "shown at 1× next to amounts in lists and 2× on the cookie card balance and the shop price
  chip; used on member-facing screens (cookie card, history amounts, ranking, mission reward, Send a cookie dialog,
  shop price) and in the My Portal tab label; not in clean-kit Admin tables (D52) or the nav rail."
- `work/decisions.md` D179 and D181 (as quoted above).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | No person-facing "point(s)" for the currency remains in `src/ui/copy/`; tests cover singular/plural including 0 and negative amounts. | `src/ui/copy/copy.test.ts › no person-facing points, thanks or kudos words in copy` (guard over every string and every template output) passes. `src/ui/copy/cookies.test.ts` (1, 0, 2, −1, −3, 1,250 and signed forms) and `src/ui/copy/cookie-copy.test.ts` (templates at 1, 0, 2 and a negative) pass. Manual: `grep -rniE "\bpoints?\b\|thank\|\bkudos\b" src/ui/copy --include='*.ts' --exclude='*.test.ts'` shows only identifiers, keys and parameter names, plus `report.ts` "Thanks — report sent.". |
| 2 | The kudos action reads "Send a cookie", the tab reads "Cookies", and notifications say cookies. | `ThanksButton.test.tsx` ("Send a cookie" text, aria-label "Send a cookie to Lan"), `ThanksDialog.test.tsx` (title, submit, the summary text "Sends left this week: 2 of 3. Lan gets 5 cookies. Resets on Monday (UTC+7)."), `PortalTabs.test.tsx` (">Cookies<"), `notifications-state.test.ts` (granted, reversed (singular "was"), mission approved, "Lan sent you a cookie: +5 cookies."). Manual run in `pnpm dev`: My Portal → Cookies and the Send a cookie dialog. |
| 3 | The cookie card shows the browser-cookie note; the icon sits next to amounts on member screens only. | `PointsTabView.test.tsx › member cookie card shows the browser note and two 2× icons`, `HistoryList.test.tsx › member variant shows a 1× icon per amount; default (Admin) shows none`, `MemberPointsDialog.test.tsx › no cookie icon and no browser note`, `RankingView.test.tsx`, `PixelLookPicker.test.tsx`, `WardrobeUnlockDialog.test.tsx`, `ThanksDialog.test.tsx`, `MissionCard.test.tsx`, `MyClaimsView.test.tsx`, `CrossOrgTotalView.test.tsx` (icon present), `PortalTabs.test.tsx` (cookie img on the Cookies tab, no `star`), `AppShellView.test.tsx`/`ManageView.test.tsx`/`GrantPointsDialog.test.tsx` (no `cookie.png`). |
| 4 | No code identifier, route, error code or DB name changes. | `git diff --name-only origin/main...HEAD` lists only `src/ui/**` and `work/tickets/SIM-190/**` (nothing under `src/app/`, `src/server/`, `src/lib/`, `db/`). The `api.ts` error keys, `pointsCopy`/`kudosCopy`/`rankingCopy.points` names, `sources.*` keys, `?tab=points` and `/configurations/points` are unchanged (diff review). `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm format:check` and `pnpm build` are green. |

## Ming verification after merge
- The look of the cookie sprite beside the amounts at 1× and 2× (D138 review of the art is SIM-189's; this is only placement), and a quick read of the new wording in the Send a cookie dialog and the shop on a real phone at 390 px.

## Files to create / modify
No High path is touched (none of the files match `.claude/loop.config.md` → High paths).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/copy/cookies.ts` (new) | Pure helpers: `cookieNumber(n)` (Intl `en`, true minus U+2212), `cookieWord(n)` (`Math.abs(n) === 1 ? "cookie" : "cookies"`), `cookies(n)`, `signedCookies(n)` (`+5 cookies`, `−3 cookies`). | One plural rule for every template (PTS-11 last bullet). | no |
| `src/ui/copy/points.ts` | Wording per the table in Approach step 2; number-taking signatures for `reverseLabel`, `grant.managerSummary/adminSummary/overCap/overRemaining`, `reverse.confirm`, `refusals.perGrant/monthly`; new keys `tab.browserNote`, `history.cookieFrom`. | PTS-11, OQ-186, OQ-187, OQ-188. | no |
| `src/ui/copy/kudos.ts` | "Send a cookie" wording, sends-based budget lines; `earns` via `cookies(n)`; `sentList.showing` via `cookieWord`. | OQ-187. | no |
| `src/ui/copy/ranking.ts` (lines 9-22) | `points(n)` and `yourRank` via `cookies(n)`; list label, empty and off texts. | PTS-11 ranking. | no |
| `src/ui/copy/missions.ts` (lines 10-13, 36, 110-113, 132-134, 150-151, 164-165) | Cookie wording; `card.reward(n: number)` = `signedCookies(n)`; `decide.budget`, `result.reasons.overBudgetLeft`, `form.capLine`, `form.errors.overCap` take numbers. | PTS-11 mission rewards. | no |
| `src/ui/copy/notifications.ts` (lines 73-80) | Cookie wording with `cookies(p.amount)` and verb agreement. | NTF-01. | no |
| `src/ui/copy/portal.ts` (lines 12, 199, 204-227) | Tab label "Cookies"; shop templates take `n: number`. | POR-01, PTS-09. | no |
| `src/ui/copy/characters.ts` (lines 52, 166-168, 211) | Admin price wording; `priceTag(n: number)`, `priced(name, n: number)`. | OQ-186. | no |
| `src/ui/copy/api.ts` (lines 142-150) | Messages only; keys unchanged. | PTS-11 "user messages for API error codes". | no |
| `src/ui/copy/configurations.ts` (line 12) | "Turn cookies on or off and set how many cookies each rule gives." | OQ-186. | no |
| `src/ui/copy/shell.ts` (line 73) | `points: "Cookies"`. | SHL-05. | no |
| `src/ui/points/history-format.ts` | `formatPoints` delegates to `cookieNumber`; new `entryLabel(item)` ("Cookie from Lan" for kudos with a name, else `sourceLabel`); drop `"kudos"` from `GRANTER_SOURCES`. | OQ-187 source label without a repeated "From Lan". | no |
| `src/ui/points/HistoryList.tsx` (lines 85-121) | Optional `variant?: "member" \| "admin"` (default `"admin"`); visible amount `signedCookies`; 1× icon when `member`; label via `entryLabel`; `reverseLabel(item.amount, …)`. | OQ-189, OQ-187. | no |
| `src/ui/points/PointsCard.tsx` | Optional `variant` (default `"admin"`); `member` adds 2× icons beside both numbers and the `browserNote` line. | OQ-188, OQ-189. | no |
| `src/ui/points/PointsTabView.tsx` (lines 43, 51) | Pass `variant="member"` to `PointsCard` and `HistoryList`. | Member screen only. | no |
| `src/ui/points/RankingView.tsx` (lines 106-117) | 1× icon before the row amount and in the `yourRank` line. | OQ-189 ranking. | no |
| `src/ui/points/CrossOrgTotalView.tsx` (line 35-37) | 1× icon before the total text. | Member amount. | no |
| `src/ui/points/ReverseRowPanel.tsx` (lines 24, 27) | `signedCookies(item.amount)`, `reverse.confirm(name, item.amount)`; no icon. | New number-taking signature; Admin wording. | no |
| `src/ui/points/grant-form.ts` (lines 36, 43, 77-85), `src/ui/points/points-errors.ts` (lines 30-38) | Pass numbers, not `formatPoints` strings. | New signatures. | no |
| `src/ui/kudos/ThanksDialog.tsx` (lines 40-80) | Render the summary `<p>` as text spans with the 1× icon before the `earns` span; keep it the `aria-describedby` target. | OQ-189 dialog. | no |
| `src/ui/missions/missions-state.ts` (lines 99, 164), `mission-form.ts` (92), `missions-errors.ts` (92), `MissionClaimsPanel.tsx` (260), `MissionFormDialog.tsx` (162) | Pass numbers to the new signatures. `rewardText(points) = missionsCopy.card.reward(points)`. | New signatures. | no |
| `src/ui/missions/MissionCard.tsx` (line 60), `src/ui/missions/MyClaimsView.tsx` (line 86) | Replace the filled `star` with `CookieIcon` (1×) in `MissionCard`; add the 1× icon in `MyClaimsView`. `ManageView` keeps its star. | OQ-189 mission reward on member screens. | no |
| `src/ui/portal/PixelLookPicker.tsx` (lines 135, 159-169, 280-284) | Pass numbers; price line: lock icon + 2× cookie icon + `priceTag`, with `flex-wrap`; 1× icon on the balance line. | OQ-189 shop price chip. | no |
| `src/ui/portal/WardrobeUnlockDialog.tsx` (lines 30, 44-48) | Pass numbers; 1× icon on the price and balance-after lines (not in the button label). | Member amounts. | no |
| `src/ui/portal/wardrobe-shop-state.ts` (line 57) | `needMore(check.need)`. | New signature. | no |
| `src/ui/characters/characters-state.ts` (line 324), `src/ui/characters/CharactersPage.tsx` (line 333) | Pass numbers; no icon (Admin). | New signature. | no |
| `src/ui/TabBar.tsx` | Optional `iconNode?: ReactNode` on `TabBarItem`, rendered instead of `icon` when set. | The cookie sprite is not a Material `IconName`. | no |
| `src/ui/portal/portal-state.ts` (lines 49-54), `src/ui/portal/PortalTabs.tsx` | `PORTAL_TAB_ICONS` becomes `Record<Exclude<PortalTab, "points">, IconName>`; `PortalTabs` passes `iconNode: <CookieIcon />` for `points`. | OQ-189 "in the My Portal tab label". | no |
| Tests: `src/ui/copy/cookies.test.ts` (new), `src/ui/copy/cookie-copy.test.ts` (new), `src/ui/copy/copy.test.ts` | New plural and guard tests. | AC 1. | no |
| Tests to update (literal strings only; listed in Tests to write) | Old words → new words; new signatures. | R5. | no |

## Data model / migration
None. No schema change (D179).

## API contract
None. No endpoint, field or error code changes.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/copy/cookies.test.ts` › cookies(n) table | `1 cookie`, `0 cookies`, `2 cookies`, `−1 cookie`, `−3 cookies`, `1,250 cookies`, `−1,250 cookies`; `cookieWord`; `signedCookies(1)` = `+1 cookie`, `(0)` = `+0 cookies`, `(5)` = `+5 cookies`, `(−3)` = `−3 cookies` (U+2212). |
| `src/ui/copy/cookie-copy.test.ts` › templates agree in number | At 1, 0, 2 and a negative where applicable: `notifications` `points_granted`, `points_reversed` ("1 cookie was taken back." / "10 cookies were taken back."), `mission_claim_approved`, `kudos_received` ("Lan sent you a cookie: +5 cookies.", "+1 cookie", fallback "Someone"); `portal…shop.needMore(1)` = "You need 1 more cookie"; `priceTag(1)`, `priceTag(10000)` = "10,000 cookies"; `kudosCopy.earns("Lan", 1)`, `refusals.pair("Lan", 1)` = "…limit of 1 send."; `rankingCopy.points(0)`; `pointsCopy.history.minus(1)` = "minus 1 cookie"; `pointsCopy.grant.notice(1, "Lan")`; `pointsCopy.refusals.monthly(1)`; `missionsCopy.card.reward(1)` = "+1 cookie"; `pointsCopy.crossOrg.total(1250)` = "All my orgs: 1,250 cookies earned". |
| `src/ui/copy/copy.test.ts` › no person-facing points, thanks or kudos words in copy | Collect every string, plus the output of every function called with sample args (all `1`; all `"Lan"`; all `{ amount: 5, sender: "Lan", mission: "Survey" }`; skip calls that throw). None match `/\bpoints?\b/i`, `/\bthank(s\|ed)?\b/i` or `/\bkudos\b/i`, except the allowlisted `reportCopy` string "Thanks — report sent.". |
| `src/ui/points/history-format.test.ts` › updated | `amountSpoken(20)` = "plus 20 cookies", `amountSpoken(-1)` = "minus 1 cookie"; `granterText` for kudos is now null; `entryLabel` kudos with "Lan" = "Cookie from Lan", with a null name = "Cookie from a colleague", other sources = `sourceLabel`; `sources.checkin` and `history.otherSource` still resolve. |
| `src/ui/points/HistoryList.test.tsx` › member variant icons; reverse label | `variant="member"`: one `/sprites/cookie.png` of width 16 per row, inside the `aria-hidden` amount span; default: none; visible "+20 cookies"; sr-only "plus 20 cookies"; aria-label "Reverse 20 cookies, Grant, 9 Dec 2026"; kudos row label "Cookie from Lan" and no "From Lan" line. |
| `src/ui/points/PointsTabView.test.tsx` › member cookie card | Title "Cookies", labels "Cookies to spend" and "Cookies earned this month", two cookie images of width 32, the `browserNote` line and the `notEvaluated` line. |
| `src/ui/points/MemberPointsDialog.test.tsx` › Admin view has no icon | No `cookie.png` and no `browserNote`; title "Cookies for Lan"; "Cookie history" heading. |
| `src/ui/points/RankingView.test.tsx` › updated | Row text "10 cookies", "1 cookie", "0 cookies"; one 16 px cookie image per row; `yourRank` line has the icon; `notEvaluated` line has no browser note. |
| `src/ui/points/CrossOrgTotalView.test.tsx` › updated | "All my orgs: 1,250 cookies earned" with one cookie image; "(cookies off)". |
| `src/ui/kudos/ThanksDialog.test.tsx` › updated | Title and submit "Send a cookie"; the `summaryId` paragraph's text is "Sends left this week: 2 of 3. Lan gets 5 cookies. Resets on Monday (UTC+7)." and holds one 16 px cookie image with `alt=""`; "Cookie sent to Lan.". |
| `src/ui/kudos/ThanksButton.test.tsx`, `SentKudosList.test.tsx`, `thanks-form.test.ts`, `kudos-errors.test.ts`, `kudos-api.test.ts` | New words ("Send a cookie to Lan", "Cookies you sent", "Sends left this week", refusals). `SentKudosList` has no icon. |
| `src/ui/portal/PortalTabs.test.tsx` › updated | ">Cookies<"; the Cookies tab holds a `cookie.png` image and no `star` text; the other tabs keep their `PORTAL_TAB_ICONS` glyphs. |
| `src/ui/portal/PixelLookPicker.test.tsx` › price chip | Price line has the `lock` glyph and one 32 px cookie image next to "250 cookies"; aria-labels "Hat, locked, 250 cookies" and "Unlock Hat for 250 cookies" contain no image; the balance line "You have 1 cookie" has a 16 px image. |
| `src/ui/portal/WardrobeUnlockDialog.test.tsx`, `wardrobe-shop-state.test.ts`, `portal-state.test.ts` | New wording and number signatures; icon on the price and balance-after lines only. |
| `src/ui/missions/MissionCard.test.tsx` › reward icon | Cookie image instead of `star`; "+50 cookies". `MyClaimsView.test.tsx`: icon beside the reward. `ManageView.test.tsx`: still `star`, no `cookie.png`. |
| `src/ui/missions/missions-state.test.ts`, `missions-errors.test.ts`, `mission-form.test.ts`, `MissionClaimsPanel.test.tsx`, `DecideResult.test.tsx`, `MissionFormDialog.test.tsx`, `MissionsView.test.tsx` | Literal strings and number signatures. |
| `src/ui/notifications/notifications-state.test.ts` | New notification texts. |
| `src/ui/points/GrantPointsDialog.test.tsx`, `PointsSettingsView.test.tsx`, `PointsSettingsPage.test.tsx`, `grant-form.test.ts`, `points-errors.test.ts`, `points-state.test.ts`, `useCrossOrgTotal.test.ts` | Admin wording (">Cookies<", "Grant cookies", "Cookies per send"); no `cookie.png` in the Admin dialogs and settings. |
| `src/ui/members/MembersView.test.tsx`, `src/ui/checkin/RoomChat.test.tsx`, `src/ui/checkin/WhosHere.test.tsx`, `src/ui/seats/SeatDetailPanel.test.tsx` | "Send a cookie to X", "Grant cookies to X", "View cookies for X", "Granted 20 cookies to Lan.". |
| `src/ui/characters/CharactersView.test.tsx`, `characters-state.test.ts` | ">250 cookies<", number signatures, no icon. |
| `src/ui/configurations/ConfigurationsView.test.tsx`, `src/ui/AppShellView.test.tsx`, `src/ui/NavGroup.test.tsx` | "Cookies" label; the route stays `/configurations/points`; the nav keeps `star` and has no `cookie.png`. |

Only literal-string assertions need edits; tests that read the copy objects follow automatically. Tests under `src/lib/**` and `src/server/**` are not touched.

## Approach
1. **Helper.** Create `src/ui/copy/cookies.ts` with `cookieNumber`, `cookieWord`, `cookies` and `signedCookies` (no imports). In `src/ui/points/history-format.ts`, make `formatPoints` return `cookieNumber(n)` and keep `amountText` as it is, so there is one number format. The `copy.test.ts` glob picks up the new module; it only exports functions, so the string check is unaffected.
2. **Copy** (keys unchanged except the two new ones; every currency template takes `number` so `tsc` finds each call site):
   - `points.ts`:
     - `title`, `sections.master`, `rules.pointsLabel`, `grant.pointsLabel`, `memberView.button` and `tab.title`: "Cookies".
     - `lead`: "Turn cookies on or off and set how many cookies each rule gives."
     - `noAccess`, `loading` and `saved` say "Cookies settings".
     - `sections.rules`: "Automatic cookies". `sections.kudos`: "Send a cookie".
     - `master.label`: "Turn cookies on for this organization". The hint says "every cookie control".
     - `cutoff.hint`: "…earn the early check-in cookies…". Keep `rules.checkinEarly.*` text as it is; SIM-192 relabels it.
     - `kudosNote`: "Members send a cookie from the Members page, the Online list, seat details and room chat."
     - The kudos settings group:
       - `kudos.points`: "Cookies per send" / "Cookies a member receives each time someone sends them a cookie."
       - `weeklyBudget`: "Sends per member per week" / "How many times a member can send a cookie each week. 0 to 50."
       - `pairLimit`: "Send limit per pair" / "Most sends two members can exchange per calendar month (UTC+7), both directions together. 1 to 10."
     - `limits.*.hint`: "points" becomes "cookies".
     - `tab.spendLabel`: "Cookies to spend". `tab.earnedMonthLabel`: "Cookies earned this month". These put the word next to the bare numbers the icon sits beside.
     - `tab.notEvaluated`: "Cookies are for fun and are never used to evaluate your work".
     - New `tab.browserNote`: "simap cookies are rewards from your team, not browser cookies."
     - `tab.loading`: "Loading your cookies…".
     - `crossOrg`:
       - `region`: "Cookies across all my organizations"
       - `total(n)`: `All my orgs: ${cookies(n)} earned`
       - `loading`: "Adding up your cookies in each organization…"
       - `pointsOff`: "cookies off"
       - `error`: "Could not add up your cookies across organizations."
     - `history`:
       - `empty`: "No cookies yet. Cookies you earn or receive will show up here."
       - `reverseLabel(amount: number, source, date)`: `Reverse ${cookies(amount)}, ${source}, ${date}`
       - `plus` / `minus`: use `cookies(n)`
       - New `cookieFrom(name)`: `Cookie from ${name}`
     - `sources.kudos`: "Cookie from a colleague". Keep `sources.checkin`, `sources.checkin_early` and `history.otherSource` as they are.
     - `grant`:
       - `buttonLabel`: "Grant cookies to X". `title`: "Grant cookies".
       - `managerSummary(remaining, budget, cap)`: `Remaining this month: ${cookieNumber(remaining)} of ${cookies(budget)}. Up to ${cookies(cap)} per grant.`
       - `adminSummary(cap)`: `Up to ${cookies(cap)} per grant. No monthly limit.`
       - `notice(amount, name)`: `Granted ${cookies(amount)} to ${name}.`
       - `amountInvalid`: "Enter a whole number of cookies, 1 or more."
       - `overCap(cap)`: `A single grant can be at most ${cookies(cap)}.`
       - `overRemaining(remaining)`: `You have ${cookies(remaining)} left this month.`
     - `memberView`:
       - `buttonLabel`: "View cookies for X"
       - `adminTitle`: "Cookies for X". `managerTitle`: "Cookies you gave X".
       - `managerLead`: "Only the cookies you granted to this member are shown."
       - `managerEmpty`: "You have not granted this member any cookies."
       - `historyHeading`: "Cookie history" (OQ-186)
       - `loading`: "Loading cookies…"
     - `reverse.confirm(name, amount: number)`: `…${name} will lose ${cookies(amount)} (the whole entry)…`
     - `refusals.perGrant(cap: number)`. `refusals.monthly(remaining: number | null)`: `Over your monthly budget. ${cookies(remaining)} left this month.`
   - `kudos.ts`:
     - Doc comment: "Send a cookie (code name kudos) copy…".
     - `button`: "Send a cookie". `buttonLabel`: `Send a cookie to ${name}`. `title` and `submit`: "Send a cookie".
     - Budget lines:
       - `budgetLoading`: "Loading your sends left…"
       - `budget`: `Sends left this week: ${left} of ${of}.`
       - `noBudget` and `refusals.budget`: "You have no sends left this week."
     - `earns(name, n)`: `${name} gets ${cookies(n)}.`
     - `sent`: `Cookie sent to ${name}.`
     - Refusals:
       - `self`: "You cannot send a cookie to yourself."
       - `pair`: `…reached this month's send limit.` when there is no cap, and `…reached this month's limit of ${cap} ${cap === 1 ? "send" : "sends"}.` with one.
       - `gone`: `${name} cannot receive cookies right now.`
     - `sentList`:
       - `title`: "Cookies you sent"
       - `empty`: "You have not sent any cookies yet."
       - `showing(n)`: `Showing ${n} ${cookieWord(n)} you sent.`
   - `ranking.ts`:
     - `listLabel`: "Top members by cookies earned"
     - `yourRank`: `Your rank: ${rank} · ${cookies(n)}`
     - `points(n)`: `cookies(n)`
     - `empty`: "No one has earned cookies this month yet." `emptyPrevious`: "No one earned cookies last month."
     - `off.title`: "Cookies are turned off". The body says "while cookies are turned on".
   - `missions.ts`:
     - `off`: same wording as `ranking.ts`.
     - `card.reward(n: number)`: `signedCookies(n)`
     - `decide.rejectSummary`: "…No cookies are given."
     - `decide.budget(remaining: number, budget: number)`: `You have ${cookieNumber(remaining)} of ${cookies(budget)} left this month.`
     - `budgetShort`: "…more than your cookies left…"
     - `member_not_assignable`: "…cannot receive cookies right now."
     - `overBudgetLeft(left: number)`: `Over your monthly budget (${cookies(left)} left).`
     - `form.rewardLabel`: "Reward (cookies)"
     - `capLine(cap: number)` and `errors.overCap(cap: number)`: `Up to ${cookies(cap)} per mission`
     - `errors.reward`: "Enter a whole number of cookies, 1 or more."
   - `notifications.ts`:
     - `points_granted`: `You received ${cookies(a)}.`, fallback "You received cookies."
     - `points_reversed`: `${cookies(a)} ${Math.abs(a) === 1 ? "was" : "were"} taken back.`, fallback "Some of your cookies were taken back."
     - `mission_claim_approved`: `…: you received ${cookies(a)}`
     - `kudos_received`: `${sender || "Someone"} sent you a cookie${a ? `: +${cookies(a)}` : ""}.`
   - `portal.ts`:
     - `tabs.points`: "Cookies"
     - `errors.notEnoughPoints`: "You do not have enough cookies to unlock this item."
     - Shop templates, all taking `n: number`:
       - `balance`: `You have ${cookies(n)}`
       - `priceTag`: `cookies(n)`
       - `lockedName`: `${name}, locked, ${cookies(n)}`
       - `unlockLabel`: `Unlock ${name} for ${cookies(n)}`
       - `needMore`: `You need ${cookieNumber(n)} more ${cookieWord(n)}`
       - `confirmPrice`: `Price: ${cookies(n)}`
       - `confirmAfter`: `Balance after: ${cookies(n)}`
       - `confirmSubmit`: `Unlock for ${cookies(n)}`
     - Other shop text:
       - `balanceLoading` and `reasonLoading`: "Loading your cookies…"
       - `balanceFailed` and `reasonUnavailable`: "Your cookies could not be loaded."
       - `final`: "…get the cookies back."
       - `pointsOff`: "Cookies are switched off, so items are free to wear."
   - `characters.ts`:
     - `items.priceTag(n: number)`: `cookies(n)`
     - `priceField`: "Price (cookies)"
     - `priceHint`: "Whole cookies, 1 to 10,000. Leave empty to make it free."
     - `priceError`: "Enter whole cookies from 1 to 10,000, or leave it empty for free."
     - `priced(name, n: number)`: `${name} now costs ${cookies(n)}.`
   - `api.ts` (messages only; keys unchanged):
     - `points_off`: "Cookies are not turned on for this organization."
     - `invalid_points`: "Enter a whole number of cookies inside the allowed range."
     - `self_grant`: "You cannot grant cookies to yourself."
     - `self_kudos`: "You cannot send a cookie to yourself."
     - `kudos_budget`: "You have no sends left this week."
     - `kudos_pair_limit`: "You two have reached this month's send limit."
     - `not_enough_points`: "You do not have enough cookies for this item."
   - `configurations.ts:12`: the OQ-186 page line. `shell.ts:73`: "Cookies".
3. **Call sites.** Run `pnpm typecheck` and fix every call site that still passes a `formatPoints(...)` string: pass the raw number instead. The sites are listed in Files.
4. **History label.** Add `entryLabel(item)` to `history-format.ts`. Remove `"kudos"` from `GRANTER_SOURCES` so the name is not repeated. Use `entryLabel` in `HistoryList` (the visible label and the reverse aria-label) and in `ReverseRowPanel`.
5. **Icons** (`CookieIcon` from `src/ui/CookieIcon.tsx`, always with `className="shrink-0"`, never inside an `aria-label` or `sr-only` text):
   - **2×**:
     - `PointsCard` `member`: both `<dd>` become `inline-flex items-center gap-2 whitespace-nowrap`, with the icon before the number.
     - The `PixelLookPicker` price line: `flex flex-wrap items-center gap-1`, lock + cookie + text.
   - **1×**:
     - `HistoryList` `member`: inside the `aria-hidden` visible span, as `inline-flex items-center gap-1`.
     - `RankingView`: the row amount and the `yourRank` line.
     - `CrossOrgTotalView`.
     - `ThanksDialog`: before the `earns` span. The `<p id=summaryId>` keeps the same text content, joined by spaces in separate `<span>`s.
     - `MissionCard`: replaces the star. `MyClaimsView`.
     - `PixelLookPicker`: the balance line.
     - `WardrobeUnlockDialog`: the price and balance-after lines.
     - The Cookies tab, via the `TabBar` `iconNode`.
   - **No icon**: the nav rail, Configurations, `PointsSettingsView`, `GrantPointsDialog`, `MemberPointsDialog` (it uses the default `admin` variant of `PointsCard`/`HistoryList`), `ReverseRowPanel`, `ManageView`, `MissionClaimsPanel`, `CharactersPage`, notifications, toasts and `SentKudosList` (it shows no amount).
6. **Browser note.** In `PointsCard`, when `variant === "member"`, render `<p className="text-label text-text-secondary">{pointsCopy.tab.browserNote}</p>` after the `notEvaluated` line. It does not go in `RankingView`. The auth and privacy copy has no browser-storage "cookie" text today (checked: only code comments in `src/ui/auth/identityClient.ts` and `src/ui/report/reportClient.ts`), so nothing there changes.
7. **Tests**, then the four Checks. Do the manual walk in `pnpm dev` at 390 px: My Portal → Cookies, the Send a cookie dialog, the ranking, the shop (a 10,000 price), Configurations → Cookies, and the Admin member view.

Rules:
- **R1**: all changed code is ui or pages. `cookies.ts` imports nothing. `history-format.ts` imports from `../copy/cookies`, which is ui to ui.
- **R4**: the ticket's out-of-scope list holds. No identifiers, routes, error codes, sources or files under `src/lib`/`src/server` change.
- **R5**: new logic has tests (see above).
- **D36**: every word stays in `src/ui/copy/`. The icon is a React node in the component, and the text stays in copy.
- **R2, R3, R6, R7**: not touched.

## Specialist input used
- frontend-developer §1-2 (file:line inventory, string-taking call sites): adopted as the Files list.
- frontend-developer §3 and ux-architect "Icon placement" (2× card and shop chip, 1× elsewhere, no Admin/nav): adopted. The frontend consult's 1× icon on `SentKudosList` is rejected, because that list shows no amount and the icon must not stand alone. The ux idea of a `<Cookies n />` wrapper component is not adopted: the icon sits in different spans per view, and a plain `CookieIcon` plus `cookies(n)` text is simpler to test.
- frontend-developer §4 and ux "Pluralisation" (one number-taking helper, true minus, Intl `en`): adopted as `src/ui/copy/cookies.ts`. Signatures change to numbers so TypeScript finds every site.
- ux "Budget line" (sends, never "cookies left"): adopted (OQ-187 text). The ux idea "Showing N sends" for the sender list is rejected: the list title is "Cookies you sent" (OQ-187), so "Showing N cookies you sent" stays consistent with it.
- ux "Screen reader" (spoken amounts via the helper, icon out of aria text, reverse aria-label in words): adopted. It reads "Reverse 20 cookies, …", because reversible rows are always positive.
- ux "Layout at 390 px" (`whitespace-nowrap` icon+number, `flex-wrap` price line in the `w-32` card, `shrink-0` icon): adopted.
- frontend-developer §6 (SIM-191 keys `sources.checkin`, `checkin_early`, `history.otherSource`, `rules.checkinEarly`, `rules.pointsLabel`): adopted. The keys are kept for SIM-192.
- ux "Risks" (vacuous negative greps): the new guard test asserts over all strings, not a single non-match.

## Assumptions
Defaults for the open consult questions. None needs Ming.

1. **−1 is singular**: "−1 cookie", spoken "minus 1 cookie". The rule is `Math.abs(n) === 1`. PTS-11 lists only "−3 cookies". This keeps the visible and spoken forms consistent, and both consults recommend it.
2. **Tab icon: replace the star with the cookie sprite.** OQ-189 (D181) names "the My Portal tab label" as a placement, and the tab has one icon slot. The nav rail keeps `star` (OQ-189: "not … the nav rail"). The sprite is `aria-hidden`, so the tab reads "Cookies".
3. **Shop lock icon: kept.** OQ-189 adds the cookie at 2× on the price chip and says nothing about removing the lock. The lock is the visible "not owned yet" cue. The line wraps (`flex-wrap`) in the 128 px card.
4. **Kudos source label: "Cookie from <name>" as the row label, with no separate "From <name>" line for kudos rows.** OQ-187 decides the label. Dropping `kudos` from `GRANTER_SOURCES` avoids the repeat. A kudos row with no sender name reads "Cookie from a colleague" (`sources.kudos`, also used where only the source is known).
5. **Budget wording counts sends.** This is decided by OQ-187: "Sends left this week: 2 of 3". The loading, empty and refusal lines and the `api.ts` `kudos_budget` and `kudos_pair_limit` messages also say "sends". The pair cap is "limit of N send(s)".
6. **Admin settings wording**: OQ-186 says "the same word everywhere", and the person-facing action is "Send a cookie", so the Admin terms are:
   - The section is "Send a cookie".
   - "Cookies per send" / "Sends per member per week" / "Send limit per pair".
   - The note reads "Members send a cookie from …".

   "Kudos" is no longer shown to people. It remains the code name.
7. The cookie card labels become "Cookies to spend" and "Cookies earned this month". This keeps the 2× icon next to the word (PTS-11: never alone) without adding the word after each big number. The same `PointsCard` in the Admin member dialog shows these labels without icons.
8. History amounts now show the word ("+20 cookies") in both variants, so the 1× icon in the member view sits next to a number plus the word. The `sr-only` spoken form is unchanged in shape.
9. OQ-186 mentions audit-log labels ("Cookies granted"). No audit-log UI copy for points exists in `src/ui/copy/` today (checked), so nothing changes there. Audit action names stay `points.*`.
10. `missionsCopy.decide.approveSummary(n, total: string)` keeps its string `total`. It receives `rewardText(...)`, which now already reads "+50 cookies".
11. **Hotspot**: SIM-192 (PLANNING, same batch, runs after this) edits `src/ui/copy/points.ts`, `src/ui/points/history-format.ts` and the Points settings view. This plan keeps every existing key, including:
    - `rules.pointsLabel`
    - `rules.checkinEarly.label/hint` (the text is unchanged too)
    - `sources.checkin` and `sources.checkin_early`
    - `history.otherSource`
    - `sourceLabel`'s signature

    SIM-192 should rebase on this ticket and write its new strings as cookies. SIM-177 and SIM-189 are merged, so there is no shop or picker conflict.
12. The "Send a cookie" text button is wider than "Thank". The `text` variant of `ThanksButton` keeps its `volunteer_activism` icon. The implementer checks the 390 px rows in `pnpm dev` and records the result in impl-log.

## Blocking questions
None.

## Split proposal
None. About 11 copy files, about 25 small component edits and about 35 test files with mostly literal-string swaps. Signature changes are caught by `tsc`, so review stays mechanical. If the orchestrator needs a smaller diff, the clean cut is:
- (a) the helper, the copy and the call sites with their tests (AC 1, 2, 4);
- (b) the icon placement, the `TabBar` `iconNode` and the browser note (AC 3) as SIM-190.1.
