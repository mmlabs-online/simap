# Consult — ux-architect — SIM-190

## Findings

**Pluralisation is the main design problem.** Most copy builds "N points" from strings that were already formatted, so singular/plural cannot be decided in the copy.
- `src/ui/copy/portal.ts:204-222` takes `points: string`. It is fed `formatPoints(n)` at `src/ui/portal/PixelLookPicker.tsx:135,159,283` and `src/ui/portal/WardrobeUnlockDialog.tsx:30,44,47`. A price of 1 would read "1 points".
- `src/ui/copy/points.ts:131-138,158,171` has the same problem (`remaining`, `cap`, `amount` strings). `PointsCard.tsx:15,21` shows bare numbers.
- Notifications: `src/ui/copy/notifications.ts:73-80` use `${p.amount} points` with no plural logic. `p.amount` is an optional number.
- Existing plural helpers that only handle 1 vs other: `src/ui/copy/kudos.ts:14`, `src/ui/copy/ranking.ts:12,14`, `src/ui/copy/points.ts:105-106,135`.
- Spoken amounts: `amountSpoken` (`src/ui/points/history-format.ts:30-31`) uses `history.plus/minus`. These are already correct for screen readers, with `aria-hidden` visual text and `sr-only` spoken text (`HistoryList.tsx:94-97`).
- Missions: `rewardText` (`src/ui/missions/missions-state.ts:99,144`) wraps `amountText` (a "+5" string) into `missionsCopy.card.reward`.

**Wording the code already has, where I would change it:**
- Kudos button: `kudos.ts:3-4` ("Thank", "Thank ${name}"), title and submit "Send thanks" (`:5,:9`).
- Dialog text: `kudos.ts:12` budget "Thanks left this week: L of N." and `:13-14` earns "<Name> gets N points." Both are assembled in `src/ui/kudos/ThanksDialog.tsx:41-50` into one `<p id=summaryId>` that is the submit button's `aria-describedby`.
- Sender list: `kudos.ts:32,36,40`.
- The kudos setting label and hint are in `points.ts:40-50`, and the "Thanks" mention in `kudosNote` is at `:40-41`.
- Ranking: `ranking.ts:9,11,14,16,17,21-22`. The row amount is rendered at `src/ui/points/RankingView.tsx:106-108`, in a `shrink-0 font-mono` span next to a `truncate` name.
- Portal tab label: `portal.ts:12` ("Points") and `shell.ts:73`. `PortalTabs.test.tsx:33` asserts `"Points"`, so it must change. The tab icon is a Material "star" (`portal-state.ts:53`) rendered by `PortalTabs.tsx:19-20`.
- Cookie card: `src/ui/points/PointsCard.tsx:12-29`. The existing line at `:28` is `pointsCopy.tab.notEvaluated`, which is also reused at `RankingView.tsx:50`. No separate browser-cookie note exists yet.
- History source labels are in `points.ts:108-118`. "Kudos" is the label (`:114`). OQ-187 wants "Cookie from <name>". Note that `granterText` (`history-format.ts:38-46`) already appends "From <name>" for kudos, so the source label and the granter line would repeat.
- Other member-facing places: the shop price tag with a lock icon (`PixelLookPicker.tsx:164-170`), `CrossOrgTotalView`, the mission cards (`MissionCard.tsx:61`, `MyClaimsView.tsx:86`), `GrantPointsDialog`, and `points.crossOrg.total`.

## Recommendations

**Wording** (spec: PTS-11, OQ-186 to OQ-189):
1. Add one shared helper in `src/ui/copy/`, for example `cookies(n)`.
   - It returns `1 cookie`, `0 cookies` or `2 cookies`.
   - For negatives it returns `−3 cookies`, using the `−` minus already in `history-format.ts:6`.
   - Decide the rule for −1 (see Open questions).
   - Change copy functions to take numbers, not formatted strings. Do this for `portal.ts:204-222`, `points.ts:121-171` and `notifications.ts`. Use `Intl.NumberFormat("en")` inside the helper for 10,000-type prices.
   - Replace the five inline `n === 1 ? "point" : "points"` copies with this helper. One implementation means one set of plural tests (PTS-11 last bullet).
2. Kudos, per OQ-187:
   - Button label "Send a cookie". `buttonLabel` is "Send a cookie to ${name}", which gives screen readers a unique name per list row.
   - Dialog title "Send a cookie", submit "Send a cookie", and the sent confirmation "Cookie sent to ${name}."
   - `earns` reads "${name} gets ${cookies(n)}."
   - `budget` reads "Sends left this week: L of N." The spec says it counts sends, not cookies. Keep the budget wording off "cookies" so it cannot be misread as a balance. Update `budgetLoading` ("Loading your sends left…") and `noBudget` ("You have no sends left this week.") to match, plus `refusals.budget` at `kudos.ts:20`.
   - Refusals: "You cannot send a cookie to yourself.", "You and X have reached this month's limit of N cookies sent." Use "limit of N sends" where it is a count of sends.
   - `sentList.title` is "Cookies you sent", the empty state is "You have not sent any cookies yet.", and `showing` is "Showing N cookies you sent." Here "cookies" counts events, so for consistency use "Showing N sends".
3. Budget line: "Sends left this week: 2 of 3". Never "cookies left".
4. Ranking: `rankingCopy.points` becomes `cookies(n)`. `listLabel` is "Top members by cookies earned", `empty` is "No one has earned cookies this month yet.", and the off card is "Cookies are turned off".
   - If the column needs a header-like label, "Cookies earned" is the spec wording (PTS-08). Rows keep "N cookies" (the number plus the word, per PTS-11), with the icon before the number.
5. Shop prices: `priceTag` is `cookies(n)`, so "1 cookie" and "250 cookies". Use `lockedName`, `unlockLabel` ("Unlock X for 250 cookies"), `needMore` ("You need 20 more cookies"), `confirmPrice`, `confirmAfter` ("Balance after: 5 cookies") and `confirmSubmit` ("Unlock for 250 cookies"). `final` is "…get the cookies back". `notEnoughPoints` and `pointsOff` change to "cookies" too.
6. Browser-cookie note (OQ-188): add `pointsCopy.tab.browserNote` = "simap cookies are rewards from your team, not browser cookies." Render it as a second `<p className="text-label text-text-secondary">` under `PointsCard.tsx:28`. The existing "never used to evaluate" line stays. Do not put it on ranking or other screens ("no other notice"). Avoid "cookie" for browser storage anywhere else in the copy (PTS-11 bullet 4).
   - Check `src/ui/auth/*` and the privacy/sign-in text for any browser-storage "cookie" wording.
7. Portal tab: `portal.ts:12` and `shell.ts:73` become "Cookies". Keep the `points` key and `?tab=points`. Update `PortalTabs.test.tsx:33`.
8. Notifications (`notifications.ts:73-80`):
   - Granted: "You received 10 cookies." Reversed: "10 cookies were taken back." Fallbacks: "You received cookies." and "Some of your cookies were taken back."
   - Mission approved: "…you received 10 cookies".
   - Kudos: "Lan sent you a cookie: +5 cookies." The current "thanked you" is replaced. Fallback sender stays "Someone".
   - These strings are built at display time, so old rows follow with no data change.
   - The tests are `src/ui/notifications/notifications-state.test.ts` (20 hits).
9. Admin and Manager text, per OQ-186 (the same word everywhere):
   - `points.ts:2-5,9,11,18-19,22,43,55-61,121-123,131-132,138,144-153,158,171`.
   - Configurations entry "Cookies", page line "Turn cookies on or off and set how many cookies each rule gives", "Grant cookies", "Cookie history".
   - `configurations.ts:1` and `src/ui/configurations/ConfigurationsView.test.tsx`.
   - `sources.kudos` becomes "Cookie from a colleague". The row shows the granter line below it, so with "Cookie from <name>" as the source label, `granterText` should skip kudos to avoid repeating the name.
   - Keep `pointsCopy`, `points_*` identifiers and `src/ui/points/` unchanged. Only strings change (R4, the ticket's out-of-scope list).
10. Also check `src/ui/copy/api.ts` (7 hits), `missions.ts` (12), `characters.ts` (5), plus `missions-errors.ts` (16), `kudos-errors.ts` (14) and `points-errors.ts` (14). These carry user messages for error codes (PTS-11 bullet 1), and the code keys stay as they are.

**Icon placement** (OQ-189 default; `CookieIcon` at `src/ui/CookieIcon.tsx` already exists, with `size` 1 or 2 and `aria-hidden`):
- 2× on the cookie card balance values (`PointsCard.tsx:14-16,20-22`) and on the shop price chip (`PixelLookPicker.tsx:166-169`).
  - Replace the `Icon name="lock"` at `:167` only if Ming wants the lock to go. A locked item still needs a lock cue. I suggest keeping both, with the cookie icon beside the amount text.
- 1× next to amounts in:
  - the history amount (`HistoryList.tsx:94-97`);
  - ranking rows (`RankingView.tsx:106-108`, plus `yourRank` at `:114-117`);
  - the mission reward (`MissionCard.tsx:61`, `MyClaimsView.tsx:86`);
  - the Send a cookie dialog line "gets N cookies" (`ThanksDialog.tsx:78-80`);
  - the shop balance line (`PixelLookPicker.tsx:280-284`) and `WardrobeUnlockDialog` price and balance lines (`:44,47`);
  - the cross-org total, member-facing (`CrossOrgTotalView.tsx`).
- The Portal tab label: the spec lists it. The `star` Material icon in `portal-state.ts:53` would need a different mechanism, since the tab icon is an `IconName`. Either extend `PortalTabs.tsx:19-20` to accept a node, or leave the star (spec says "in the My Portal tab label"). Flag this to the planner.
- Not used in: Admin tables (`MembersView`, `MemberPointsDialog`, `PointsSettingsView`, `GrantPointsDialog`, `ReverseRowPanel`, `MissionClaimsPanel`, `ManageView`), the nav rail (`AppShellView.tsx:67`), the sender list (no amount shown), or notification text (plain text).
- Build one wrapper, for example `<Cookies n />` (icon + text), so placement is consistent and view tests assert the icon only in member components. A text-only `cookies(n)` stays for aria-labels.

**Screen reader**
- The icon is `alt=""` and `aria-hidden`, which is correct. Never put the icon in an `aria-label` or `sr-only` span.
- Amount text must carry the unit by itself. `aria-label`s and `sr-only` text use the text helper (`cookies(n)` and `amountSpoken`) with no icon.
- Spoken amount for history rows: "plus 5 cookies" and "minus 3 cookies", using the helper (`points.ts:105-106`). The visible "+5" with the icon next to it should stay `aria-hidden` as at `HistoryList.tsx:95`, so it is not read twice.
- Ranking: visible "10 cookies" is already the word and number, so the icon sits next to it (`aria-hidden`). Do not add an extra sr-only line.
- Tab label: the visible word "Cookies" is enough, and the icon is decorative. The tab must not read "star Cookies" (check `PortalTabs`'s existing icon span handling).
- Plural in aria-labels: `kudos.buttonLabel`, `points.grant.buttonLabel`, `history.reverseLabel` (`HistoryList.tsx:112-116`) pass `amountText` (a "+5" string) into "Reverse ${amount} points…". Change to the spoken form: "Reverse plus 5 cookies, Mission, 3 Dec 2026".
- Dialog: keep the budget line as the `aria-describedby` target (`ThanksDialog.tsx:61`). It will read "Sends left this week: 2 of 3. Lan gets 5 cookies. Resets on Monday (UTC+7)." The icon here is `aria-hidden`, so keep it out of the text node used for the description or it adds nothing.

**Layout at 390 px**
- Ranking row (`RankingView.tsx:95-109`): rank `w-8`, `PixelHead`, a `flex-1 truncate` name, and a `shrink-0` amount. "1,250 cookies" plus a 16 px icon is about 110 px. The name keeps roughly 390−32 (page padding)−32 (card)−32−40−12−110 = about 130 px, so long names truncate. That still works because names truncate with ellipsis, but check it in `pnpm dev`. If tight, drop the "cookies" word to a smaller `text-caption` or put the amount under the name in a narrow breakpoint. I would rather not hide the word (PTS-11 requires the word).
- Cookie card (`PointsCard.tsx:11`): the `dl` is `flex-wrap gap-x-8`. Two 2× icons plus `text-title` numbers wrap to two lines at 390 px, which is acceptable. Use `inline-flex items-center gap-2` for the icon+number so the icon never wraps alone onto its own line (`whitespace-nowrap`).
- The new note line wraps naturally ("simap cookies are rewards from your team, not browser cookies." is 2 lines at `text-label`).
- Shop cards are `w-32` (128 px) at `PixelLookPicker.tsx:164`. "Price: 10,000 cookies" plus icon (14 px lock + 16 px cookie) does not fit one line. Let `priceTag` wrap, or put the amount on its own line (`flex-wrap`). `Unlock` stays below. The `aria-label` is unaffected.
- History row: the amount is `shrink-0` on the right (`HistoryList.tsx:94`). Add the 1× icon with `inline-flex items-center gap-1`. The source label side has `min-w-0`, so it wraps, not overflows.
- Dialog: the budget `<p>` is plain text, so adding an icon inline is safe. `EntityFormDialog` already stacks. Make sure the dialog title "Send a cookie" does not overflow (the subtitle is the recipient name).
- Use `image-rendering: pixelated` (already in the component) and integer sizes only, with `shrink-0` on the icon so flex never rescales it (a fractional size blurs the sprite).

## Risks
- SIM-177 (shop and picker copy) must land first (ticket dependency). `PixelLookPicker.tsx` and `portal.ts:204-227` will conflict if both edit them.
- A string-based API (`points: string`) means a missed call site silently prints "1 cookies". Switching the signature to a number makes TypeScript catch every site. `PixelLookPicker.tsx`, `WardrobeUnlockDialog.tsx` and `portal-state`/`wardrobe-shop-state.ts` (14 hits) consume it.
- Tests assert old words in about 25 files (`PointsSettingsView.test.tsx` 25, `points-state.test.ts` 47, `kudos-errors.test.ts` 19, `MembersView.test.tsx` 16 and others). R5 needs them updated, and any test that greps the output for "points" can pass vacuously if it was only asserting a non-match.
- "Thanks" also appears in code identifiers (`ThanksDialog`, `useThanks`, `thanks-form.ts`). Leave them (renaming is out of scope). Only strings change.
- Spec text conflict: ticket scope says the ranking has a "column", but the PTS-08 spec says rows with rank, head, name and "cookies earned". There is no column header in the UI today, so it is a row amount.
- A kudos of 5 cookies from "Send a cookie" can read oddly. OQ-187 accepted this (display only).

## Open questions
1. Negative one: "−1 cookie" or "−1 cookies"? The spec's examples ("1 cookie", "0 cookies", "−3 cookies") do not say. English style usually treats −1 as plural ("−1 cookies"), but the current code `n === 1` on the absolute value says singular for `minus(-n)` ("minus 1 cookie") while `amountText` shows "−1". Pick one rule and test it. I recommend: visible "−1 cookie" and spoken "minus 1 cookie" (singular on the absolute value of 1), so they match.
2. Should the tab icon change from Material `star` to the cookie sprite? Spec text (OQ-189) says "the My Portal tab label". Need Ming or the planner to decide whether it means a replacement or an addition.
3. Is the shop lock icon kept next to the cookie icon on locked price chips?
4. History source label for kudos: "Cookie from a colleague", or just "Cookie" with the existing "From <name>" line? OQ-187 says "Cookie from <name>", which duplicates `granterText`. I recommend "Cookie" plus the existing granter line, which reads the same.
5. Budget line has no "cookies" word at all ("Sends left this week"). Confirm that is intended as the OQ-187 text says it counts sends.
