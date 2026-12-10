# Consult — frontend-developer — SIM-190

## Findings

### 1. Currency words in src/ui/copy/ (file:line)
- **api.ts**: 142 `points_off`, 143 `invalid_points`, 145 `self_grant`, 147 `self_kudos` ("thank yourself"), 148 `kudos_budget` ("thanks left"), 149 `kudos_pair_limit` ("thanks limit"), 150 `not_enough_points`. Only the message text changes. The keys are error codes and stay.
- **characters.ts**: 52 `priceTag`, 166 `priceField` "Price (points)", 167 `priceHint`, 168 `priceError`, 211 `priced`.
- **configurations.ts**: 12 `points` entry line. The entry title is not here. It comes from shell.ts:73 `points: "Points"` (nav and Configurations label). Change both.
- **kudos.ts** (the whole file is "Thanks" copy):
  - 1 (doc comment), 3 `button` "Thank", 4 `buttonLabel` "Thank ${name}", 5 `title`, 9 `submit` ("Send thanks" becomes "Send a cookie").
  - 11 `budgetLoading`, 12 `budget`, 13-14 `earns` (`${points === 1 ? "point" : "points"}`), 16 `noBudget`, 17 `sent`.
  - 20 `budget`, 21 `self`, 24-25 `pairCap`, 26 `gone`, 32 `title` "Thanks you sent", 36 `empty`, 40 `showing`.
- **missions.ts**: 11-12 (off state), 36 `reward` (tests `amount === "+1"` as a string), 110, 112-113, 132, 134, 150-151, 164-165.
- **notifications.ts**: 73 `points_granted`, 75 `points_reversed`, 77 `mission_claim_approved`, 80 `kudos_received` ("thanked you ... +N points"). These are built at display time from `payload.amount`, so old notifications follow automatically. No server or push text carries the word: `src/lib/notifications/build.ts` stores only `{amount, sender}`, and `src/lib/push/payload.test.ts` has no match.
- **points.ts**:
  - Admin settings: 2-5, 9, 11-12, 18-19, 22 `pointsLabel`, 38, 41 ("Thanks from the Members page"), 43, 56, 60, 64.
  - Cookie card and cross-org: 73 tab title, 76 `notEvaluated`, 77, 81, 83, 85 (`pointsOff` "points off"), 87.
  - History: 94 `empty`, 104 `reverseLabel`, 105-106 `plus`/`minus`.
  - Grant dialog: 121-123, 131-132, 135-138.
  - Member dialog: 143-148, 152, 158 (reverse confirm), 167, 171.
  - Source label: 114 `kudos: "Kudos"`.
- **portal.ts**: 12 tab label (`points: "Points"`, with `Record<..."points"...>` at 15; the URL key stays), 199, 204-206, 210-216, 219-222, 227.
- **ranking.ts**: 9, 11-12 `yourRank`, 14 `points(n)`, 16-17, 21-22.
- **shell.ts**: 73 (see above).
- **report.ts:87** "Thanks — report sent." is not the currency. Leave it.

Not matched by the "point" grep but still needing edits:
- The word "Kudos" in kudos.ts and points.ts:114.
- The "Thank" aria-labels (kudos.ts:4).
- "Members send kudos with Thanks..." (points.ts:41).

### 2. Copy built outside src/ui/copy/
I found no hard-coded currency strings in components or lib. All text goes through copy objects. Two places format amounts and need care:
- `src/ui/points/history-format.ts:25-31`: `formatPoints` (number only, with a true minus sign "−"), `amountText` (+/− prefix), and `amountSpoken` (uses `pointsCopy.history.plus/minus`).
- Several call sites pass an already-formatted string into copy templates, so pluralisation there needs the number as well as the string:
  - `characters-state.ts:324`, `CharactersPage.tsx:333`
  - `PixelLookPicker.tsx:135,159,168`
  - `grant-form.ts:36,43,77-85`
  - `points-errors.ts:30-38`
  - `missions-state.ts:99,164`, `mission-form.ts:92`, `missions-errors.ts:92`, `MissionFormDialog.tsx:162`, `MissionClaimsPanel.tsx:260`
  - `ReverseRowPanel.tsx:27`
  - `HistoryList.tsx:113`: `reverseLabel` is built from `amountText`, so the aria-label reads "Reverse +20 points".
  - `ThanksDialog.tsx:44`: `kudosCopy.earns(name, budget.points)`

### 3. CookieIcon placement (src/ui/CookieIcon.tsx; props `size` 1|2 and `className`; decorative; not for nav or Admin clean-kit tables)
OQ-189 gives 2× on the card balance and the shop price chip, and 1× elsewhere. It is member screens only.
- 2×: `PointsCard.tsx:15,21` (spend and earned numbers), `PixelLookPicker.tsx:168` (price chip) and the `needMore`/`balance` lines.
- 1×:
  - `HistoryList.tsx:95` (the visible amount span; leave the `sr-only` text as is)
  - `RankingView.tsx:107,117`
  - `MissionCard` reward (`missions-state.ts:99` `rewardText`)
  - `ThanksDialog` `earns` line
  - `CrossOrgTotalView`
  - `SentKudosList`
- No icon in any of these:
  - nav and Configurations (shell.ts)
  - `PointsSettingsView`
  - `GrantPointsDialog`
  - `MemberPointsDialog`
  - the Admin history in `ReverseRowPanel`
  - `CharactersPage` (admin price field and status)
  - the notification list
  - toasts
  - aria-labels
- The icon is a React node, so it cannot live in copy strings. Keep the text in copy, put the icon in the component beside the number, and keep it `aria-hidden`.
- The icon must never stand alone. `SentKudosList` and `MissionCard` need the word nearby.

### 4. Plural forms
Existing helpers are ad hoc ternaries: `n === 1 ? "point" : "points"` at kudos.ts:14, ranking.ts:12,14, points.ts:105-106,135, and missions.ts:36 (compares the string "+1").

Recommendation:
- Add a single pure helper, e.g. `cookies(n)` in `src/ui/copy/` or lib, using `Math.abs(n) === 1 ? "cookie" : "cookies"` (1 gives "cookie"; 0, 2 and negatives give "cookies").
- Format the number with `formatPoints`, so the true minus and thousands separators stay and the result reads "−3 cookies".
- Make it a function of a number, not of a pre-formatted string. Change the string-taking templates (`priceTag`, `balance`, `confirmPrice`, `needMore`, `overCap`, `perGrant`, etc.) to take numbers, or take a count plus the string.
- `missions.reward` should take the numeric amount instead of testing "+1".
- Spec examples: "1 cookie", "0 cookies", "−3 cookies" (PTS-11 line 2338). Whether "-1 cookie" is singular is not stated; I recommend singular (abs = 1).
- Sentences that only mention the unit, with no number, use a bare noun (e.g. "Cookies are for fun").

### 5. Tests that assert the current strings
Test files:
- `src/ui/copy/copy.test.ts`: only the nav check (line 29). There are no plural tests today, so add them here.
- `src/ui/points/history-format.test.ts:36-37` ("plus 20 points", "minus 1 point").
- `src/ui/points/HistoryList.test.tsx:82` ("Reverse +20 points, Grant, 9 Dec 2026").
- `src/ui/points/GrantPointsDialog.test.tsx:56` (">Points<").
- `src/ui/points/RankingView.test.tsx` (12 hits), `PointsSettingsView.test.tsx`, `PointsTabView.test.tsx`, `MemberPointsDialog.test.tsx`, `CrossOrgTotalView.test.tsx`, `points-errors.test.ts`, `grant-form.test.ts`, `points-state.test.ts`.
- `src/ui/portal/PortalTabs.test.tsx:34` (">Points<"), `PixelLookPicker.test.tsx:166,180`, `WardrobeUnlockDialog.test.tsx`, `portal-state.test.ts` (14 hits).
- `src/ui/characters/CharactersView.test.tsx:246` (">250 points<"), `characters-state.test.ts:489` (uses the copy function).
- `src/ui/kudos/` (`ThanksButton.test.tsx:11,15`, `ThanksDialog.test.tsx:70`, `thanks-form.test.ts`, `kudos-errors.test.ts`, `SentKudosList.test.tsx`, `kudos-api.test.ts`).
- `aria-label="Thank X"` in `RoomChat.test.tsx:455`, `WhosHere.test.tsx:111,124`, `MembersView.test.tsx:323-325,366`, `SeatDetailPanel.test.tsx:184`.
- `src/ui/members/MembersView.test.tsx:323-355` ("Grant points to", "View points for", "Granted 20 points to Lan.").
- `src/ui/missions/` (`missions-errors.test.ts`, `missions-state.test.ts`, `MissionClaimsPanel.test.tsx`, `DecideResult.test.tsx`, `mission-form.test.ts`).
- `src/ui/notifications/notifications-state.test.ts` (19 hits).
- `src/ui/configurations/ConfigurationsView.test.tsx`, `AppShellView.test.tsx` and `NavGroup.test.tsx` (route `/configurations/points` stays).

Do not touch these (code names, not copy): route, API, `src/lib/**` and `src/server/**` tests, and `src/lib/notifications/notifications.test.ts` (payload shape; "Thanks" there is note text). Many tests import copy objects, so they follow automatically. Only literal-string ones need edits.

### 6. SIM-191 keys to keep
- `pointsCopy.sources.checkin` ("First check-in", points.ts:109) and `checkin_early` (110), plus `pointsCopy.history.otherSource` ("Other", points.ts:91, used by `sourceLabel` in history-format.ts:34-36).
- Also `points.ts:23` `checkinEarly` and line 38 (settings hint with "early check-in points").
- Keep the keys. Change only the wording (line 38 "points" becomes "cookies").

## Recommendations
- Run after SIM-177 (shop and picker copy; the Technical notes say so). Check that it is merged.
- Rename text only. Keep keys, route `?tab=points`, `pointsCopy`/`kudosCopy` identifiers, error codes and `sources` keys (AC 4).
- OQ-187: the budget line should count sends: "Sends left this week: 2 of 3". The history source for kudos becomes "Cookie from <name>". Today `sourceLabel` returns a plain string and `granterText` gives "From Lan". Decide whether to keep "Kudos" source plus "From Lan", or make a function. This is the only structural change.
- The notification kudos text per OQ-187 is "<name> sent you a cookie: +5 cookies". Grants say "You received 10 cookies." (spec 1275).
- OQ-188: add one line on the card (`points.ts` `tab`): "simap cookies are rewards from your team, not browser cookies." Make sure no privacy or storage text uses "cookie" for the currency.
- `tab.notEvaluated` (points.ts:76) becomes "Cookies are for fun and are never used to evaluate your work" (spec 2262).
- Admin text follows OQ-186: "Cookies" page title, "Grant cookies", "Cookie history", "Cookies granted".
- Tests: add a table test for the plural helper (1, 0, 2, -3, 1250). Add one icon-placement test per member view with `CookieIcon` (the card and shop price chip at size 2, history amount at size 1) and a negative test for Admin and nav.
- Finish with `grep -rniE "\bpoints?\b|thank" src/ui/copy` to confirm none remain, except `report.ts:87`.

## Risks
- Rendering `CookieIcon` inside `HistoryList`'s `aria-hidden` amount span and the `sr-only` span means the icon must not be read out. Keep `alt=""`.
- Test churn is large (about 40 UI test files). Keep copy keys stable so most tests do not break.
- Number-taking pluralisation requires changing the signature of many templates. Pre-formatted strings from `formatPoints` break `=== 1` checks. Wrong or missed singulars such as "1 cookies" are possible.
- Settings labels such as "Points per kudos" become "Cookies per cookie sent". This reads awkwardly, and OQ-187 does not cover the Admin settings wording.
- `crossOrg.pointsOff` "points off" (points.ts:85) and `total` ("All my orgs: N earned") have no unit word today. Add the unit and plural if intended.

## Open questions
- Admin settings wording (points.ts:43 "Points per kudos", 41 "kudos with Thanks"): "Cookies per cookie sent"? Is "Kudos" kept as the Admin term?
- Is a negative of magnitude 1 singular ("−1 cookie")? PTS-11 lists only "−3 cookies".
- Do the Admin and Manager screens get the icon? The spec says member screens only. I recommend none on Admin pages.
- The kudos source label "Cookie from <name>" (OQ-187) vs `sourceLabel` returning a string: add a function for the source or keep "From Lan"?
