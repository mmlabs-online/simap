Status: READY

# Plan — SIM-201: Cookie celebration pop-up (part a: selection, marker, copy, history limit, gate)

> **Split.** The whole ticket comes to roughly 1,300 to 1,500 changed lines with tests, well over one
> implement/review cycle. This plan covers **part (a) only**. It ships the pure logic and has no visible behaviour.
> Part (b) (dialog, scene, provider, triggers, check-in hook) is proposed as **SIM-201.1** under `## Split proposal`.
> The orchestrator creates the SIM-201.1 ticket and board row on `main`. This plan does not edit them.

## Scope summary
`docs/spec-v1.md` PTS-14 (lines 2556-2651), the parts this slice implements:
- "**What is celebrated** (OQ-212). Only positive credits to the member in the token's org: first check-in and early
  check-in (`checkin`, `checkin_early`), device returned on time, profile complete (PTS-04), kudos (PTS-07), grants
  (PTS-03) and mission approvals (PTS-06). Never a debit or a correction: no `purchase`, no music spend, no `reversal`,
  and a credit that is already reversed when it is read is skipped. Music refunds per OQ-212 (default: not celebrated)."
- "**Marker** (decision 2). The browser keeps one marker per (account `sub`, org id) in localStorage: the id of the
  newest own history row already handled. It holds only that opaque id … Every row newer than the marker is handled
  once: celebrated if it qualifies, otherwise just passed over. … While localStorage cannot be read or written … the
  celebration never opens … Copy and code call it browser storage, never a "cookie"."
- "**First use.** With no marker yet for this account and org …, the marker is set to the newest own history row with
  no pop-up … With an empty history the marker stays empty and the first credit later is celebrated."
- "**Content** … Title: the total of the celebrated credits, "+7 cookies!" ("+1 cookie!" for one …). Below it one
  short line per reason, newest first: an early first check-in pairs with its first check-in of the same work date
  into one line: "First check-in +2 and before 09:00 +5" (cutoff from the public settings; "checked in early" when
  unknown); a lone row reads "First check-in +2" or "Checked in before 09:00 +5". When the work date is not today
  (UTC+7) the line names the date ("on 10 Dec"), never a time; kudos: "Lan sent you 3 cookies" with the kudos reason
  quoted below …; grant: "Minh gave you 5 cookies" with its reason; mission: "Mission approved +20" …; device returned
  on time and profile complete: their PTS-05 history labels with the amount. More than four lines fold into "and N
  more" with a **See history** link … One button, **Yay!** … the "×" is a real button named "Close cookie celebration"."
- "**When it opens** … only in the visible tab, only when no modal dialog is open and focus is not in an editable field
  (input, textarea, select, contenteditable) … When it is blocked it waits … **What's new goes first**."
- "**Tests.** Unit tests (Vitest) for the pure selection function: rows after the marker only, first use sets the
  marker with nothing to show, debits, reversals and reversed credits skipped, music refunds per OQ-212, the check-in
  pair merged by work date, totals, singular and plural, the four-line cap with "and N more", a marker missing from the
  page (OQ-214), and no time in any check-in line. A small test for the gate (dialog open or editable focus defers;
  What's new first)."
- OQ-214 (line 3597): "one history read of up to 50 rows from the newest; the title sums every qualifying credit newer
  than the marker within those rows; at most four reason lines (a check-in pair counts as one line) … When the marker
  is not among those 50 rows (a long absence), only the credits in those rows are celebrated and the marker moves to
  the newest."
- D186 (`work/decisions.md` line 193): design B, marker in browser storage per account and org, first use sets it
  silently, UI only, no new API or migration, OQ-212 to OQ-215 defaults taken.

## Acceptance criteria → verification
Part (a) proves at unit level the parts of the ticket's criteria that the pure code covers. The end-to-end criteria
(pop-up visible after check-in, kudos on navigation, keyboard, reduced motion, 390 px) move to SIM-201.1.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only positive `checkin`, `checkin_early`, `device_return_on_time`, `profile_complete`, `kudos`, `grant`, `mission` rows qualify. `purchase`, music spends, `music_refund`, `reversal`, already-reversed credits and amount ≤ 0 never qualify (ticket AC 3, OQ-212). | `src/lib/points/celebration.test.ts` › "qualifies only positive celebrated sources", "skips debits, reversals, music refunds and reversed credits" |
| 2 | Only rows newer than the marker are handled. A marker equal to the newest row gives nothing. A marker missing from the page celebrates the page rows and moves to the newest (OQ-214). | `celebration.test.ts` › "rows after the marker only", "marker at newest: nothing", "marker missing from page: celebrates the page" |
| 3 | First use (no marker) moves the marker to the newest row with nothing to show. Empty history with no marker gives nothing, and the marker stays empty. Unavailable storage gives nothing (ticket AC 3). | `celebration.test.ts` › "first use: silent move", "empty history: nothing", "storage unavailable: nothing" |
| 4 | New rows that do not qualify move the marker silently. | `celebration.test.ts` › "only non-qualifying new rows: silent move" |
| 5 | A `checkin` and a `checkin_early` with the same work date merge into one line, in either row order. Different dates do not merge. The total sums every qualifying row, including folded ones. At most 4 lines are shown, and `more` counts lines (not rows). | `celebration.test.ts` › "merges the check-in pair by work date", "does not merge different dates", "total includes folded rows", "caps at 4 lines, more counts lines" |
| 6 | Line data carries no time. Check-in lines carry only the work date and an `isToday` flag computed against the UTC+7 `today` passed in (ticket AC 1). | `celebration.test.ts` › "check-in lines carry no time"; `celebration-lines.test.ts` › "no time in any check-in line" |
| 7 | Line wording follows PTS-14: "First check-in +2", "First check-in +2 and before 09:00 +5", "Checked in before 09:00 +5", "Checked in early +5" when the cutoff is unknown, "… on 10 Dec" when not today, "Lan sent you 3 cookies" / "a cookie", "Someone sent you …", "Minh gave you 5 cookies", "Mission approved +20" with the mission title as the quote, and PTS-05 labels for return and profile. | `src/ui/points/celebration-lines.test.ts` (one test per line kind) |
| 8 | Title "+1 cookie!", "+2 cookies!", "+0 cookies!" (PTS-11 amounts 0/1/2). "and 2 more", "See history", "Yay!", "Close cookie celebration". The word "points" does not appear, and the word "cookie" is never used for storage. | `src/ui/copy/cookie-celebration.test.ts` |
| 9 | The marker is stored under `simap.cookie-celebrated:<sub>:<orgId>` (lowercased). The read is tri-state `unavailable / none / id`. A throwing getter, `getItem` or probe `setItem` gives `unavailable`. A write reports success as a boolean. Each (sub, org) is isolated. | `src/lib/points/celebration-marker.test.ts` |
| 10 | The gate opens only when points are on, the tab is visible, no modal is open, What's new is not open, no editable field is focused and no celebration is open. Otherwise it waits. With points off it drops the pending result (ticket AC 4, spec "Tests" gate test). | `src/ui/points/celebration-gate.test.ts` |
| 11 | `myHistory` accepts an optional limit. `myHistory(undefined, 50)` requests `?limit=50`, and the existing calls still send `limit=20`. | `src/ui/points/points-member-api.test.ts` › new case next to lines 26-34 |
| 12 | Layers hold (R1) and the checks are green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
None for part (a), which has no visible behaviour. The visible checks (check-in in `pnpm dev`, a cookie from another
account, 390 px, reduced motion) belong to SIM-201.1.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/celebration.ts` | **New.** `CELEBRATED_SOURCES`, `CELEBRATION_READ_LIMIT` (= `POINTS_PAGE_MAX`), `CELEBRATION_LINE_CAP = 4`, types `CelebrationMarker`, `CelebrationLine`, `CelebrationResult`, functions `isCelebratedCredit(item)` and `selectCelebration({items, marker, today})`. Pure, lib-only imports. | Selection, grouping, cap, first use, marker rules (OQ-212, OQ-214) | No |
| `src/lib/points/celebration.test.ts` | **New.** Tests for AC 1-6. | R5 | No |
| `src/lib/points/celebration-marker.ts` | **New.** `celebrationMarkerKey(sub, orgId)`, `readCelebrationMarker(getStorage, sub, orgId): CelebrationMarker`, `writeCelebrationMarker(getStorage, sub, orgId, id): boolean`. Injected `() => Storage` getter, same pattern as `src/lib/push/hint.ts:8-24`. | Marker per (sub, org), tri-state for blocked storage | No |
| `src/lib/points/celebration-marker.test.ts` | **New.** In-memory fake `Storage` plus throwing variants. AC 9. | R5 | No |
| `src/ui/copy/cookie-celebration.ts` | **New.** `cookieCelebrationCopy`: title, line templates, `more(n)`, `seeHistory`, `yay`, `close` label, `someone`. Uses `cookies`, `cookieNumber`, `signedCookies` and `cookieWord` from `src/ui/copy/cookies.ts`. | D36, PTS-11 wording | No |
| `src/ui/copy/cookie-celebration.test.ts` | **New.** AC 8. | R5, PTS-11 0/1/2 test | No |
| `src/ui/points/celebration-lines.ts` | **New.** `celebrationCutoffText(settings: PointsPublicSettings \| null): string \| null` (via `minutesToTime`, `src/ui/points/points-state.ts:74-78`) and `celebrationLineText(line, cutoff): { text: string; quote: string \| null }`. This maps lib line data to copy, and reuses `sourceLabel` (`src/ui/points/history-format.ts:32-34`) for return and profile. | Keeps copy out of lib | No |
| `src/ui/points/celebration-lines.test.ts` | **New.** AC 6 and 7. | R5 | No |
| `src/ui/points/celebration-gate.ts` | **New.** `celebrationGate(input): "open" \| "wait" \| "drop"` and `isEditableTarget(el)` (on a minimal `{tagName, type?, isContentEditable?}` shape, so tests need no DOM). | Spec "When it opens" plus the gate test | No |
| `src/ui/points/celebration-gate.test.ts` | **New.** AC 10. | R5 | No |
| `src/ui/points/points-member-api.ts` | `query(before?, extra = "", limit = POINTS_PAGE_DEFAULT)` (line 114-115) and `myHistory(before?: string, limit?: number)` (line 166-167). Other callers unchanged. | OQ-214 "up to 50 rows". Today it always sends 20. | No |
| `src/ui/points/points-member-api.test.ts` | Add a `myHistory(undefined, 50)` case next to lines 26-34. | R5 | No |
| `src/ui/points/history-format.ts` | Add `formatDayMonth("2026-12-10") → "10 Dec"`, which reuses the local `MONTHS` (line 6). Malformed input is returned unchanged, as `formatPointsDate` does. | The "on 10 Dec" wording with no year | No |
| `src/ui/points/history-format.test.ts` | Add `formatDayMonth` cases. | R5 | No |

No High path is touched.

## Data model / migration
None.

## API contract
None. The client only reads the existing `GET /api/points/me/history?limit=50`, which the validator already accepts
(`src/lib/validate/points.ts:195-201`, max `POINTS_PAGE_MAX` = 50).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `celebration.test.ts` › storage unavailable: nothing | marker `unavailable` → `{kind:"none"}` |
| `celebration.test.ts` › first use: silent move | marker `none`, items → `{kind:"move", newestId: items[0].id}` |
| `celebration.test.ts` › empty history: nothing | marker `none`, `[]` → `none` (the marker stays empty) |
| `celebration.test.ts` › marker at newest: nothing | `items[0].id === marker` → `none` |
| `celebration.test.ts` › rows after the marker only | rows at and below the marker index are ignored |
| `celebration.test.ts` › marker missing from page: celebrates the page | OQ-214 long absence. `newestId = items[0].id` |
| `celebration.test.ts` › qualifies only positive celebrated sources | every one of the 7 sources positive → qualifies |
| `celebration.test.ts` › skips debits, reversals, music refunds and reversed credits | `purchase`, `music_*`, `music_refund` (+), `reversal`, `reversed:true`, amount 0 |
| `celebration.test.ts` › only non-qualifying new rows: silent move | `move` to the newest |
| `celebration.test.ts` › merges the check-in pair by work date | `[checkin_early d, checkin d]` and the reverse order give one line `{first, early}` |
| `celebration.test.ts` › does not merge different dates; lone first; lone early | `first`/`early` null where absent |
| `celebration.test.ts` › total includes folded rows | the total is the sum of every qualifying row |
| `celebration.test.ts` › caps at 4 lines, more counts lines | 6 rows including one pair → 5 lines → 4 shown, `more: 1` |
| `celebration.test.ts` › lines newest first | order preserved from the API |
| `celebration.test.ts` › check-in lines carry no time | the line objects have no `createdAt`/time field. `isToday` follows `today` |
| `celebration.test.ts` › kudos and grant actor shapes | `actor:null` → system, `displayName:null` → person with no name |
| `celebration-marker.test.ts` › key per sub and org, lowercased | `simap.cookie-celebrated:abc:org-1` |
| `celebration-marker.test.ts` › none, id, unavailable | missing key → none. A stored id → id. A throwing getter, `getItem` or probe `setItem` → unavailable |
| `celebration-marker.test.ts` › garbage value is none | empty string or longer than 64 chars → `none` |
| `celebration-marker.test.ts` › write returns true / false on throw | blocked storage |
| `celebration-marker.test.ts` › accounts and orgs are isolated | two keys do not interfere |
| `celebration-lines.test.ts` › check-in lines | "First check-in +2", "First check-in +2 and before 09:00 +5", "Checked in before 09:00 +5" |
| `celebration-lines.test.ts` › unknown cutoff | `null` settings or a bad minute value → "Checked in early +5" and "First check-in +2 and checked in early +5" |
| `celebration-lines.test.ts` › not today names the date | "First check-in +2 on 10 Dec" |
| `celebration-lines.test.ts` › no time in any check-in line | the only `\d\d:\d\d` in the text is the cutoff, and nothing at all when the cutoff is unknown |
| `celebration-lines.test.ts` › kudos | "Lan sent you a cookie" / "Lan sent you 3 cookies", the reason as the quote, `null` reason → no quote, null name → "Someone sent you …", Vietnamese name ("Nguyễn Thị Lan") kept intact |
| `celebration-lines.test.ts` › grant | "Minh gave you 5 cookies", null name → "An administrator gave you 5 cookies", system → "You were given 5 cookies" |
| `celebration-lines.test.ts` › mission | "Mission approved +20", quote = the mission title (`reason`) |
| `celebration-lines.test.ts` › auto credits | "Device returned on time +5", "Profile complete +10" (labels from `sourceLabel`) |
| `celebration-lines.test.ts` › cutoff text | 540 → "09:00", 0 → "00:00", 545 → null, `null` → null |
| `cookie-celebration.test.ts` › title singular and plural | 0/1/2/1250 → "+0 cookies!", "+1 cookie!", "+2 cookies!", "+1,250 cookies!" |
| `cookie-celebration.test.ts` › static labels; no "points" | `more(2)` = "and 2 more". "See history", "Yay!", "Close cookie celebration". The serialized copy does not match `/points?/i` |
| `celebration-gate.test.ts` › opens when clear | all clear → "open" |
| `celebration-gate.test.ts` › waits | hidden tab, modal open, What's new open (What's new first), editable focused, own celebration open → "wait" for each |
| `celebration-gate.test.ts` › points off drops | `pointsOn:false` → "drop", whatever else |
| `celebration-gate.test.ts` › isEditableTarget | input text/email/search, textarea, select, contenteditable → true. Button, checkbox, radio, `null` → false |
| `points-member-api.test.ts` › myHistory limit | `myHistory(undefined, 50)` → `/api/points/me/history?limit=50`. The existing expectations at lines 31-34 are unchanged |
| `history-format.test.ts` › formatDayMonth | "2026-12-10" → "10 Dec", "2026-01-01" → "1 Jan", malformed → unchanged |

## Approach
1. **`src/lib/points/celebration.ts`** (pure, R1 lib → lib):
   - `CELEBRATED_SOURCES` is an explicit list. Do not derive it from `EARNING_SOURCES` (`src/lib/points/sources.ts:49`), because that list includes `reversal`.
   - `isCelebratedCredit = amount > 0 && !reversed && CELEBRATED_SOURCES.includes(source)`.
   - `CelebrationMarker = {kind:"unavailable"} | {kind:"none"} | {kind:"id"; id: string}`.
   - `CelebrationLine`:
     - `{kind:"checkin"; date; isToday; first: number|null; early: number|null}`
     - `{kind:"kudos"|"grant"; amount; from: {kind:"system"} | {kind:"person"; name: string|null}; reason}`
     - `{kind:"mission"; amount; reason}`
     - `{kind:"auto"; source:"device_return_on_time"|"profile_complete"; amount}`
   - `CelebrationResult = {kind:"none"} | {kind:"move"; newestId} | {kind:"celebrate"; newestId; total; lines; more}`.
   - `selectCelebration({items, marker, today})` takes `items` newest-first from the API, which orders by
     `created_at desc, id desc` (`src/server/points/history.ts:84`):
     - `unavailable` → none.
     - `items` empty → none.
     - marker `none` → move to `items[0].id`.
     - Find the marker id by **array position only**. Ids are uuids, so never compare ids or `createdAt`, which is
       null for check-in rows (`src/lib/points/history.ts:16-17`). Index 0 → none. Index > 0 → fresh rows are
       `items.slice(0, idx)`. Not found → fresh rows are all of `items`.
     - No qualifying rows → move. Otherwise build the lines in one newest-first pass. A `checkin` or `checkin_early`
       joins an open check-in line with the same `date` if that line still lacks that kind; otherwise it starts a
       new line.
     - `total` is the sum of every qualifying row. `lines` is `all.slice(0, 4)`, and `more = max(0, all.length - 4)`.
   - The caller passes `today` (it will be `workDateUtc7(new Date())` from `src/lib/presence/work-date.ts:4` in
     SIM-201.1). This keeps the function deterministic.
2. **`src/lib/points/celebration-marker.ts`**:
   - Key: `simap.cookie-celebrated:${sub.toLowerCase()}:${orgId.toLowerCase()}`.
   - Read: inside one `try`, call `getStorage()`, write and remove a probe key `simap.cookie-celebrated:probe`, then
     `getItem(key)`. Any throw → `unavailable`. Null → `none`. A string of 1-64 chars → `id`. Anything else → `none`.
   - Write: `setItem` inside a `try`, return a boolean.
   - The module stores only the opaque id. Comments say "browser storage".
3. **`src/ui/copy/cookie-celebration.ts`** (D36, PTS-11). Templates only, no logic beyond the plural helpers:
   - Title: `` `${signedCookies(total)}!` ``.
   - `checkin.first`, `checkin.early(cutoff|null)`, `checkin.pair(first, early, cutoff|null)`, `onDate(d)`.
   - `kudos(name, n)`, `grant(name|null|"system", n)`, `mission(n)`, `auto(label, n)`.
   - `amount(n)` = `` `+${cookieNumber(n)}` ``, i.e. bare "+N" inside lines.
   - `more(n)`, `seeHistory`, `yay`, `close: "Close cookie celebration"`, `someone: "Someone"`.
   - "a cookie" for 1 in the kudos and grant sentences, otherwise `cookies(n)`.
4. **`src/ui/points/celebration-lines.ts`** maps a `CelebrationLine` and the cutoff text to `{text, quote}`:
   - Kudos, grant and mission quotes come from `reason`. A null reason gives no quote.
   - Auto lines use `sourceLabel(source)`.
   - A check-in line not dated today appends `onDate(formatDayMonth(date))`.
   - `celebrationCutoffText(settings)` returns `minutesToTime(settings.checkinCutoffMinutes)` or null. The field is
     **`checkinCutoffMinutes`**, minutes after 00:00 UTC+7, with 540 = 09:00 (`src/lib/points/settings.ts:13-14`).
     `minutesToTime` already formats it as `HH:mm` with no `Date` and no time zone.
5. **`src/ui/points/celebration-gate.ts`**:
   - `celebrationGate({pointsOn, visible, modalOpen, whatsNewOpen, editableFocused, celebrationOpen})` returns
     `"drop"` if points are off, `"wait"` if any blocker is set, and `"open"` otherwise.
   - `isEditableTarget(el)`: true for `TEXTAREA`, `SELECT`, `isContentEditable`, and `INPUT` unless its type is
     `button`, `submit`, `reset`, `checkbox`, `radio`, `range`, `color`, `file`, `image` or `hidden`.
6. **`points-member-api.ts`**: add the optional `limit` to `query` and `myHistory`. The default stays
   `POINTS_PAGE_DEFAULT`, so every current caller and test is unchanged.
7. **`history-format.ts`**: add `formatDayMonth`.
8. Run every check.

Rules:
- **R1.** Lib files import only `@/lib/**`. The UI files import lib through `@/` and other UI files relatively, as in the
  neighbouring files. Nothing imports `src/server/**`. `pnpm check:layers` enforces this.
- **R3.** Nothing is configured from env.
- **R4.** The plan touches only the files listed.
- **R5.** New logic has tests.
- **R6.** The selection runs on one org's own history, read with that org's token. Nothing reads across orgs.
- **D36.** Every string lives in `src/ui/copy/cookie-celebration.ts`.
- **Domain focus.** Tests cover Vietnamese names, the UTC+7 `today`, null names and reasons, and the 50-row bound.

## Specialist input used
- **frontend-developer:**
  - Adopted:
    - The explicit celebrated list. `EARNING_SOURCES` includes `reversal`.
    - Position-based "newer than marker" (uuid ids).
    - The tri-state marker with a write probe.
    - The `simap.cookie-celebrated:<sub>:<org>` key.
    - Injected storage.
    - Lines as raw data in lib, with the strings in the UI.
    - The `myHistory` limit parameter.
    - A pure gate function.
    - The split into (a) and (b).
  - Changed: the marker module goes in `src/lib/points/` rather than `src/ui/points/`, because it is pure with
    injected storage, like `src/lib/push/hint.ts`.
  - Open questions resolved from code:
    - Q1 (org switch): `AuthGate` remounts all children on every org switch (`src/ui/auth/AuthGate.tsx:252-255`,
      `<Fragment key={view.generation}>` at line 633). The shell providers, the future celebration state included,
      therefore reset, and the mount check runs again. SIM-201.1 needs no reset code.
    - Q2 (cutoff field): `checkinCutoffMinutes`. A failed settings read or a bad value gives "checked in early". When
      `checkinEarlyOn` is off, any old `checkin_early` rows still use the current cutoff (see Assumptions).
    - Q4 (Cookies tab route): `/portal?tab=points` via `portalTabHref("/portal", "points")`
      (`src/ui/portal/portal-state.ts:11, 41-43`). The tab id is `points`, labelled Cookies. While the points gate is
      unknown, the page waits instead of flashing Profile (lines 31-38). This route is used in SIM-201.1.
    - Q5: `dialog[open]` plus `whatsNewOpen` is adopted for SIM-201.1 (no registry).
- **ux-architect:**
  - Adopted:
    - The copy rules: the title via `signedCookies` plus "!", the merged check-in line, "on 10 Dec", "Someone", "You
      were given …", "and N more" counting lines, "See history", "Yay!", "Close cookie celebration", and no "points".
    - Integer sprite scales: 16 px rain and a 48 px hero (SIM-201.1).
    - Focus on Yay!, focus restore, `aria-describedby`, no live region, reduced motion without mounting the rain,
      finite rain (SIM-201.1).
  - Changed:
    - The cutoff is formatted from minutes with the existing `minutesToTime`, not read as a string. The setting is
      minutes.
    - A grant with a null author name reads "An administrator gave you …", matching the history's `fromAdmin` ("From
      an administrator", `src/ui/copy/points.ts:120`), because a null name on a grant is the D86 super-admin. "Someone"
      stays for kudos.
    - The mission line quotes the mission title. The ledger `reason` for a mission is `mission.title`
      (`src/server/points/missions.ts:641-647`).

## Assumptions
Product defaults, consistent with PTS-14 and D186. Ming can change any of them in the PR:
1. **Sprite sizes** (SIM-201.1): 16 px rain cookies (1×) and a 48 px hero cookie (3×), as integer scales per PTS-14.
   The mockup uses 24 px and 56 px, which are not integer scales of the 16 px sprite.
2. **Amounts in lines are a bare "+N"** ("First check-in +2", "Mission approved +20"). The cookie unit appears only in
   the title and in the kudos and grant sentences ("Lan sent you 3 cookies"), as in the spec examples.
3. **Null sender name**:
   - Kudos: "Someone sent you …".
   - Grant: "An administrator gave you …", matching the existing history wording "From an administrator".
   - System actor on a grant: "You were given …".
4. **Date wording**: "on 10 Dec" (English short month, no year) appended at the end of the check-in line. Example: "First
   check-in +2 on 10 Dec".
5. **Cutoff**: the current `checkinCutoffMinutes` is shown even for an older early row, so if an Admin changed the
   cutoff since, the line shows the new time. "Checked in early" is shown when settings are unreadable.
6. **"and N more"** counts lines, so a check-in pair counts as one. The title always sums every qualifying row,
   including folded ones.
7. **Marker values**: a stored value that is not a 1-64 char string is treated as "no marker", so a silent move
   follows and nothing is flooded.
8. **Editable focus**: button-like inputs (checkbox, radio, button, range, and so on) do not count as editable fields.
9. **Mission line**: "Mission approved +20", with the mission title quoted below. The spec text says "Mission
   approved". The PTS-05 history label is "Mission".
10. **Part (a) has no visible effect** until SIM-201.1 wires it in. The new modules are imported only by their tests
    until then. That is intended, and the reviewer should not flag them as dead code.

Hotspots: no ticket is `IN_PROGRESS` or `REVIEW`. The only `DONE` ticket, SIM-196.1, touches none of these files.

## Blocking questions
None.

## Split proposal
Estimated size of the whole ticket:
- Part (a): about 300 source lines and 400 test lines.
- Part (b): about 450 source lines and CSS, plus about 250 test lines.

Together that is about 1,400 lines, well over the ~400-line guide.

**SIM-201 (this plan) is part (a):** selection, marker, copy, line text, gate function, `myHistory` limit and tests.

**SIM-201.1 (new ticket) is part (b):** dialog, scene, provider, triggers and the check-in hook. Depends on SIM-201.
Areas: ui, ux. Size M. It carries the ticket's end-to-end acceptance criteria (1-5) and the manual test plan.

Sketch for its planner:
- **`src/ui/points/CookieCelebrationDialog.tsx` plus a `CookieRainScene` component.**
  - Copy the `WhatsNewDialog` skeleton (`src/ui/announcements/WhatsNewDialog.tsx:33-58`): `showModal()`, `onCancel`
    closes on Esc, no backdrop close, the same classes, `popin`.
  - Add `aria-describedby` on the lines list and initial focus on **Yay!**.
  - Store `document.activeElement` before `showModal()` and restore it on close.
  - The × is an `IconButton` with the `close` label. Order: **See history** link to `/portal?tab=points`, then Yay!.
  - The lines list scrolls (`min-h-0 overflow-y-auto`) and uses `[overflow-wrap:anywhere]`.
  - Props: `reducedMotion` (from `useReducedMotion`, `src/ui/roomlayout/useReducedMotion.ts:14`). Under reduced
    motion the rain is not mounted, so a static-markup test can check it.
  - The rain is 10 `<img src="/sprites/cookie.png">` elements, decorative, at 16 px, with fixed `left` percentages
    and finite animations of about 3 s, removed when they end. The hero cookie is 48 px.
  - CSS: `.cc-scene` and `@keyframes cc-fall` / `cc-pop` in `src/app/globals.css` inside
    `@media (prefers-reduced-motion: no-preference)`, animating only `transform` and `opacity`.
- **`src/ui/points/CookieCelebrationProvider.tsx`.**
  - Rendered in `ShellWithBadge` (`src/ui/AppShell.tsx:25-66`) around `AppShellView`, so the check-in page (a child)
    can reach its context.
  - Props: `balance` (the existing `cookieBalance`), `pathname`, `pointsOn`.
  - Context: `{ ownCheckedIn(): void }`, with a no-op default.
  - `sub` is `getAuthRuntime().store.accountId() ?? (session?.devToken ? "dev" : null)`, as in
    `AnnouncementsProvider.tsx:67`. If it is null, skip.
  - Checks:
    - On mount.
    - When `balance` rises above the last non-null value this mount saw. An org switch remounts the provider, so
      there is no cross-org comparison.
    - On `ownCheckedIn`.
  - Each check is one `myHistory(undefined, CELEBRATION_READ_LIMIT)` plus a settings read. A failed read changes
    nothing.
  - One in-flight guard and one pending result. Re-read the marker just before opening. Write the marker on open; if
    the write fails, do not open.
  - Gate with `celebrationGate`, using `document.visibilityState`, `dialog[open]` (excluding its own dialog),
    `whatsNewOpen`, and `isEditableTarget(document.activeElement)`.
  - Retry on `visibilitychange`, `focusout`, a `MutationObserver` on `open` attributes, `whatsNewOpen` turning false,
    and the next `pathname`.
  - Put the trigger and decision logic in a pure reducer (`celebration-flow.ts`) so it is testable in the Vitest node
    environment (no jsdom).
- **`src/ui/announcements/AnnouncementsProvider.tsx`**: add `whatsNewOpen: dialogOpen || popupOpen` to the context
  value (lines 30-47 and 133-136) and to its default.
- **`src/ui/points/useOwnBalance.ts`**: add an optional `refreshKey` to the effect deps (line 41). `ShellWithBadge`
  bumps it from the provider's `ownCheckedIn`, so the header balance is re-read at once (spec "the balance is re-read
  at once").
- **`src/ui/checkin/useCheckinFlow.ts`**: in `checkIn` (lines 76-87), call `ownCheckedIn()` after
  `dispatch("checkedIn")` when `r.ok`. The welcome card (`CheckinWelcome.tsx`) is an in-page section, not a
  `<dialog>`. Once it is dispatched closed, the control is gone and the gate's normal checks apply.
- Sign-in, org-picker and reset screens are rendered by `AuthGate` instead of the `(app)` children
  (`src/app/(app)/layout.tsx:5-10`), so the provider is never mounted there.
- Ming verification after merge: the manual test plan of the ticket (check-in in `pnpm dev` with both check-in rules
  on; a cookie from another account then navigate; 390 px; reduced motion; dark theme; and a check that the sprite
  sizes are acceptable).
