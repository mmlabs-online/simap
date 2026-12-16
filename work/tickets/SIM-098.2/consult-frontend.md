# SIM-098.2 consult: frontend-developer

SIM-098.2 consult (frontend). Read-only; nothing was changed.

## Findings
- **No chart library.** package.json has none (grep for chart, recharts, d3, visx and uplot found nothing). Use hand-written SVG, as the ticket says.
- **Existing dashboard layout.**
  - src/ui/dashboard/DashboardPage.tsx is the container. It builds `createDashboardApi(apiFetch)` in a useMemo, calls `useDashboard(api)`, and computes `canExport = atLeastTier(session.tier, "manager")` from `useSession()`.
  - DashboardView.tsx is a pure view. It receives props, and `canExport` gates the ExportCard.
  - useDashboard.ts uses a request counter plus a mounted ref to drop stale responses.
  - dashboard-api.ts returns `{ok, value} | {ok:false, code}`, never throws, and maps ApiAccessError. Copy is in src/ui/copy/dashboard.ts. The DTO types are in src/lib/dashboard/types.ts.
- **SIM-098 API not in the tree.** No usage or history route exists under src/app/api. The route path and response shape are unspecified in SIM-098 beyond these points:
  - Manager+ only, and Users get 403 from the auth wrapper.
  - Ranges are 30, 90 and 365 days. Scope is org-wide or per room.
  - Days are UTC+7. Days before the first audit row are marked "no data". Each day has assigned and total counts.
- **Room picker data.** `DashboardDto.rooms` is capped by `roomsTruncated`, so it may not list every room. The 098 API might also include rooms that are now deleted or disabled. See Q3.
- **Existing gating pattern.** `deactivatedHolders` is null below Manager. The ticket's own wording is "Manager+ only; Users do not see it".

## Recommendations

### 1. Structure
**src/lib/dashboard/usage-chart.ts** (pure, no React, no server imports):
- Types, matching the SIM-098 contract and adjustable in one place:
  - `UsageRange = 30 | 90 | 365`, with `USAGE_RANGES`.
  - `UsagePoint = { day: "YYYY-MM-DD"; assigned: number | null; total: number | null }`. A null value means no data.
  - `UsageSeriesDto = { range; roomId: string | null; points: UsagePoint[]; firstDay?: string | null }`.
- `buildScale(points, {width, height, pad})` returns the x position for index i and a y function. The y domain is 0 to a "nice" max of the largest total. It must handle max = 0 without dividing by zero, and a single point.
- `buildPaths(points, scale)` returns SVG `d` strings per series. It splits into separate segments (`M ... L ...`) at null points, so no-data days leave a gap and never draw a line to 0.
- `noDataBefore(points)` returns the last no-data day or the first data day, for the "No data before <date>" line.
- `summarize(points)` returns the latest assigned and total, min and max, and the change over the range. It feeds the accessible text.
- `niceTicks(max)`, and x-tick selection by range (about 4 to 6 labels).
- Date formatting stays pure, with a fixed UTC string. Never use `new Date()` local-time math, because the days are already UTC+7 keys from the API.

**src/ui/dashboard/**
- `usage-api.ts`: `createUsageApi(fetcher).get({range, roomId})`. It copies the dashboard-api pattern: `apiFetch`, ApiAccessError mapping, `errorCode`, a shape guard (`Array.isArray(body.points)`), and it never throws.
- `useUsageHistory.ts`: `useUsageHistory(api, range, roomId)` returns `{status, data, errorCode, reload}`. It reuses the stale-response counter pattern (see section 2).
- `SeatUsageChart.tsx`: the pure view. Props are `status, data, errorCode, range, roomId, rooms, onRangeChange, onRoomChange, onRetry`. It renders the controls, the SVG, the legend and the text summary.
- `SeatUsageCard.tsx`: the container. It owns `range` (default 30) and `roomId` (default null, meaning org-wide) in useState, and wires the api and the hook.
- DashboardPage.tsx renders `<SeatUsageCard rooms=... />` only when the Manager+ hint is true.
- DashboardView.tsx: simplest is to pass an optional `usageSlot?: ReactNode` prop, rendered after the rooms grid and before the ExportCard. That keeps the view pure.

**Chart details**
- Use `<svg viewBox="0 0 W H" className="w-full h-auto" role="img" aria-labelledby=title+desc>`. A fixed viewBox scales to 390 px with no resize observer.
- Two series: assigned and total.
  - Do not rely on colour alone. Make total a dashed line with a different stroke-dasharray and assigned a solid line. Add legend swatches with matching line styles, plus direct end labels or point markers.
  - Use tokens only (`currentColor` and the CSS vars such as text-primary, text-secondary, border and the accent var), so dark mode follows data-theme. Do not hardcode hex values.
- Axis labels use `text-label`, with font size at least 11 px at 390 px. Draw grid lines in the border token.
- Range and room controls:
  - Range is a radiogroup of three buttons (use the existing Button), with `aria-pressed` or role=radio.
  - Room is a native `<select>` with the first option "All rooms" (labelled, keyboard-friendly).
- Text summary under the chart, in a `<p>`:
  - Example: "Assigned seats: 42 of 60 on 2026-12-15; range 30 days: low 38, high 45."
  - Add the "No data before 2026-11-20" line when the series has null days.
  - An optional visually hidden `<table>` of the data is cheap, but not required. Skip it above 90 points.
- Loading shows a skeleton with `aria-busy`. An error shows `role=alert` plus retry, using `apiErrorMessage`. An empty series (all null) shows "No history yet." and no chart.
- Keep the old chart visible while a range change refetches. Set `aria-busy` and dim it, so the layout does not jump.

### 2. Fetching and refetch
- The Card is mounted only for Manager+, so it fetches only then. It calls `apiFetch("/api/dashboard/usage?range=30&roomId=...", {method:"GET"})`. The path and query names are a placeholder until 098 is planned (Q1). Keep them in one constant in usage-api.ts.
- `useUsageHistory` has an effect that depends on `[api, range, roomId]`. Each run does `const id = ++counter.current`, awaits the call, and drops the result if the component is unmounted or `id !== counter.current`. This is the existing useDashboard pattern, so a range change refetches and a slow older response cannot overwrite a newer one.
- Add an AbortController only if `apiFetch` supports a signal. The counter is enough.
- Changing the room is a normal state change and refetches the same way. Do not cache by default. An optional tiny in-memory Map keyed by `range:roomId` is allowed but not needed (the series is at most 365 points).
- A 401/403 inside the hook is shown as an error. apiFetch already re-sends once, and the read is idempotent, so R7 is not at risk.

### 3. Gating (client hint only)
- Reuse the same expression as `canExport`: `useSession()` then `atLeastTier(session.tier, "manager")`. Either rename the local to `isManagerPlus` and use it for both, or add `canSeeUsage` next to it.
- Add a comment that this is only a UI hint and that the server (the 098 auth wrapper) enforces the 403.
- While the session is null (loading), render nothing.
- Never fetch before the gate passes. Mount the child component conditionally, so no request is sent for Users.
- If the server returns `forbidden`, for example after a role change, show the generic error and do not retry in a loop.
- Note that `members.tier` is only a snapshot (R6 / D127). The session tier is already used for UI hints in the same way, so this is consistent.

### 4. Performance
- At most 365 points × 2 paths. Plain SVG is cheap, with no per-point DOM nodes. Draw markers only for range 30, or only for the last point and the hovered point.
- useMemo the scale, the paths and the summary on `[data]`, and wrap the chart in React.memo.
- Fixed viewBox, so no ResizeObserver or layout thrash. No animations (this also respects prefers-reduced-motion).
- Hover and focus tooltip are optional. If included, one pointer handler on the svg maps x to the nearest index with a pure helper (`nearestIndex`). The text summary already covers accessibility, so a tooltip may be left to a follow-up (R4).
- No new dependency and no lazy-load needed. The code is small. A `next/dynamic` import is optional and not recommended, because it complicates tests.

### 5. Tests (Vitest, light, per the stack)
- **src/lib/dashboard/usage-chart.test.ts** (unit, the ticket's "scale/path helpers"):
  - `buildScale` with max = 0, one point, and a full series.
  - `buildPaths` splits at null days and has no NaN.
  - `niceTicks` and `noDataBefore`.
  - `summarize` for empty, all-null and normal series.
  - `nearestIndex` clamping, if added.
- **src/ui/dashboard/usage-api.test.ts**, modelled on dashboard-api.test.ts:
  - ok parse, non-ok error code, ApiAccessError mapping, and malformed body returns "internal".
  - The query string carries the range and the room.
- **src/ui/dashboard/SeatUsageChart.test.tsx** (render, like DashboardView.test.tsx):
  - Renders the two paths, the summary text and the "No data before" text.
  - Range and room controls call their handlers.
  - Loading, error and empty states.
  - A pure view test needs no network.
- **useUsageHistory**: a test where a slow request is overtaken by a newer range change. This proves the stale drop.
- **DashboardPage / DashboardView test** (extend the existing file): the User tier renders no chart and makes no usage fetch. A Manager renders it and fetches.
- "Browser" test plan: this is a manual check at 390 px and in dark mode as Manager and User. Mark it in impl-log, since no browser test runner is known (Playwright was not checked).
- R5: run pnpm typecheck, check:layers, format:check and test before PASS.

### 6. Exact files to touch
New:
- src/lib/dashboard/usage-chart.ts
- src/lib/dashboard/usage-chart.test.ts
- src/lib/dashboard/usage-types.ts (only if 098 does not already export the DTO types from src/lib. Import theirs when it does, and do not duplicate.)
- src/ui/dashboard/usage-api.ts
- src/ui/dashboard/usage-api.test.ts
- src/ui/dashboard/useUsageHistory.ts
- src/ui/dashboard/SeatUsageChart.tsx
- src/ui/dashboard/SeatUsageCard.tsx
- src/ui/dashboard/SeatUsageChart.test.tsx

Modified:
- src/ui/copy/dashboard.ts (add a `usage` block: heading, range labels like "30 days", "All rooms", legend, summary(), noDataBefore(), empty, aria title and desc)
- src/ui/dashboard/DashboardPage.tsx (gate, mount the card)
- src/ui/dashboard/DashboardView.tsx (a `usageSlot` prop)
- src/ui/dashboard/DashboardView.test.tsx (slot and gate cases)
- Optionally docs/spec-v1.md DSH-03 checkboxes, if the project convention ticks them in the ticket PR (check the previous tickets).

No server, route, migration or package.json changes. R1: ui imports only `@/lib` and sibling UI. The lib files stay pure. Do not import from `@/server` or `src/app/api`. The DTO types live in src/lib so both sides share them.

## Risks
- **Contract drift.** 098 is not built yet. The route path, query names and null-vs-flag encoding of "no data" are guesses. Isolate them in usage-api.ts and in a parse and normalize function that turns the wire shape into `UsagePoint[]`, so only that function changes.
- **Rooms list.** `data.rooms` can be truncated, so the picker could miss rooms. Deleted rooms may still hold history.
- **Approximate history before SIM-120.** The chart can show jumps in older data. Consider a small note ("History before <date> is approximate", D124), but only with Ming's agreement (Q4).
- **Dates and time zones.** Day keys are UTC+7 on the server. Format the keys as strings and never pass them through `Date` local time, or labels can shift a day.
- **Colour-only meaning.** Dark-mode contrast for the two lines needs a manual check (AA, 3:1 for graphics).
- **Mount-time gate.** If the session loads late and the tier hint changes, the card must mount cleanly. A conditional mount handles this.

## Blocking questions for Ming (each with a default)
1. **API contract (route path, query params, response shape, no-data encoding).** These come from the SIM-098 plan. Default: `GET /api/dashboard/usage?range=30|90|365[&roomId=<id>]` returns `{range, roomId, points:[{day, assigned, total}]}`, with null values for no-data days. Confirm in 098's plan before implementing.
2. **Does the API also return the first-data day?** Default: not needed. The UI derives it from the first non-null point.
3. **Room picker source.** Default: reuse `DashboardDto.rooms` (the current, non-disabled rooms the dashboard already loads), and show a "Showing N of M rooms" note if `roomsTruncated`. Alternative: the 098 API returns a room list including deleted ones, which would be a 098 scope change. Pick one.
4. **Show an "approximate before <date>" hint (D124)?** Default: no. Show only "No data before <date>", as the ticket says.
5. **Where on the page?** Default: below the rooms grid and above Export. Alternative: directly below the stat tiles.
6. **Default range?** Default: 30 days, org-wide.
7. **Per-point tooltip or hover?** Default: not in this ticket (text summary only). Add it as a follow-up (R4).
