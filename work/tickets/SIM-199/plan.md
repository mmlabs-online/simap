Status: READY

# Plan — SIM-199: Cookie rules page

## Scope summary
Implements `docs/spec-v1.md` **PTS-13 Cookie rules page** (lines 2492-2554) as decided in **D185** (`work/decisions.md:192`), with OQ-205, OQ-206, OQ-207, OQ-209, OQ-210 and OQ-211 at their defaults (spec lines 3548-3577). Entry points (OQ-208) belong to SIM-200.

Quoted lines this plan builds:
- PTS-13 *Data*: "No new endpoint and no schema change. The page reads what members may already read ... the public points settings (`GET /api/points/settings` ...; the Manager and Admin grant limits are left out, OQ-207), the open missions list (PTS-06) and the wardrobe item list with prices (PTS-09). It reads no ledger row and shows no other member's data ... the page makes no write."
- PTS-13 *Access*: "One page (route per OQ-209) for every active member of every tier while points are on ... While points are off the page is absent: no entry button, and the URL falls back as the Cookies tab does (POR-01). A super-admin grant account (D86) may open it read-only."
- PTS-13 *How to earn cookies*: rows for First check-in, Early check-in bonus ("on top of the first check-in" when both are on; the honour-system line), Device returned on time, Profile complete, Send a cookie, Missions (with the number of open missions and a link, OQ-211), Grants ("no limits shown, OQ-207"). "Rules that are off follow OQ-206 (default: not listed). If no automatic rule is on, the section says so and still lists Send a cookie, missions and grants."
- PTS-13 *What costs cookies*: lounge queue, upload + queue, skip someone else's track, "Skip your own track: free", the refund lines, the wardrobe shop summary ("the number of visible priced items (hidden items left out, VIS-06) and the lowest to highest price, 'unlocks are permanent and final', with a link to the character picker (My Portal → Profile, POR-06)"), "When every music price is 0 the music rows read 'free'; when no wardrobe item is priced the row says 'All wardrobe items are free'".
- PTS-13 *Fair play*: the PTS-10 line, "Cookies cannot be bought, sold or given away from your balance", and the OQ-188 browser-cookie note.
- PTS-13 *Fresh values*: "Values are read when the page opens (no-store ...); an Admin change shows on the next open."
- PTS-13 *UI* and *Tests*: copy in "a new `src/ui/copy/cookie-rules.ts` (D36), including the singular/plural rule of PTS-11", "Keyboard-operable, headings for each section, screen-reader labelled; works at 390 px per OQ-210", and unit tests for "the pure function that turns public settings, open-mission count and item prices into rows".
- OQ-210: "one column; three sections ... the label and its detail line on the left and the amount right-aligned on one line ('+5 cookies', 'free'); detail lines wrap, amounts never wrap; no table and no horizontal scroll; links are full 44 px touch targets."
- Ticket scope: "A test that pins the exact key set of the public settings projection (`toPublicSettings`)".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An active member of any tier with points on opens `/missions/rules` and sees only the rules that are on, with correct amounts, cutoff (UTC+7) and prices (0 shown as free). | `cookie-rules-rows.test.ts` cases "each auto rule on/off", "no auto rule on", "early alone / both on", "cutoff 540 → 09:00, 0 → 00:00, 1425 → 23:45", "price 0 → free", "kudos budget 0 hides Send a cookie"; `CookieRulesView.test.tsx` "renders only the rows it is given". Manual: `pnpm dev`, open `/missions/rules` as a User-tier member, toggle rules on Configurations → Cookies, reload. |
| 2 | Refund wording matches the refund rules that run (PTS-12, D183, SIM-196.1). | `cookie-rules-rows.test.ts` "refund lines match the running rules" asserts the exact five strings when queue price > 0 and the derived on/off cases; reviewer compares them with `src/lib/music/lounge.ts:21-24` (`refundAmount`), `:70-93` (`refundsOf`, `exitRefunds`), `:163-175` (`dropRefund`) and the skip refund in `src/server/music/lounge-skip.db.test.ts:163-214`. |
| 3 | Grant limits never render; the public settings key set is pinned by a test. | `src/lib/points/history.test.ts` › "toPublicSettings exposes exactly the 16 public keys" (literal list); `points-member-api.test.ts` › "publicSettings drops unknown and grant-limit keys"; `cookie-rules-rows.test.ts` › "no grant limit in the output" (feeds a settings object carrying `managerGrantCap: 777` etc. through the reader + builder and asserts `777` is absent from `JSON.stringify(rows)`). |
| 4 | While points are off the page is not shown (URL falls back as the Cookies tab). | `CookieRulesView.test.tsx` › "gate off: h1 and the off card only, no rules"; `cookie-rules-rows.test.ts` › "enabled false → null". Manual: turn points off, open `/missions/rules`: only the "Cookies are turned off" card. |
| 5 | One column at 390 px, amounts right-aligned and never wrap, no horizontal scroll; headings per section, keyboard-operable, screen-reader labelled. | `CookieRulesView.test.tsx` › "one h1 and three h2, each list labelled", "amount span has shrink-0 whitespace-nowrap text-right", "links have descriptive text and min-h-11", "no <table>". Manual at 390 px in devtools (see Ming verification only if not done by reviewer; it is a local run, so the reviewer does it). |

## Ming verification after merge
None. (Everything is checkable in a local `pnpm dev` run. Ming reviews the copy in the PR, including the flagged spec-vs-code wording below.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/(app)/missions/rules/page.tsx` | New: `import { CookieRulesPage } from "@/ui"; export default function Page() { return <CookieRulesPage />; }` (same shape as `src/app/(app)/missions/ranking/page.tsx:1-5`). | OQ-209 route. | No |
| `src/ui/points/CookieRulesPage.tsx` | New client container: `useApiFetch`, `createPointsMemberApi`, `createMissionsApi`, `createWardrobeApi`, `usePointsGate`, `useLoaded`; one load fn running the three reads in parallel; calls `gate.markOff()` on `enabled === false` or a `points_off` code. | Ticket: container. | No |
| `src/ui/points/CookieRulesView.tsx` | New pure view (gate, status, rules, errorCode, onRetry). | Ticket: view; criteria 4, 5. | No |
| `src/ui/points/CookieRulesView.test.tsx` | New render tests (`renderToStaticMarkup`, like `RankingView.test.tsx`). | R5; criteria 3-5. | No |
| `src/ui/points/cookie-rules-rows.ts` | New pure builder `buildCookieRules(settings, missions, items)`. | Ticket: "A pure row builder (settings + missions + items → rows)". | No |
| `src/ui/points/cookie-rules-rows.test.ts` | New unit tests. | R5; spec PTS-13 *Tests*. | No |
| `src/ui/points/points-member-api.ts` | Add `readPublicSettings` (exported) and a new method `publicSettings()`; `settings()` and `readSettings` (lines 55-60, 164) unchanged. | Ticket: "stricter browser reader"; must not tighten the gate / lounge reader. | No |
| `src/ui/points/points-member-api.test.ts` | Add tests for `readPublicSettings` / `publicSettings()`. | R5. | No |
| `src/ui/points/RankingLink.tsx` | Add one line `export const RULES_PATH = "/missions/rules";` next to `RANKING_PATH` (line 4). No link component. | Brief: may export `RULES_PATH` for SIM-200; the view uses nothing from it. | No |
| `src/ui/copy/cookie-rules.ts` | New copy module (`cookieRulesCopy`). | D36; PTS-13 *UI*. | No |
| `src/ui/copy/cookie-rules.test.ts` | New: singular/plural and "free" wording of the copy functions. | PTS-13 *Tests* "singular and plural". | No |
| `src/ui/index.ts` | Add `export { CookieRulesPage } from "./points/CookieRulesPage";` beside line 50. | Pages import from `@/ui` (R1). | No |
| `src/lib/points/history.test.ts` | Add the literal pinned-key test in `describe("toPublicSettings")` (after line 67); keep the existing two tests. | Ticket scope + criterion 3. | No |

No other file. In particular: no change to `src/app/api/**`, `src/server/**`, `src/lib/points/history.ts`, `AppShellView.tsx`, `PointsTabView.tsx` or the Missions view (SIM-200).

## Data model / migration
None.

## API contract
None (no endpoint change). Reads used, all `tier: "user"`, all no-store and org-scoped by the token:
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/settings` | — | `toPublicSettings(s)` (16 keys), always 200 (`src/app/api/points/settings/route.ts:11-20`) | 200, 401/403 (wrapper), 503 | user |
| GET | `/api/missions?limit=20` | via `createMissionsApi(apiFetch).open()` (`src/ui/missions/missions-api.ts:203`, `MISSIONS_PAGE_SIZE = 20` at line 18) | `{items, nextCursor, waiting}` | 200, 409/422 `points_off`, 401/403, 503 | user |
| GET | `/api/wardrobe-items` | via `createWardrobeApi(apiFetch).load()` (`src/ui/characters/wardrobe-api.ts:36-43`) | `{items: Record<slot, WardrobeItemDto[]>}`, includes hidden items (`hidden: boolean`, `price: number \| null`, `src/lib/wardrobe/types.ts:32-45`) | 200, 401/403, 503 | user |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/history.test.ts` › "toPublicSettings exposes exactly the 16 public keys" | `Object.keys(toPublicSettings(POINTS_DEFAULTS)).sort()` equals a hard-coded sorted literal: `checkinCutoffMinutes, checkinEarlyOn, checkinEarlyPoints, checkinOn, checkinPoints, deviceReturnOnTimeOn, deviceReturnOnTimePoints, enabled, kudosPairLimit, kudosPoints, kudosWeeklyBudget, musicQueuePrice, musicSkipPrice, musicUploadPrice, profileCompleteOn, profileCompletePoints`. Assertion message: "A new PointsSettings key is public only by a deliberate decision (PTS-02, OQ-207): update this list on purpose." Also asserts none of `managerGrantCap`, `managerMonthlyBudget`, `adminGrantCap`. |
| `points-member-api.test.ts` › "publicSettings: valid body → the 16 keys only" | Extras (including `managerGrantCap`, `foo`) are dropped; the returned object has exactly the 16 keys. |
| `points-member-api.test.ts` › "publicSettings: rejects a bad body" (table) | Missing key; boolean as string; non-integer points; points 1001; cutoff 541 (not a 15-min step), -15, 1440; price -1 / 1001; `kudosWeeklyBudget` 51; `kudosPairLimit` 0 → `{ok:false, code:"internal"}`. |
| `points-member-api.test.ts` › "settings() is unchanged (still accepts a body with only enabled + prices)" | Guard that the gate reader was not tightened. |
| `cookie-rules-rows.test.ts` › "enabled false → null" | Points-off case: no rows. |
| `cookie-rules-rows.test.ts` › "each auto rule on/off" (4 cases) | OQ-206: rule off → row absent; on → row with `signedCookies(points)`. |
| `cookie-rules-rows.test.ts` › "early alone: no 'on top of' line; both on: 'on top of the first check-in'" | `presence.ts` combination (see Approach 2). |
| `cookie-rules-rows.test.ts` › "cutoff formatting" | 540 → "09:00", 0 → "00:00", 1425 → "23:45", label reads "before HH:MM (UTC+7)". |
| `cookie-rules-rows.test.ts` › "no auto rule on → earnEmpty true, Send a cookie, Missions and Grants still listed" | PTS-13 empty case. |
| `cookie-rules-rows.test.ts` › "Send a cookie hidden when kudosWeeklyBudget is 0 or kudosPoints is 0" | Assumption A2. |
| `cookie-rules-rows.test.ts` › "Send a cookie limits: singular/plural" | budget 1 → "1 cookie per week", 3 → "3 cookies"; pair limit 1 / 2. |
| `cookie-rules-rows.test.ts` › "missions count" | `{count:0,more:false}` → "No open missions right now"; 1 → "1 open mission"; 7 → "7 open missions"; `{count:20,more:true}` → "More than 20 open missions"; `null` → no count line, link still present. |
| `cookie-rules-rows.test.ts` › "price 0 → free" | Each music price 0 → `{kind:"free"}`; upload row = upload + queue, 0 + 0 → free; "Skip your own track" always free. |
| `cookie-rules-rows.test.ts` › "refund lines match the running rules" | Queue price > 0: the four queue/restart lines in order; upload price > 0 adds the upload line; queue price 0 and upload 0 → no refund lines; queue 0 and upload > 0 → upload line only. |
| `cookie-rules-rows.test.ts` › "wardrobe summary" | Hidden items left out (also a hidden priced item); `price: null` and `0` not counted; min = max → single price; 1 item → "1 priced item"; none priced → "All wardrobe items are free" + `free`; `null` (read failed) → no count, link still present. |
| `cookie-rules-rows.test.ts` › "no grant limit in the output" | Criterion 3 (see table above). |
| `cookie-rules.test.ts` › "count and range wording" | `openMissions(0/1/2)`, `pricedItems(1/2)`, `priceRange(5,5)` = "5 cookies", `priceRange(1,1000)` = "1–1,000 cookies", `free`. |
| `CookieRulesView.test.tsx` › "gate off: h1 and the off card only, no rules" | Criterion 4. |
| `CookieRulesView.test.tsx` › "gate unknown or loading: skeleton with aria-busy" | Loading state. |
| `CookieRulesView.test.tsx` › "error: role=alert and a retry button" | Settings read failure. |
| `CookieRulesView.test.tsx` › "one h1 and three h2, each list labelled by its h2" | Criterion 5 (`aria-labelledby` ids). |
| `CookieRulesView.test.tsx` › "amount cell is right-aligned and never wraps; no table" | Classes `shrink-0 whitespace-nowrap text-right` on the amount span; no `<table`. |
| `CookieRulesView.test.tsx` › "links: /missions and the profile tab, descriptive text, 44 px" | `href="/missions"`, `href` = `portalTabHref("/portal","profile")`, class `min-h-11`. |
| `CookieRulesView.test.tsx` › "fair play lines" | Contains `pointsCopy.tab.notEvaluated`, the bought/sold line, `pointsCopy.tab.browserNote`. |

## Approach
1. **Strict reader** (`points-member-api.ts`). Add `PUBLIC_SETTINGS_KEYS` (the 16 keys, typed `readonly (keyof PointsPublicSettings)[]`) and `export function readPublicSettings(b: unknown): PointsPublicSettings | undefined`:
   - booleans: `enabled`, `checkinOn`, `checkinEarlyOn`, `deviceReturnOnTimeOn`, `profileCompleteOn`;
   - integers `0..POINTS_VALUE_MAX`: the four rule points and `kudosPoints` (0 allowed so a stray 0 is shown as "hidden", not an error page);
   - `checkinCutoffMinutes`: `minutesToTime(n) !== null` (imports from `./points-state`; that enforces 0..1425 in 15-minute steps, matching `src/lib/validate/points.ts:101-106`);
   - `kudosWeeklyBudget` integer `0..KUDOS_WEEKLY_BUDGET_MAX`; `kudosPairLimit` integer `KUDOS_PAIR_LIMIT_MIN..KUDOS_PAIR_LIMIT_MAX`;
   - prices via the existing `isPrice` (line 55).
   - Returns a **new object with only the 16 keys** (extras such as a leaked `managerGrantCap` never reach the page).
   - New method `publicSettings: () => call("/api/points/settings", readPublicSettings)`. Leave `settings()` and `readSettings` as they are (the gate and lounge use them; the gate fails closed on a reader mismatch).
2. **Row builder** (`cookie-rules-rows.ts`, pure; imports only `@/lib/...`, `../copy/*`, `./points-state`). Signature:
   `buildCookieRules(s: PointsPublicSettings, missions: { count: number; more: boolean } | null, items: readonly { price: number | null; hidden: boolean }[] | null): CookieRules | null`
   with `CookieRules = { earn: RuleRow[]; earnEmpty: boolean; costs: RuleRow[]; refunds: string[]; fairPlay: string[] }` and `RuleRow = { key: string; label: string; details: string[]; amount: { kind: "reward"; n: number } | { kind: "price"; n: number } | { kind: "range"; min: number; max: number } | { kind: "free" } | null; link?: { href: string; label: string } }`. Returns `null` when `!s.enabled`.
   - Earn, in this order (only when on and points > 0):
     - `checkin` (`checkinOn`): "Your first check-in of the day", detail "Once per work day (UTC+7).", reward `checkinPoints`.
     - `checkin_early` (`checkinEarlyOn`): `First check-in of the day before ${minutesToTime(cutoff)} (UTC+7)`, details: "On top of the first check-in reward." only when `checkinOn` is also on, then "Counts on the honour system." Code fact: `src/server/presence/presence.ts:225-232` and `:317-328` call `grantAuto("checkin")` and `grantAuto("checkin_early")` independently on the first check-in row of the work date, early only when strictly before the cutoff; `pointsCopy` line 33 already says "Paid even when the First check-in rule is off."
     - `device_return` (`deviceReturnOnTimeOn`): "An Admin confirms your device return on or before its expiry date", details "An approved extension counts.", "Devices with no expiry date do not count."
     - `profile` (`profileCompleteOn`): "Complete your profile", details "Change your display name, add a profile photo and save your character.", "One time only."
     - `earnEmpty` = none of the four is listed; the view then shows "No automatic rules are on right now." first in the section.
     - `kudos` (when `kudosWeeklyBudget > 0 && kudosPoints > 0`): "A colleague sends you a cookie", reward `kudosPoints`, details `You can send ${cookies(budget)} per week (Monday to Sunday).`, `The same two people can exchange at most ${cookies(pair)} per month.`, "Sending costs you nothing." (week/month windows: `src/lib/points/kudos.ts:16-31`).
     - `missions`: "Do a mission and a Manager approves it", details "The reward is set per mission." + the count line (absent when `missions` is null), amount `null`, link `{ href: "/missions", label: "See open missions" }`.
     - `grants`: "A Manager or Admin can give you cookies for help, with a reason", amount `null`, no link, no limits.
   - Costs: `queue` "Add a track to the lounge queue" (`price`/`free`); `upload` "Upload an MP3 and queue it", amount upload + queue, detail `Upload ${…} + queue ${…}` only when the sum > 0; `skip` "Skip someone else's playing track"; `skip_own` "Skip your own track" always `free`; `shop` "Unlock wardrobe items": flatten nothing (the container passes a flat list), drop `hidden`, keep `price !== null && price > 0`; amount `range(min,max)` or `free` when none; details count line (`pricedItems(n)` or "All wardrobe items are free."), "Unlocks are permanent and final."; link `{ href: portalTabHref("/portal","profile"), label: "Open the character picker" }`. Items `null` → amount null, only the permanent line + link.
   - Refund lines (see Assumption A1 for wording and conditions).
   - Fair play: `[pointsCopy.tab.notEvaluated, cookieRulesCopy.fairPlay.noTrade, pointsCopy.tab.browserNote]` (reuse, do not retype; `src/ui/copy/points.ts:94-95`).
3. **Copy** (`src/ui/copy/cookie-rules.ts`): every string above, plus `title: "Cookie rules"`, `intro: "What earns and costs cookies in your organization right now."`, section titles "How to earn cookies", "What costs cookies", "Fair play", `noAutoRules`, `off: { title: "Cookies are turned off", body: "Cookie rules are available while cookies are turned on for your organization." }`, `retry: "Try again"`, `rewardLabel: "Reward:"`, `priceLabel: "Price:"` (sr-only prefixes). Amount functions use `cookies` / `signedCookies` / `cookieWord` / `cookieNumber` from `./cookies` (no hard-coded "cookies" after a number); `free: "free"`; `priceRange(min,max)` = `cookies(min)` when equal, else `${cookieNumber(min)}–${cookieNumber(max)} ${cookieWord(max)}`.
4. **View** (`CookieRulesView.tsx`), mirroring `RankingView.tsx:26-130`: root `div.page-content flex flex-col gap-4` with `aria-busy` while loading; `h1.text-display`; `gate === "off"` → h1 + off Card only; `unknown`/loading → `Card h-48 animate-pulse`; error → `role="alert"` + retry `Button`. Ready: intro `p.text-caption`, then three `<section aria-labelledby>` Cards (`p-4`), each `h2.text-subtitle` with an id and a `<ul aria-labelledby>`; rows `<li class="flex min-w-0 items-start gap-3">`, left `div.min-w-0 flex-1` (label `text-label`, details `text-caption text-text-secondary`, optional `next/link` with `inline-flex min-h-11 items-center` and the kit's focus classes), right `span.inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-right font-mono text-label` with `<span class="sr-only">Reward:/Price:</span>` and `CookieIcon` (aria-hidden, as in `RankingView.tsx:108`) — no icon for `free`. Refund lines as a `<ul>` of `text-caption` under the music rows inside section 2. No `<table>`.
5. **Container** (`CookieRulesPage.tsx`): `load = () => Promise.all([api.publicSettings(), missionsApi.open(), wardrobeApi.load()])` mapped to one `CharactersResult`-shaped result: settings failure → `{ok:false, code}`; missions `ok` → `{count: items.length, more: nextCursor !== null}`, `points_off` → markOff, other failure → `null`; wardrobe `ok` → `Object.values(items).flat()`, failure → `null`. `useEffect`: `markOff()` when settings `enabled === false` or a `points_off` code (as `RankingPage.tsx:22-26`). Gate state passed through from `usePointsGate()`; the builder runs in `useMemo` on ready data. No tier or membership check (super-admin grant may open read-only; the reads are `tier: "user"`).
6. **Wiring**: route file, `src/ui/index.ts` export, `RULES_PATH` in `RankingLink.tsx`.
7. **Pinned key test** in `history.test.ts`.
8. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Manual at 390 px in `pnpm dev`: rules on/off, all prices 0, no priced item, points off; also check the Missions nav item highlights on `/missions/rules` (prefix match; report only, no fix here).

CLAUDE.md rules: **R1** page → `@/ui` only; ui files import `@/lib` and `../` ui only, no `@/server` (`pnpm check:layers`). **R6/R7** unchanged: no server change, all reads token-scoped, no writes. **R3** nothing new. **R4** only the listed files. **R5** tests above. **D36** copy in `src/ui/copy/cookie-rules.ts`. **R2** no migration.

## Specialist input used
- frontend-developer: adopted the separate `publicSettings()` strict reader leaving `settings()` alone; `minutesToTime` for the cutoff; builder in `src/ui/points/`; `readPublicSettings` exported for tests; page-1 missions read with `nextCursor`; flatten wardrobe slots, drop hidden, `price !== null && > 0`; render tests via `renderToStaticMarkup`; refund wording derived from `lounge.ts` (adapted, A1); literal pinned key list; ranking-page off pattern. Rejected: "number only when not truncated, otherwise no count" (A3 shows "More than 20").
- ux-architect: adopted page structure, section titles, row anatomy, 390 px classes, sr-only prefixes, `aria-labelledby`, reuse of `pointsCopy.tab.*`, degrade-per-row on missions/wardrobe failure, error card on settings failure. Rejected: cutoff "1439 → 23:59" (code allows only 15-minute steps up to 1425, `points-state.ts:71-78`); "kudosPoints = 0 is the only off signal" (wrong: `kudosPoints` is validated 1..1000, `src/lib/validate/points.ts:49-57,92-97`; the real off signal is `kudosWeeklyBudget = 0`, see A2); "Music in the lounge is free." extra line (not in spec; spec says the rows read "free"); restart line reused from `musicCopy` (use the spec wording instead); "cut short while playing" refund line as written (replaced by the code-exact line, A1); separate em-dash amount slot for missions (amount `null`, slot omitted, A9).

## Assumptions
- **A1 Refund wording (follows the code after SIM-196.1; flag in the PR as a spec difference).** Code: `refundAmount` = 0 when nothing was paid, `ceil(paid/2)` when the item was playing, else the full `paid` (`src/lib/music/lounge.ts:21-24`); Admin remove, track hidden/deleted, room disabled/unmarked use `exitRefunds`/`dropRefund` with the playing head at half (`:79-93`, `:163-175`); day end gives half to the item playing at midnight and full to the rest (`:70-77`); a skip refunds `ceil(paid/2)` to the owner (`lounge-skip.db.test.ts:163-214`); refunds use what was paid, not today's price (D183). PTS-13 lines 2531-2533 say only "removed before it plays ... you get the queue price back". Lines, shown when `musicQueuePrice > 0`:
  1. "If your track is skipped, you get back half of what you paid to queue it, rounded up."
  2. "If your track is removed before it plays (by an Admin, the track removed, the room closed, or the day ends), you get back all you paid to queue it."
  3. "If it is removed or the day ends while it plays, you get back half of what you paid to queue it, rounded up." (code-only line, flag)
  4. "A server restart clears the queue without a refund." (spec wording)
  
  and, when `musicUploadPrice > 0`: 5. "The upload price is not refunded." Not stated on the page: no refund for a deactivated member (D183; a deactivated member cannot open the page), the upload-failure queue refund, and the SIM-196.1 open items A1/A2 (uploader's own item, `removeFromLounge` alignment) — the lines above stay true either way.
- **A2 Send a cookie "off".** Default per the brief: `kudosPoints = 0` hides the row (defensive; the validator never stores 0). Code fact added: `kudosWeeklyBudget = 0` means nobody can send (`src/lib/points/kudos.ts:53-55`, budget allowed 0..50 by `validate/points.ts:107`), so the row is also hidden then. Flag in the PR.
- **A3 Missions count when truncated.** One read of page 1 (`MISSIONS_PAGE_SIZE = 20`, no new API method). `nextCursor === null` → exact count ("No open missions right now", "1 open mission", "N open missions"); `nextCursor` set → "More than 20 open missions" (uses `items.length`). The count is what `GET /api/missions` lists for the caller.
- **A4 Owned hidden items are not counted.** The shop summary counts visible priced items only, whether or not the member owns them (it describes the shop, not the member; VIS-06 "hidden items left out"). Owned visible items are counted. No `ownedItems()` call.
- **A5 No link back to My Portal → Cookies history.** D185 says "history stays reachable through My Portal → Cookies" (the portal nav), and the ticket does not list such a link; SIM-200 owns entry/navigation links. Candidate follow-up if Ming wants it.
- **A6 Points-off fallback** follows the sibling route `/missions/ranking` (`RankingView.tsx:32-42`): h1 + "Cookies are turned off" card, no rules, no redirect. The Cookies tab itself falls back to the default portal tab (`portal-state.ts:19-37`); a route has no default tab to fall back to, so the in-page off card is the closest match. Flag in the PR.
- **A7 Rule points of 0** (not storable today; validator min 1) are treated as off and not listed, consistent with OQ-206.
- **A8 Second settings read** (gate + page) accepted per the ticket. A strict-reader failure (e.g. an older server image during a rolling deploy) shows the error card with retry, not "off".
- **A9** Missions and Grants rows have no amount (slot omitted). Shop row amount is the price range (or "free").
- **A10** Copy strings follow spec wording where the spec gives it; small grammar edits ("you get back all you paid") are deliberate to match A1.
- **Hotspots:** no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. SIM-200 (BACKLOG, depends on this ticket) will touch `src/ui/points/RankingLink.tsx` and `src/ui/copy/`; it should build on this branch after merge.

## Blocking questions
None.

## Split proposal
None (estimate ~350 lines of product code and ~350 of tests; one cycle).
