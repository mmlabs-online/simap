Status: READY

# Plan — SIM-098.2: Dashboard seat-usage trend chart for Manager+

## Scope summary
Spec `docs/spec-v1.md` DSH-03 (lines 1204-1219), the UI half (the API is SIM-098):
- "Manager and Admin see a seat-usage history on the Dashboard. Users never see it: the UI does not show it and the
  API refuses them (auth wrapper, SYS-01)." (line 1205-1206)
- "A line chart per day of assigned seats and total seats, org-wide and per room, with ranges of 30, 90 and 365
  days (UTC+7 days, D35)." (line 1207-1208)
- "History starts at the org's first audit row; days before it show no data." (line 1218)
- "Seats of a disabled room (ROO-03) do not count in the history on the days the room is disabled" (line 1215, D124).

Decisions: D123 ("Line chart per day of assigned seats / total seats, org-wide and per room, ranges 30 / 90 / 365
days"), D124 (disabled rooms not counted), D35 (UTC+7 display), D36 (copy in copy files), D78 (presence never used for
reporting; this ticket reads only the SIM-098 endpoint).

Ticket scope (ticket.md lines 25-27): "A line chart on the Dashboard (Manager+ only): assigned seats and total seats per
day; range 30/90/365; org-wide with a room picker. Plain SVG, no chart library (stack unchanged). Copy in
`src/ui/copy/dashboard.ts`." / "'No data before <date>' for days before the first audit row; accessible summary text."
Ticket test plan: "Unit: scale/path helpers." / "Browser: Dashboard as Manager and as User."
Out of scope: exports, presence-based charts (D78); a hover/keyboard tooltip (follow-up, Q2).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Manager and Admin see a "Seat usage" card on the Dashboard, placed after the stat tiles and the deactivated-holders warning and before the "Rooms" heading; Users (and a not-yet-loaded session) do not, and no `/api/dashboard/seat-history` request is made for them (the card component, the only caller of the hook, is not mounted). | `SeatUsageCard.test.ts` › "canViewSeatUsage: user/null false, manager/admin true"; `DashboardView.test.tsx` › "seat usage slot renders between holders and Rooms", "no slot → no seat-usage heading", "slot not rendered while loading/error"; code read of `DashboardPage.tsx` (slot built only when `canViewSeatUsage(session)` and `data` are truthy). |
| 2 | The card requests `GET /api/dashboard/seat-history?range=<r>` (org) or `…?range=<r>&room=<uuid>` (room) through `apiFetch`; default range 30, default "All rooms". | `seat-history-api.test.ts` › "org query", "room query", "GET method". |
| 3 | Switching range (30 / 90 / 365) or room refetches with the new query; while refetching, the previous chart stays visible with `aria-busy="true"`; a slower older response never overwrites a newer one. | `useSeatUsage.test.ts` › "stale response is dropped", "startState keeps ready data as refreshing", "startState from error/loading is loading"; `SeatUsageView.test.tsx` › "range buttons are aria-pressed per value", "refreshing sets aria-busy and keeps the chart". |
| 4 | Values match the API: the chart paths are built from `days[i].assigned` / `days[i].total` only, and the `<details>` table lists every day of the response with exactly those numbers (newest first), occupancy as `occupancyPercent(assigned, total)`, "No data" for null days and "Disabled" for `disabled: true` days. | `seat-usage-chart.test.ts` › path tests; `SeatUsageView.test.tsx` › "table rows equal the DTO values", "null day shows No data, not 0", "disabled day shows Disabled". |
| 5 | Days with `total`/`assigned` null, and room-scope days with `disabled: true`, are gaps: the line is split there and never drawn to 0. When the range starts with no-data days and later days have data, the text "No data before <d MMM yyyy>" is shown (date = first day with data in the range). | `seat-usage-chart.test.ts` › "seriesPath splits at null and disabled days", "isolated data day is a zero-length subpath", "noDataBefore". `SeatUsageView.test.tsx` › "No data before text". |
| 6 | Empty states instead of the chart: every day null → "No seat history yet."; every data day has `total === 0` (or is disabled) → "No seats in this range." | `seat-usage-chart.test.ts` › "emptyKind"; `SeatUsageView.test.tsx` › "empty states". |
| 7 | Loading (first load) shows an `aria-busy` skeleton inside the card; an error shows `role="alert"` with `apiErrorMessage(code)` and a "Try again" button inside the card; the range and room controls stay usable; the tiles are unaffected. | `SeatUsageView.test.tsx` › "loading skeleton", "error: alert + retry + controls still rendered". |
| 8 | A text summary is always shown with the chart (not colour alone): range, scope, latest values with occupancy, peak assigned and the day, plus the disabled-day count in room scope. The two series differ by stroke style (assigned solid, total dashed) and by colour, and the legend is HTML text with matching swatches. The `svg` has `role="img"`, an `aria-label`, and `aria-describedby` pointing at the summary. | `seat-usage-chart.test.ts` › "summarizeSeatUsage"; `SeatUsageView.test.tsx` › "summary text", "legend labels", "svg role/aria-describedby", "dashed total, solid assigned". |
| 9 | Readable at 390 px and in dark mode: tokens only (`stroke-info`, `stroke-text-secondary`, `stroke-divider`, `fill-divider`, `text-text-secondary`, no hex, no palette classes); all text (axis labels, legend, summary) is HTML at `text-caption` (12 px) or larger, never scaled SVG text; strokes use `vector-effect="non-scaling-stroke"`. | `screen-tokens.test.ts` (new files added to `MIGRATED`); `SeatUsageView.test.tsx` › "no <text> element in the svg", "no # colour"; manual browser check at 390 px light/dark as Manager and User recorded in impl-log (screenshots if the environment allows). |
| 10 | The room picker lists `DashboardDto.rooms` (counted rooms, as the room cards) with "All rooms" first; when `roomsTruncated`, a note "The list shows N of M rooms." is shown under it. | `SeatUsageView.test.tsx` › "room options from rooms, All rooms first", "truncated note". |
| 11 | No new dependency, no server/route/migration change; R1 layers hold. | `git diff --stat` (no `package.json`, `pnpm-lock.yaml`, `src/server`, `src/app/api`, `db/`); `pnpm check:layers`. |

## Ming verification after merge
- Open the Dashboard as a Manager (or Admin) on a phone-width window (390 px) in light and dark mode: the card is
  readable, the lines are distinguishable, switching 30/90/365 and a room updates it. Optional: compare the last point
  with the "Seats" and "Occupied seats" tiles (org scope; equal per SIM-098 AC7).
- Open the Dashboard as a User: no "Seat usage" card.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/dashboard/seat-usage-chart.ts` | create | Pure helpers (no React, no I/O): `CHART`, `niceTicks`, `xAt`, `yAt`, `seriesPath`, `xTickIndices`, `noDataBefore`, `emptyKind`, `summarizeSeatUsage`, `hasData`. Imports types only from `@/lib/dashboard/seat-history` (SIM-098). | no |
| `src/lib/dashboard/seat-usage-chart.test.ts` | create | Unit tests (ticket test plan "scale/path helpers"; R5). | no |
| `src/ui/dashboard/dashboard-api.ts` | modify (L8: `async function errorCode` → `export async function errorCode`) | Reuse the error-body parser in the new client instead of copying it. | no |
| `src/ui/dashboard/seat-history-api.ts` | create | `createSeatHistoryApi(fetcher).get({ range, roomId })` → `DashboardResult<SeatHistoryDto>`; never throws; same ApiAccessError mapping as `dashboard-api.ts:24-29`; shape guard. | no |
| `src/ui/dashboard/seat-history-api.test.ts` | create | Client tests (pattern of `dashboard-api.test.ts`). | no |
| `src/ui/dashboard/useSeatUsage.ts` | create | Hook `useSeatUsage(api, range, roomId)` plus exported pure `createLatestGate`, `startState`, `resultState` (hook tests in this repo test extracted pure functions, e.g. `useAiSetting.test.ts`, `useCrossOrgTotal.test.ts`; there is no DOM test library). | no |
| `src/ui/dashboard/useSeatUsage.test.ts` | create | Stale-response drop and state transitions. | no |
| `src/ui/dashboard/SeatUsageChart.tsx` | create | Pure chart for one ready `SeatHistoryDto`: legend, SVG plot, HTML axis labels, "No data before", summary, `<details>` table. | no |
| `src/ui/dashboard/SeatUsageView.tsx` | create | Pure card: heading, range `SegmentedFilter`, room `<select>`, truncated note, loading/error/empty/ready states; renders `SeatUsageChart`. | no |
| `src/ui/dashboard/SeatUsageView.test.tsx` | create | Render tests with `renderToStaticMarkup` (pattern of `DashboardView.test.tsx`). | no |
| `src/ui/dashboard/SeatUsageCard.tsx` | create | Container: `useApiFetch` → `createSeatHistoryApi` (useMemo), owns `range` (30) and `roomId` (null) state, calls `useSeatUsage`, renders `SeatUsageView`. Exports `canViewSeatUsage(session)`. | no |
| `src/ui/dashboard/SeatUsageCard.test.ts` | create | Gate test for `canViewSeatUsage`. | no |
| `src/ui/dashboard/DashboardView.tsx` | modify (props L18-28, destructure L85-95, ready block between L146 and L148) | New optional `seatUsage?: ReactNode` slot rendered after `HoldersWarning`, before the "Rooms" heading; the view stays pure. | no |
| `src/ui/dashboard/DashboardView.test.tsx` | modify (append cases) | Slot position and absence. | no |
| `src/ui/dashboard/DashboardPage.tsx` | modify (L20-22 and the `<DashboardView>` props L45-55) | Builds the slot only for Manager+ with loaded data: `seatUsage={canViewSeatUsage(session) && data ? <SeatUsageCard rooms={data.rooms} roomsTruncated={data.roomsTruncated} totalRooms={data.totals.rooms} /> : undefined}`. | no |
| `src/ui/copy/dashboard.ts` | modify (add a `usage` block) | D36 copy. | no |
| `src/ui/screen-tokens.test.ts` | modify (append 3 paths to `MIGRATED`, after L62) | Token guard covers the new UI files (`SeatUsageCard.tsx`, `SeatUsageView.tsx`, `SeatUsageChart.tsx`). | no |

No High path is touched. Not touched: `package.json`, lockfile, `src/server/**`, `src/app/api/**`, `db/**`,
`docs/spec-v1.md` (DSH-03 checkboxes are not ticked by ticket PRs in this repo; spec boxes stay as they are).

## Data model / migration
None.

## API contract
None changed. Consumed (SIM-098, not yet merged):
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/dashboard/seat-history` | `range` = `30`\|`90`\|`365` (required); `room` = room uuid (optional) | `SeatHistoryDto` from `src/lib/dashboard/seat-history.ts` | 200; 400 `invalid_request`; 401/403 from `withAuth`; 404 `not_found`; 503 `unavailable` | Manager+ |

Types are imported, never redeclared: `SEAT_HISTORY_RANGES`, `SeatHistoryRange`, `SeatHistoryDay`, `SeatHistoryDto`
(`import type` where possible; `SEAT_HISTORY_RANGES` is a value import from a pure lib file, allowed for ui/lib).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `seat-usage-chart.test.ts` › niceTicks: 0 → `[0, 1]`; 1 → `[0, 1]`; 7 → `[0, 2, 4, 6, 8]`; 52 → `[0, 20, 40, 60]`; 84 → `[0, 50, 100]` (step 20 would give 6 ticks); 1000 → `[0, 500, 1000]`; integer steps only (step ≥ 1) | AC9 (y axis), division-by-zero guard |
| › xAt: index 0 → 0, last → `CHART.w`; n = 1 → `CHART.w / 2`; yAt: 0 → bottom, top tick → 0, never NaN | scale helpers |
| › seriesPath: all data → one `M…L…` subpath of n points; null in the middle → two subpaths, no point at y of 0 for the null day; `disabled: true` day → gap; isolated data day → `M x y L x y`; all null → `""`; no `NaN` in output | AC5 |
| › xTickIndices(30, 5) → `[0, 7, 15, 22, 29]` (rounded, first and last included, unique); n ≤ count → every index | x axis |
| › noDataBefore: first day null and a later day has data → that later day; first day has data → null; all null → null | AC5 |
| › emptyKind: all null → `"no-data"`; every data day total 0 or disabled → `"no-seats"`; otherwise null | AC6 |
| › summarizeSeatUsage: returns `{ first, last, peak, disabledDays }` where first/last are the first/last day with data, peak is the max `assigned` (latest day on ties), disabled days counted; null for all-null | AC8 |
| `seat-history-api.test.ts` › org query: path `/api/dashboard/seat-history?range=30`, method GET; room query: `?range=90&room=<uuid>`; 365 | AC2 |
| › non-ok returns `error.code` (404 `not_found`, 403 `forbidden`, 503 `unavailable`); `ApiAccessError("signed_out")` → `unauthenticated`; thrown fetch → `unavailable` | AC7 |
| › malformed body → `internal`: `{}`, `days` not an array, `days.length !== range`, missing `scope` | contract-drift guard |
| `useSeatUsage.test.ts` › createLatestGate: begin → 1, begin → 2; `isCurrent(1)` false, `isCurrent(2)` true; after `close()` nothing is current | AC3 stale drop |
| › stale response is dropped: two deferred `api.get` calls through the exported `loadSeatUsage(api, query, gate)`; resolve the newer first, then the older; only the newer yields a state, the older yields null | AC3 |
| › startState: from ready → same data, `refreshing: true`; from loading/error → `{ status: "loading", data: null }` | AC3 |
| › resultState: ok → ready, `refreshing: false`; error → `{ status: "error", data: null, errorCode }` | AC7 |
| `SeatUsageView.test.tsx` › heading "Seat usage"; range buttons "30 days / 90 days / 365 days" with `aria-pressed="true"` only on the current one | AC3 |
| › room `<select>` has a visible `<label>`, first option "All rooms" (`value=""`), then one option per room (`C302 · Phòng họp`, diacritics kept), selected = current roomId | AC10 |
| › truncated note shown only when `roomsTruncated` | AC10 |
| › loading: `aria-busy="true"` skeleton, no svg, controls rendered | AC7 |
| › error: `role="alert"` with `apiCopy.errors.not_found`, "Try again" button, controls rendered | AC7 |
| › refreshing: ready data + `refreshing` → chart still rendered inside an `aria-busy="true"` wrapper | AC3 |
| › empty states: all-null DTO → "No seat history yet.", no svg; all-zero DTO → "No seats in this range.", no svg | AC6 |
| › ready: two `<path>`s, assigned with `stroke-info` and no dasharray, total with `stroke-text-secondary` and `stroke-dasharray`; every path has `vector-effect="non-scaling-stroke"`; svg has `role="img"`, `aria-label`, `aria-describedby` = id of the summary `<p>` | AC8, AC9 |
| › no `<text` inside the svg; html contains no `#` + hex colour | AC9 |
| › legend shows "Assigned seats" and "Total seats" as text | AC8 |
| › summary: org 30-day DTO → exact string from `copy.usage.summary(...)` (scope "All rooms", latest "52 of 84 seats assigned (62%)", peak with "12 Dec 2026"); room DTO with 3 disabled days → includes `copy.usage.disabledDays(3)` and the room code/name | AC8 |
| › "No data before 3 Dec 2026" shown for a DTO whose first days are null; absent when day 0 has data | AC5 |
| › table: `<details>` with `<summary>` "Show data as a table", `<caption>`, `th scope="col"` ×4, one row per day newest first; values equal the DTO; null day → "No data" (not "0"); disabled day → "Disabled"; scroll container has `tabindex="0"` and `max-h-` class | AC4 |
| `SeatUsageCard.test.ts` › canViewSeatUsage: null → false, `user` → false, `manager` → true, `admin` → true | AC1 |
| `DashboardView.test.tsx` › seat usage slot renders between the holders warning and the "Rooms" h2 (index order in the html); no slot → no "Seat usage"; slot not rendered when status is loading or error | AC1 |
| `screen-tokens.test.ts` (existing test, extended list) | AC9 |

## Approach
1. **Pure helpers** `src/lib/dashboard/seat-usage-chart.ts` (R1 lib → lib only):
   - `export const CHART = { w: 1000, h: 200 } as const;` the SVG viewBox (`0 0 1000 200`); x spans the full width,
     y has 0 at the bottom and the top tick at the top (a 4-unit inset top and bottom so a line at the max is not
     clipped).
   - `niceTicks(max, maxTicks = 5)`: integer steps from {1, 2, 5} × 10^k, smallest step giving ≤ `maxTicks` ticks
     from 0 to ≥ max; `max ≤ 0` → `[0, 1]`.
   - `xAt(i, n)`, `yAt(v, top)`; `seriesPath(days, key, top)`: walk days, a day is a gap when its value is null or
     `disabled`; each run of data days is one `M … L …` subpath; a one-day run is `M x y L x y` (rendered as a dot by
     `stroke-linecap="round"`). Coordinates rounded to 1 decimal.
   - `xTickIndices(n, count = 5)`; `noDataBefore(days)`; `hasData(day)`; `emptyKind(days)`;
     `summarizeSeatUsage(days)`. Day strings are never passed to `Date` (UTC+7 keys from the API, D35).
2. **Client** `src/ui/dashboard/seat-history-api.ts`: `const SEAT_HISTORY_PATH = "/api/dashboard/seat-history"`;
   query via `URLSearchParams` (`range`, then `room` only when `roomId`); `{ method: "GET" }`; errors as in
   `dashboard-api.ts:21-30` using the exported `errorCode`; guard: `Array.isArray(body.days) && body.days.length ===
   body.range && typeof body.scope === "object"`, else `internal`. Reuse `DashboardResult` from `dashboard-api.ts`.
3. **Hook** `src/ui/dashboard/useSeatUsage.ts` (`"use client"`):
   - `createLatestGate()` → `{ begin(): number; isCurrent(id): boolean; close(): void }` (counter + closed flag,
     same idea as `useDashboard.ts:16-29`).
   - `loadSeatUsage(api, query, gate)` → resolves to the next state or `null` when stale.
   - State `{ status: "loading" | "error" | "ready"; data: SeatHistoryDto | null; errorCode: string | null;
     refreshing: boolean }`; `startState(prev)`, `resultState(result)`.
   - `useSeatUsage(api, range, roomId)`: one gate per mounted hook (`useRef`), closed on unmount; an effect on
     `[api, range, roomId, nonce]` sets `startState` and calls `loadSeatUsage`; `reload` bumps `nonce`. No retry loop
     on `forbidden` (shown as an error; read-only call, so `apiFetch`'s one re-send is harmless, R7 note).
4. **Copy** `src/ui/copy/dashboard.ts`, new `usage` block (English, D36):
   `heading: "Seat usage"`, `rangeLabel: "Range"`, `ranges: { 30: "30 days", 90: "90 days", 365: "365 days" }`,
   `roomLabel: "Room"`, `allRooms: "All rooms"`, `roomOption: (code, name) => \`${code} · ${name}\``,
   `roomsTruncated: (shown, total) => \`The list shows ${shown} of ${total} rooms.\``, `assigned: "Assigned seats"`,
   `total: "Total seats"`, `chartLabel: (range, scope) => \`Seat usage chart, last ${range} days, ${scope}\``,
   `noDataBefore: (date) => \`No data before ${date}\``, `empty: "No seat history yet."`,
   `noSeats: "No seats in this range."`, `loading: "Loading seat usage"`,
   `summary: ({ range, scope, last, lastAssigned, lastTotal, percent, peak, peakDay }) => …` →
   "Last 30 days, All rooms. On 16 Dec 2026, 52 of 84 seats assigned (62%). Peak: 55 assigned on 12 Dec 2026.",
   `disabledDays: (n) => \`The room was disabled on ${n} ${n === 1 ? "day" : "days"}.\``,
   `tableToggle: "Show data as a table"`, `tableCaption: "Seat usage by day"`,
   `columns: { day: "Date", assigned: "Assigned seats", total: "Total seats", rate: "Occupancy" }`,
   `noDataCell: "No data"`, `disabledCell: "Disabled"`. Reuse `dashboardCopy.retry`, `dashboardCopy.percent` and
   `apiErrorMessage`. Dates are formatted with the existing `formatPointsDate` ("9 Dec 2026"), `formatDayMonth`
   ("10 Dec") and `formatMonth` (`day.slice(0, 7)` → "Dec 2026") from `src/ui/points/history-format.ts:9-31` (no
   `Date`, no copy duplication).
5. **Chart** `src/ui/dashboard/SeatUsageChart.tsx` (pure; `useId` for the summary id; `useMemo` on `dto`):
   - Legend (HTML, above): a 24×8 inline `svg aria-hidden` swatch per series (solid `stroke-info`, dashed
     `stroke-text-secondary`) + the label text.
   - Plot: a `relative` wrapper with a left gutter for y labels and a bottom row for x labels. The `svg` has
     `viewBox="0 0 1000 200" preserveAspectRatio="none"`, class `h-48 w-full block`, `role="img"`,
     `aria-label={copy.usage.chartLabel(...)}`, `aria-describedby={summaryId}`. Inside: gridlines per y tick
     (`stroke-divider`, `vector-effect="non-scaling-stroke"`, `strokeWidth 1`); an optional no-data band `<rect>` from
     x 0 to the x of `noDataBefore` (`fill-divider`); total path (`stroke-text-secondary`, `strokeWidth 1.5`,
     `strokeDasharray="6 4"`); assigned path (`stroke-info`, `strokeWidth 2.5`); all paths `fill="none"`,
     `stroke-linecap="round"`, `stroke-linejoin="round"`, non-scaling stroke. No `<text>` elements, no markers, no
     animation.
   - Y labels: HTML `<span>`s (`text-caption text-text-secondary`, `aria-hidden`) absolutely positioned at
     `top: ${(1 - v / top) * 100}%` with `-translate-y-1/2`. X labels: HTML spans at `left: ${i / (n - 1) * 100}%`
     (first left-aligned, last right-aligned, others centred), text `formatDayMonth` for 30/90 and `formatMonth` for
     365. Inline `style` holds only percentages (no colours).
   - Under the plot: the "No data before …" line (when `noDataBefore` is not null), then the summary
     `<p id={summaryId} className="text-label text-text-primary">`, plus `disabledDays` in room scope when > 0.
   - `<details>`: `<summary>` toggle; a `max-h-80 overflow-y-auto` container with `tabIndex={0}` and
     `aria-label={copy.usage.tableCaption}`; `<table>` with `<caption className="sr-only">`, `TABLE_HEAD` /
     `TABLE_CELL` / `TABLE_ROW` from `src/ui/table.ts`, rows newest first.
6. **View** `src/ui/dashboard/SeatUsageView.tsx` (pure), props: `state` (hook state), `range`, `roomId`, `rooms:
   RoomDto[]`, `roomsTruncated`, `totalRooms`, `onRangeChange`, `onRoomChange`, `onRetry`. A `Card` (`flex flex-col
   gap-3 p-4`) with `<h2 className="text-subtitle text-text-primary">`; controls row `flex flex-wrap gap-3`:
   `SegmentedFilter` (`options` with string values "30"/"90"/"365", `ariaLabel={copy.usage.rangeLabel}`), and a
   visible `<label>` + native `<select>` with the classes of `MyDevicesTable.tsx:99` (`value=""` = all rooms).
   States: loading (no data) → `h-48 animate-pulse` block with `aria-busy="true"` and `aria-label={copy.usage.loading}`;
   error → `role="alert"` paragraph + `Button variant="tonal" size="sm"` retry; ready → `emptyKind` text or
   `SeatUsageChart` inside a wrapper with `aria-busy={refreshing}`. Scope name for the summary: "All rooms" or
   `roomOption(scope.roomCode, scope.roomName)` from the DTO (not from the picker).
7. **Container** `src/ui/dashboard/SeatUsageCard.tsx` (`"use client"`): `canViewSeatUsage(session: Session | null)
   = session ? atLeastTier(session.tier, "manager") : false` (UI hint only; the SIM-098 `withAuth` tier `manager`
   enforces; comment says so; `members.tier` is not involved, R6/D127). `SeatUsageCard({ rooms, roomsTruncated,
   totalRooms })` keeps `range` (30) and `roomId` (null) in state and wires `useSeatUsage`.
8. **Mount**: `DashboardView` gets `seatUsage?: ReactNode`, rendered inside the `status === "ready" && data` block
   right after the holders warning (after L146) and before the "Rooms" `h2` (L148). `DashboardPage` sets
   `canExport = canViewSeatUsage(session)` (same expression, one source) and passes the slot only when that is true and
   `data` is non-null. Users never mount `SeatUsageCard`, so its effect never runs and no request is sent.
9. Add the three new `.tsx` files to `MIGRATED` in `src/ui/screen-tokens.test.ts`.
10. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Manual browser
    check (`pnpm dev`, dev token) as Manager and User at 390 px, light and dark; record it in impl-log. A local DB
    with seeded audit rows is needed for real data; if none, record that only the unit/render tests ran.

Rules: R1 (lib helpers pure; ui imports `@/lib/...` and sibling ui only; no `@/server`), R3 (no env), R4 (tooltip,
export, approximate note left out), R5 (unit + render tests), R6/R7 (server side is SIM-098; the UI gate is a hint and
the API 403 is the backstop), D36 (all strings in `dashboard.ts`), D35 (day strings never through `Date`).

## Specialist input used
UX (`consult-ux.md`), adopted:
- placement after `HoldersWarning`, before "Rooms" (Rec. 1); separate hook and api file so tiles never wait (Rec. 1);
- two lines, no area fill, solid `info` assigned vs dashed `text-secondary` total, y from 0 with nice ticks (Rec. 2, 8);
- day strings parsed as strings, labels by range (Rec. 2); no markers for 365 days (no markers at all);
- `SegmentedFilter` for range, native labelled `<select>` for room (findings, Rec. 2); keep old chart with
  `aria-busy` while refetching (Rec. 2);
- HTML axis labels around a `preserveAspectRatio="none"` plot (the "simplest option" in Rec. 2, chosen) with
  non-scaling strokes;
- gaps, never a line to 0; "No data before <date>"; empty state for all-no-data; "no seats" empty text (Rec. 3, 6);
- HTML legend; visible summary built from a helper; `<details>` table with caption, `th scope`, scroll container,
  "No data" cells (Rec. 5, 7); no animation (Rec. 7); tokens only, `screen-tokens.test.ts` (Rec. 8);
- copy keys (Rec. 9) with range labels "365 days" (its own default), `copy.retry`, `apiErrorMessage`.
Rejected or deferred:
- Crosshair tooltip with keyboard and live region (Rec. 4): follow-up (Q2, R4); the summary and table cover access.
- No-data band label inside the plot (Rec. 3): the text sits under the plot instead (a narrow band cannot hold it at
  390 px); the band itself stays.
- "History before <date> is approximate" note (Q3): no (SIM-098 Q5 default no; no date in the DTO).
- `hint` line ("Daily assigned seats…"): skipped, the heading and legend are clear (the consult allows skipping).

Frontend (`consult-frontend.md`), adopted:
- pure lib module + api client + hook with counter guard + pure view + container (§1, §2), conditional mount so Users
  never fetch (§3), `atLeastTier` gate shared with `canExport` (§3);
- `buildScale`/`buildPaths`/`niceTicks`/`summarize`/`noDataBefore` helpers (named here `xAt`/`yAt`/`seriesPath`/…);
- fixed viewBox, no ResizeObserver, no animation, `useMemo` on the DTO (§4); test list (§5).
Adjusted or rejected:
- Own DTO types / `usage-types.ts` and the placeholder `/api/dashboard/usage?roomId=` path: replaced by the SIM-098
  contract and its exported types (no duplication).
- `usageSlot` after the rooms grid (Q5): placed before "Rooms" instead (UX placement, orchestrator default).
- Hidden table skipped above 90 points: replaced by a visible `<details>` table for every range with a scroll box.
- `React.memo` on the chart: not needed (the card re-renders only on its own state).

## Assumptions
1. **SIM-098 is not merged yet** (branch `ticket/SIM-098`, plan `/home/user/wt-SIM-098/work/tickets/SIM-098/plan.md`,
   Status READY). This ticket imports `SEAT_HISTORY_RANGES`, `SeatHistoryRange`, `SeatHistoryDay`, `SeatHistoryDto`
   from `src/lib/dashboard/seat-history.ts` and calls `GET /api/dashboard/seat-history?range=…[&room=…]` exactly as
   that plan defines (API contract lines 85-121). Implementation starts only after SIM-098 is merged into `main` (or
   this branch is rebased onto it); if the merged DTO differs, adapt the import and the client guard only.
2. Room scope `days` carry `disabled: true` with `0/0` (SIM-098 AC5); the UI treats those days as gaps and labels them
   "Disabled" in the table. Org scope never has `disabled`.
3. `DashboardDto.rooms` lists only counted (not disabled) rooms (`src/server/dashboard/dashboard.ts:80`,
   `listRooms(c, scope, "counted")`), capped (`roomsTruncated`). So a disabled or deleted room cannot be picked; a
   room deleted after the page loaded answers 404 and shows the generic "not found" error in the card.
4. The card mounts only after the dashboard data is ready (it needs `rooms`); a dashboard error hides it, which is
   acceptable (the tiles' retry reloads both).
5. Dashed strokes with `vector-effect="non-scaling-stroke"` keep screen-space dashes in current browsers; if a
   browser stretches them, the different colour, width and the legend still separate the series (checked in the
   manual browser pass).
6. Hotspots: the board has no ticket in `IN_PROGRESS`, `REVIEW` or `DONE`. In batch `work/batches/2026-12-16-1.md`,
   SIM-094.2 (import rooms page) may also append to `MIGRATED` in `src/ui/screen-tokens.test.ts`; expect a trivial
   rebase there. No other batch ticket is expected to touch `src/ui/dashboard/**` or `src/ui/copy/dashboard.ts`.
7. Size: about 450 lines of production code (lib ~120, ui ~330) and about 400 lines of tests; slightly over the
   400-line guide, but the helpers, the card and the mount are one testable unit; no split.

Follow-ups (not in this ticket):
- Pointer/keyboard crosshair tooltip with a polite live region (UX Rec. 4), using a pure `nearestIndex` helper.
- If Ming wants every room (including disabled ones) in the picker, SIM-098 would need a room list (scope change).

## Blocking questions
None blocks implementation: the plan implements every default below, so Status is READY. Ming may override any of
them at the approval round; each override changes only the noted part.
1. **Placement.** Default: below the stat tiles and the deactivated-holders warning, above "Rooms". Alternative: below
   the room grid, above Export (frontend consult) — moves one JSX line.
2. **Tooltip.** Default: no hover/keyboard tooltip in this ticket; the text summary and the `<details>` table carry
   the values; tooltip becomes a follow-up. Alternative: include it now (+~120 lines, keyboard handling and a live
   region).
3. **Room picker source.** Default: `DashboardDto.rooms` (counted rooms, the same list as the room cards) with a
   "The list shows N of M rooms." note when truncated; disabled and deleted rooms cannot be picked. Alternative: a
   full room list from SIM-098 (scope change there).
4. **Range labels.** Default: "30 days / 90 days / 365 days" (matches the spec). Alternative: "1 year".
5. **"History before <date> is approximate" note (D124).** Default: no note (SIM-098 has no such date and its Q5
   default is no).
6. **No-data and disabled days.** Default: gaps in both lines (never drawn as 0), a tinted band plus "No data before
   <date>" for leading no-data days, and "Disabled" in the table for disabled room days. Alternative: draw 0 for
   disabled days.
7. **Defaults and table order.** Default: range 30, "All rooms"; table newest first. Alternative: oldest first.

## Split proposal
None.
