# Implementation log — SIM-079.1

## Attempt 1 — 2026-11-30

Slice 1 (text report). Ming approved with defaults (ticket.md Notes): A1-A5 isolated in `src/lib/report/contract.ts`, no request id, success panel instead of toast, error code follows the checkbox; images (SIM-079.3) and error-screen buttons (SIM-079.4) not included.

### Files touched
| File | Required because |
|---|---|
| `src/lib/icons.ts` | `bug_report` added (alphabetical) so `Icon` accepts it |
| `src/lib/report/contract.ts` (+ test) | only place with the assumed org-admin-api shapes (A1-A5) |
| `src/lib/validate/report.ts` (+ test) | NFC/trim, code-point limits, summary required, type enum |
| `src/lib/report/tech-details.ts` (+ test) | the one ordered list that both the preview and the body use |
| `src/lib/report/errors.ts` (+ test) | status-first error mapping (shared `toAuthError` drops the status) |
| `src/ui/report/reportClient.ts` (+ test) | cookie-mode POST, no retry, no bearer, never throws |
| `src/ui/report/report-state.ts` (+ test) | pure submit flow (validate, build body, create once) |
| `src/ui/report/ReportDialog.tsx` (+ test) | the form, preview, success panel |
| `src/ui/report/ReportProvider.tsx` | single dialog mount, `openReport(prefill)`, snapshot of tech details |
| `src/ui/copy/report.ts` | D36 copy |
| `src/ui/EntityFormDialog.tsx`, `src/ui/kit.test.tsx` | opt-in `submittingLabel`, `dismissible`, `showCancel`, `scrollable`; `DialogTextarea`, `DialogCheckbox` |
| `src/ui/AppShellView.tsx`, `AppShellView.test.tsx` | header button before the theme toggle; 390 px fallbacks (see below) |
| `src/ui/AppShell.tsx` | wraps `ReportProvider`, passes `onReport` |
| `src/ui/auth/runtime.ts` | `report` client from the same Identity base URL and `APP_KEY` |
| `docs/requests/org-admin-api-bug-reports.md` | one line pointing at the assumed contract |

### Tests added / changed
- `src/lib/validate/report.test.ts` (5), `src/lib/report/contract.test.ts` (5), `tech-details.test.ts` (4), `errors.test.ts` (2)
- `src/ui/report/reportClient.test.ts` (7, incl. origin equals `identityOriginFrom(base)` for prod and localhost), `report-state.test.ts` (4), `ReportDialog.test.tsx` (6)
- `src/ui/AppShellView.test.tsx`: 2 new (every tier, header not nav, absent when signed out, before theme toggle; disabled without `onReport`)
- `src/ui/kit.test.tsx`: 2 new (new dialog props, new fields); existing cases untouched
- `src/lib/icons.test.ts` unchanged and passing.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.`
- typecheck: `next typegen && tsc --noEmit` exit 0
- check:layers: `check-layers: 1076 files, no violations`
- test: `Test Files 418 passed | 1 skipped (419); Tests 4167 passed | 7 skipped (4174)`
- build: `pnpm build` exit 0
- `rg "console\." src/lib/report src/ui/report src/lib/validate/report.ts`: no matches.
- Diff touches nothing under `src/app/**`, `src/server/**`, `db/**`, `src/proxy.ts`, `src/lib/security/headers.ts`, any `config.*`.

### Browser check (Playwright, Chromium, mocked org-admin-api; headless harness)
Harness: `s79/` in the session scratchpad. Vite bundle of the real `AppShellView` + `ReportProvider` + `SessionProvider` (next/link and next/navigation shimmed), CSS from the real build, `page.route("**/api/v1/auth/bug-reports")` answers (all other off-origin requests aborted). Differences from the real app: no `AppShell` badge providers, no Material Symbols font (icon glyphs render as clipped text, `.i` forced to 1em box), fallback font instead of DM Sans, so widths are approximate. Page URL was `/rooms?token=secret#...`.
- B1 (1280x800, admin / manager / user): `bug_report` button 44x44, directly before "Toggle light/dark theme" in the header, not in `<nav>`; signed out: no button.
- B2 (390x844 and 360x844, admin, no org switch): `scrollWidth == innerWidth`, button fully on screen (x 142-186 at 390), org name truncates (to 0 width), Credits fits at 390 and is clipped by 16 px at 360. At 390x667 with the preview expanded: dialog 627 px high (< 667), form scrolls (801 > 519), "Send report" stays visible and the last preview line scrolls above it.
- B3: summary "Bản đồ phòng không tải được" sent unchanged; preview lines equal the request `context` entries one to one (6 lines: page_path `/rooms` with the `?token=secret#...` stripped, app_version, browser, viewport `1280x800`, occurred_at UTC ISO, tier `manager`); unticked: preview says nothing will be sent and the body has only `summary, details, type`.
- B4: exactly 1 request per Send; `x-mm-app: simap`, no `authorization`, `content-type: application/json`; body field names match `contract.ts`. (`credentials: include` is asserted in `reportClient.test.ts`, not visible via route interception.)
- B5: 401, 403, 422, 429 (`Retry-After: 120` -> "Try again in 2 minutes."), abort (network) and 500 each show their message, text kept, 1 request, Send enabled again. 201 `{id, reference: "BR-1234"}`: panel shows "Thanks — report sent." and "Reference: BR-1234", no Cancel/Send; Done closes and focus returns to the header button. With a 3 s delayed 201: Esc and a scrim click leave the dialog open, Cancel disabled, submit shows "Sending…" and is disabled; one request; Esc after success closes. Whitespace-only summary: 0 requests. No page errors.
- Not covered by the harness: the real `AppShell` (badge providers), real icon font, real DM Sans widths, the dev-token gate. Reviewer may re-check B1/B2 on `pnpm dev`.

### Out-of-plan files
None (attempt 1 note corrected: the following are within-file deviations in plan files, listed explicitly). Inside `AppShellView.tsx` (a plan file) the plan's ordered 390 px fallbacks were needed (B2: header overflowed by 51 px without them) and a third, small one: the plan's two (left cluster wrapper `flex min-w-0 items-center gap-2 overflow-hidden`; version label `hidden sm:inline`) still clipped Credits by 10 px at 390, so the header gap is `gap-1 sm:gap-2`.

### Follow-ups (noticed, not done)
- Header is still tight for members with an org switch button (extra 52 px) at 390 and for any member at 360: Credits is clipped inside the left cluster. The header existed already overflowing at 390 with the switch (avatar off screen); a mobile header layout (e.g. overflow menu) is its own ticket.
- Ming (after merge): confirm A1-A5 against the real org-admin-api and CORS / `apps.origins` for simap's origin (plan "Ming verification after merge").
- The dev token gate has no Identity cookie, so real sends in `pnpm dev` return 401 (plan A10).

### Scope self-check
- Could the diff be smaller? No: every file is in the plan; the extra header gap class is one token.
- Diff size: see `git show --stat HEAD`.


## Attempt 2 (REWORK)

### Files touched
- `src/ui/AppShellView.tsx`: dev-token badge and switch-org `IconButton` moved out of the `overflow-hidden` wrapper as `flex-none` siblings right after it, same order (review Issue 1). Required because the wrapper clipped them.
- `src/ui/AppShellView.test.tsx`: case asserting switch-org button and dev badge are not inside the `overflow-hidden` wrapper.
- `src/ui/EntityFormDialog.tsx`: optional `initialFocusRef` prop focused right after `showModal()` (default unchanged); `DialogField` props typed `ComponentPropsWithRef<"input">` so `ref` can be passed (Issue 2).
- `src/ui/report/ReportDialog.tsx`: `summaryRef` passed to the Summary field and `initialFocusRef`; `autoFocus` removed.

### Header re-measure (reviewer harness `h/hdr3.cjs`, admin, Chromium, icon font loaded; `document.fonts.check` for DM Sans returned false in this harness, so text widths are the harness fallback, as in the reviewer's run)
For every width, all of Switch organization (when present), Report a problem, theme, refresh, sign-out are fully inside the viewport, and `scrollWidth == innerWidth`:
- 1280 (switch / no switch): all ok, no clipping.
- 414: no switch all ok; switch: Credits clipped, switch button x 114-158 ok.
- 390: no switch all ok (Report 142-186); switch: Credits clipped, switch button x 90-134 ok (main had it at 182-226, still visible and now earlier).
- 360: no switch: Credits clipped (as accepted); switch: Credits hidden, switch button x 60-104 ok.
Only brand/Credits/org name shrink, as allowed. Avatar not probed (non-interactive). origin/main comparison: no multi-org action lost.

### Focus
Browser (harness): after clicking "Report a problem", `document.activeElement` is the Summary input.

### Checks
- format:check: `All matched files use the correct format.`; typecheck exit 0; check:layers: `1076 files, no violations`; test: `Test Files 418 passed | 1 skipped; Tests 4168 passed | 7 skipped`; build exit 0.

### Scope self-check
Four files, all required by the two review issues.
