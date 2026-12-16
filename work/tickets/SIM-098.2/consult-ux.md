# SIM-098.2 consult: ux-architect

SIM-098.2 consult (ArchitectUX). Read-only. I did not read the SIM-098 plan, because it doesn't exist yet. I assumed the contract from the SIM-098 ticket and from spec DSH-03, which the spec has at /home/user/wt-SIM-098.2/docs/spec-v1.md:1204.

## Findings
- **No chart library, and no SVG chart code.** The only hand-written SVG is `src/ui/rooms/OccupancyRing.tsx`. It uses `role="img"`, an `aria-label`, and token classes such as `stroke-divider` and `stroke-text-primary`. `rg` found no recharts, d3 or chart.js in `package.json`. Ming's ticket says "plain SVG, no chart library", so no new dependency is needed and nothing needs approval.
- **The Dashboard is a pure view with a loading hook.**
  - `src/ui/dashboard/DashboardView.tsx` renders the tiles, then `HoldersWarning`, then the "Rooms" heading and room grid, then `ExportCard`.
  - `src/ui/dashboard/DashboardPage.tsx` gets `canExport` from `atLeastTier(session.tier, "manager")`.
  - `useDashboard` has a stale-response guard: a counter plus a `mounted` ref.
  - `src/ui/dashboard/dashboard-api.ts` is the API-client pattern. `src/ui/copy/dashboard.ts` holds the copy.
  - Loading and error use the existing pattern: `animate-pulse` skeleton cards, and `<p role="alert" class="text-danger">` with `apiErrorMessage(code)` plus a `Button variant="tonal"` that retries with `copy.retry`.
- **Existing controls to reuse.**
  - `src/ui/SegmentedFilter.tsx` is a group of buttons with `aria-pressed`. Use it for the range.
  - A native `<select>` with `min-h-control rounded-lg border border-border-strong bg-surface px-3 text-label font-semibold` is already used in `src/ui/portal/MyDevicesTable.tsx`. Use it for the room picker, with a visible `<label>`.
- **Tokens** are in `src/styles/tokens.css` and are overridden for dark mode under `[data-theme=dark]`.
  - Neutrals: `text-primary`, `text-secondary`, `border`, `border-strong`, `divider`, `surface`, `canvas`.
  - Status colors: `success`, `info`, `warning`, `danger`. All have dark variants.
- **Room list.** `DashboardDto.rooms` (`src/lib/dashboard/types.ts`) already has the room list. `roomsTruncated` can be true, so the room picker may show only part of the list.

## Recommendations
1. **Placement.**
   - Add a `SeatUsageCard` (a `Card`) in `DashboardView`, after `HoldersWarning` and before the "Rooms" heading. It is org-level, like the tiles.
   - Render it only when `canViewHistory` is true. Pass it as an optional prop, with the same shape as `canExport`. `DashboardPage` sets it from `atLeastTier(tier, "manager")`.
   - Add a separate `useSeatUsage(api, {range, roomId})` hook and a `seat-usage-api.ts` file. The tiles must not wait on the chart, and a chart error must not hide the tiles.
   - Users must not trigger the fetch. The view stays free of fetch calls, as it is now. The API's 403 is only the backstop.
   - Put the pure helpers in `src/lib/dashboard/seat-usage.ts`: `scale`, `buildPath`, `niceTicks`, `splitSegments`, `summarize`. This matches the "unit: scale/path helpers" test plan and the R1 layering (UI code imports `lib`).
2. **Chart form.**
   - Two lines, no area fill, because the series may overlap when seats are full.
     - "Total seats" is a dashed line in `text-secondary`.
     - "Assigned seats" is a solid, thicker line in `info`.
   - Use a different stroke style plus a different color, not color alone: solid and dashed, and optionally a circle marker versus a square marker on hover only.
   - Both series share one y axis, starting at 0, with 4 to 5 "nice" ticks. The top is max(total) rounded up. The x axis is a date axis.
   - The x axis shows about 4 to 6 labels at 390 px. Pick the label format by range, for example `d MMM` for 30 and 90 days, and `MMM yyyy` for 365 days. The labels are UTC+7 day strings from the API, so do not convert them with `Date` in the browser's timezone. Parse `YYYY-MM-DD` as strings.
   - For 365 days, draw one point per day as a polyline. Do not draw markers, to keep the DOM small.
   - Range picker: `SegmentedFilter` with 30, 90 and 365, default 30. Room picker: a native select, with "All rooms" as the default. Changing either triggers a fetch and keeps the old chart visible with `aria-busy` until the new data arrives, so the layout doesn't jump.
   - Use `viewBox` with `width:100%` and a fixed aspect ratio, or a fixed height of about 220 px on mobile. Keep the text at 12px or more. Avoid scaling the SVG text down at 390 px: render axis labels as HTML or `text` with `vector-effect`, or compute the viewBox from the container width with a `ResizeObserver`. The simplest option is a fixed-height viewBox with `preserveAspectRatio="none"` for lines only, and HTML labels positioned around it. The planner should choose one.
3. **No data.**
   - Days before the first audit row come back as no data. Draw the lines only over days that have data. Split the path into segments, and never draw a line to 0.
   - Tint the no-data span in the plot area with `divider` at low opacity, and write a label inside it: "No data before 3 Dec 2026". Show this text only when the range starts before the first audit date.
   - If the whole range is no data, show an empty state in the card instead of the chart: "No seat history yet. It starts with the first seat change."
4. **Tooltips.**
   - Use a vertical crosshair that follows pointer move and focus. Show a small HTML tooltip with the date, "Assigned n", "Total n", and the occupancy percent (reuse `occupancyPercent`).
   - Make it keyboard-usable: the plot is focusable (`tabIndex=0`), and the left and right arrow keys move the selected day. Home and End jump to the start and end. A live region (`aria-live="polite"`) announces the selected day's values.
   - Touch: tap sets the day. Do not use hover only.
5. **Legend.** Put it above the chart. It shows a swatch plus the label: a solid line "Assigned seats" and a dashed line "Total seats". It is HTML, not SVG, and reads as text.
6. **Loading, error and empty.**
   - Loading: a skeleton card of the same height as the chart, `aria-busy="true"` (same pattern as the tiles).
   - Error: `role="alert"` with `apiErrorMessage(code)` and a "Try again" button, inside the card only. The controls stay usable.
   - Empty: see 3. Also handle a room with no seats in the range, where total is 0 for all days. Show the same empty text, or a flat line at 0 with the summary saying "no seats". The default is the empty text.
   - Stale responses: guard like `useDashboard` (a counter), because range and room changes can race.
7. **Accessibility.**
   - The `svg` has `role="img"` and an `aria-label` that holds the summary. It is not the only place the summary lives (see below).
   - Always render a visible text summary under the legend: for example, "Last 30 days, all rooms. Assigned seats went from 41 to 52 (peak 55 on 12 Nov). Total seats went from 80 to 84." Build it in the `summarize` helper from the data, so a unit test covers it.
   - Table fallback: a native `<details>` with a `<summary>` "Show data as a table" containing a `<table>` with `<caption>`, `th scope`, and the columns Date, Assigned seats, Total seats, and Occupancy (percent). A 365-row table is long, so it sits inside a container with `max-h` and `overflow-y-auto` and `tabIndex=0`. No-data days show "No data" text, not "0".
   - Color contrast: use only tokens that already pass 3:1 against `surface` (`border-strong` is documented as 3:1). `info` and `text-secondary` are both checked in dark mode through the token tables. Gridlines use `divider` or `border` and are decorative.
   - `prefers-reduced-motion`: no animation at all, so there is nothing to disable. Do not animate the path draw.
8. **Colors (tokens only, no hardcoded hex).**
   - Assigned: `info` (`stroke-info`). Total: `text-secondary` (`stroke-text-secondary`) with `strokeDasharray="6 4"`.
   - Gridlines: `stroke-divider`. Axis text: `fill-text-secondary`. Crosshair: `stroke-border-strong`. No-data band: `fill-divider`.
   - Check with `src/ui/screen-tokens.test.ts`, which seems to guard against raw colors. Run it.
9. **Copy (`src/ui/copy/dashboard.ts`, new `usage` object, English, D36).**
   - heading: "Seat usage"
   - hint: "Daily assigned seats and total seats, from the audit log." (This is a statement of source. Skip it if the card is already clear.)
   - rangeLabel: "Range"; ranges: "30 days", "90 days", "1 year"
   - roomLabel: "Room"; allRooms: "All rooms"
   - series: "Assigned seats", "Total seats"
   - noDataBefore: (date) => `No data before ${date}`
   - empty: "No seat history yet."
   - emptyRoom: "No seats in this room in this range."
   - loading label: "Loading seat usage"
   - tableToggle: "Show data as a table"; table caption: "Seat usage by day"
   - columns: "Date", "Assigned seats", "Total seats", "Occupancy"
   - noDataCell: "No data"
   - summary: (range, scope, first, last, peak) => text as in the accessibility part, with plural handling like `seatCount`
   - Reuse `copy.retry` for the retry button and `apiErrorMessage` for errors.
   - Range names say "1 year" for 365, but the spec and the API say 365 days. The planner may choose "365 days" for consistency with the spec. Default: "30 days / 90 days / 365 days".
10. **Tests.**
    - Unit tests for the `lib` helpers: scale, ticks, path segments with gaps, summary text, date label formatting, and the UTC+7 day string handling.
    - Component tests: a Manager sees the card, a User doesn't (and no fetch is made), range and room changes call the API with the right arguments, the table fallback exists, the error and empty states render, and a stale response is dropped.
    - Browser check at 390 px, in dark mode, as Manager and as User (from the ticket's test plan).

## Risks
- **Contract drift.** SIM-098's response shape is not final. The planner should freeze these fields before implementing: a days array with `{date, assigned, total}` and a null or flag for no data, the first-audit date, `range` and `roomId` echoed back, and a UTC+7 date as a string.
- **Truncated room picker.** `roomsTruncated` means `DashboardDto.rooms` may not list every room. Either SIM-098 returns its own room list, or the picker uses the dashboard rooms and shows only those. Ask the SIM-098 planner.
- **Disabled rooms.** A disabled room has no seats in the history (D124) on the days it is disabled. The room picker for such a room could show a chart with gaps. The summary must say "No seats on these days" and not "0 seats".
- **Approximate history before D124.** Early history may be wrong. Consider a one-line note under the chart, for example "History before 16 Dec 2026 is approximate." (see question 3 below).
- **SVG text scaling** at 390 px: see the note in 2.
- **365-day table size** (see 7).
- R7: the API must return 403 for a User only from the auth wrapper. The UI must not depend on that, because it hides the card first.

## Open questions for Ming (blocking questions with defaults)
No library or stack question. Plain SVG is already decided in the ticket.
1. Should the room picker list every room, or only the rooms on the Dashboard? Default: whatever SIM-098's response returns as a room list. If it returns none, use `DashboardDto.rooms` and live with the truncation.
2. Range labels "30 days / 90 days / 365 days" or "1 year"? Default: "30 days / 90 days / 365 days".
3. Show a note "History before <date> is approximate" (D124)? Default: yes, a short note. It needs a date from SIM-120. If that date is not available in the API, skip the note.
4. A room with a lot of days of no data: draw gaps (default) or a flat zero? Default: gaps plus the "No data before" label.
