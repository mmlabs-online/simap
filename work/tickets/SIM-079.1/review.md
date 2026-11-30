# Review — SIM-079.1

## Attempt 1 — 2026-11-30
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0. "check-layers: 1076 files, no violations"
- `pnpm test`: exit 0. "Test Files 418 passed | 1 skipped (419); Tests 4167 passed | 7 skipped (4174)" (matches impl-log)
- `pnpm build`: exit 0.
- `pnpm test:db`: not run (CI only; the diff has no DB code).
- `rg "console\." src/lib/report src/ui/report src/lib/validate/report.ts src/ui/copy/report.ts`: no matches.
- `git diff origin/main...HEAD --name-only` has no file under `src/app/**`, `src/server/**` or `db/**`, and none of
  `src/proxy.*`, `src/lib/security/**`, `**/config.*`, `.github/**`, `Dockerfile` or `.env.example`. No High path is
  touched, no server route is added, and there is no DB write.

Browser check (reviewer, Playwright Chromium 1280x800 / 390x844 / 390x667 / 360x844, mocked org-admin-api via
`page.route`, every other off-origin request aborted). I used the implementer's Vite harness, rebuilt in my scratchpad
with **real fonts**: DM Sans from the `next/font` build output (`.next/static/media`) and the Material Symbols subset
from `iconFontHref()`. `document.fonts.check` was true for both. To compare the header, I built a second harness from
`origin/main`'s `src`.
- B1 (1280, admin / manager / user): `bug_report` button is 44x44, directly before "Toggle light/dark theme", and not
  in `<nav>`. Signed out: 0 buttons.
- B2 header (single-org member): at 390 nothing is off screen, `scrollWidth == innerWidth`, the report button is at
  x 142-186, the org name truncates to 0 and Credits fits (13 px spare). At 360 Credits is clipped by 17 px.
  **Multi-org member (switch-org button shown): "Switch organization" is fully hidden at 360 and 390 and partly
  clipped at 414 and 430. On `origin/main` it is fully visible and clickable at 360 and 390.** See Issue 1.
- B2 dialog at 390x667 with the preview open: dialog is 627 px high, the form scrolls (801 > 519), "Send report"
  stays visible (bottom 639) and the last preview line scrolls above it.
- B3: the 6 preview lines equal the request `context` entries one to one. `page_path` is `/rooms`, with the
  `?token=secret#frag` stripped. The Vietnamese summary "Bản đồ phòng không tải được" is sent unchanged. With the box
  unticked, the preview reads "No technical details will be sent." and the body keys are `summary, details, type` only.
- B4: one request per Send, `x-mm-app: simap`, no `authorization` header, `content-type: application/json`, and the
  field names match `contract.ts`. A double-click on Send followed by Enter in Summary also produced exactly 1 request.
- B5: 401 / 403 / 422 / 429 (`Retry-After: 120` → "Try again in 2 minutes.") / 500 / abort each showed its own message,
  kept both fields, made 1 request and left Send enabled. With a 201 delayed 3 s: Esc and a scrim click left the dialog
  open, Cancel was disabled and Submit read "Sending…" (disabled), still 1 request. Success panel: "Thanks — report
  sent." + "Reference: BR-1234" + Done, with no Cancel or Send. Done closes the dialog and focus returns to the header
  button. Esc after success closes. No console messages and no page errors.
- Initial focus when the dialog opens is the Type `<select>`, not Summary. See Issue 2.

### Acceptance criteria
- [ ] 1. Header button for every tier at desktop and 390 px, not in the sidebar. The button itself passes
  (`AppShellView.test.tsx › report button: shown for every tier…`; B1/B2). FAILED as shipped, because the layout change
  that makes room for it hides "Switch organization" for multi-org members at ≤ 390 px. See Issue 1.
- [x] 2. Validation within limits, preview before sending, context only when ticked. Evidence:
  `validate/report.test.ts` (5), `tech-details.test.ts` (4), `contract.test.ts › omits context when…`,
  `ReportDialog.test.tsx › initial… / unticked…`, and B3.
- [x] 3. One `POST {identityBase}/auth/bug-reports`, cookie mode, `X-MM-App: simap`, no bearer, no simap route or DB.
  Evidence: `reportClient.test.ts › create: one call… credentials include…` and `› 401 response: exactly one fetch
  call`, B4, and the diff file list above.
- [x] 4. Success reference, plain-English errors that keep the text. Evidence: `errors.test.ts`,
  `report-state.test.ts › each failure kind…`, `ReportDialog.test.tsx › sent phase…`, and B5.
- [x] 5. No token, report text or personal data logged or sent elsewhere. Evidence: no `console.` in the new code, no
  console output in the browser run, `reportClient.test.ts › only calls the Identity base URL`,
  `contract.test.ts › body never carries a token…`, and the query/fragment strip in B3.
- [x] 6. CSP unchanged. Evidence: `reportClient.test.ts › report origin equals identityOriginFrom(base)…`, and
  `src/proxy.ts` / `src/lib/security/headers.ts` are not in the diff.

Ming verification after merge (not reviewer's; carry into the PR):
- Against the real org-admin-api, a report arrives in `GET /api/v1/bug-reports` with the right reporter, app `simap`,
  summary, details, type and `context`, and the reference shown in simap matches. This confirms A1-A4, CORS /
  `apps.origins` for simap's origin, and that every simap member is a member of the simap app.
- A real 429 after several quick reports shows the "try again later" message.

### Issues
#### Issue 1 — 🔴 blocker — regression: "Switch organization" hidden on phones
- **Where**: `src/ui/AppShellView.tsx:124` (new left-cluster wrapper `flex min-w-0 items-center gap-2
  overflow-hidden`) together with the switch-org `IconButton` at `src/ui/AppShellView.tsx:158-164` (and the dev-token
  badge at :146), which now sit inside that wrapper.
- **Expected**: Every control that `origin/main` shows in the header stays visible and clickable at 390 px, as it does
  today. On main at 390x844 with real fonts, "Switch organization" sits at x 182-226. Only the non-interactive avatar
  goes off screen.
- **Actual**: The wrapper clips from its right edge, and the switch-org button is its last child. Measured with real
  fonts, multi-org member: at 390 and 360 the button starts at x 145 while the wrapper ends at 134 / 104, so it is
  fully hidden (a keyboard Tab still focuses an invisible button). At 414 and 430 it is partly clipped. Multi-org
  members on a phone can no longer switch organization. The same wrapper also hides the dev-token badge (the PROD
  warning under `pnpm dev`) at these widths. The unit tests render static markup, so they cannot see this. The
  implementer's harness measured only `noswitch=1` for B2.
- **Fix instruction**: Keep only the shrinkable text items (brand, version, Credits, org name) inside the clipping
  wrapper. Move the dev-token badge and the `actions.switchOrg` `IconButton` out of it as `flex-none` siblings right
  after the wrapper, in the same order. Then re-run the header probe with real fonts (DM Sans + Material Symbols, as
  described under Checks) at 360, 390, 414 and 1280, both with and without the switch button. Record in impl-log, for
  each width, that "Switch organization", "Report a problem", theme, refresh and sign-out are all fully inside the
  viewport and that `scrollWidth == innerWidth`. Clipping Credits or the brand text at ≤ 390 for multi-org members is
  acceptable for this slice (already a follow-up). Losing an action button is not. Add an `AppShellView.test.tsx` case
  asserting that the switch-org button is not a descendant of the `overflow-hidden` wrapper.

#### Issue 2 — 🟡 should-fix — initial focus is not on Summary
- **Where**: `src/ui/report/ReportDialog.tsx:133` (`autoFocus`), `src/ui/EntityFormDialog.tsx:54-63`.
- **Expected**: Plan "Specialist input used", ux #10: "initial focus on Summary via `autoFocus`".
- **Actual**: When the dialog opens, `document.activeElement` is the Type `<select>`. React applies `autoFocus` by
  calling `focus()` during the child's commit, before the parent's effect calls `showModal()`, and `showModal()` then
  moves focus to the first focusable element.
- **Fix instruction**: After the dialog opens, focus the Summary input. One option is a ref on the input plus a
  `requestAnimationFrame`/effect in `ReportDialog` that runs after `EntityFormDialog`'s `showModal()`. Another is an
  optional `initialFocusRef` prop on `EntityFormDialog` that is focused right after `showModal()` (default unchanged).
  Verify in the browser that `document.activeElement` is the Summary input on open.

### Rules (CLAUDE.md)
- R1, R3, R6, R7, R2: no violations. No server or route code, no env reads, no migration, and `check:layers` is
  clean.
- R4, header `gap-1 sm:gap-2` (`src/ui/AppShellView.tsx:123`): **acceptable, not a violation.** It is one token in a
  file the plan lists. It serves the same AC1 goal as the plan's ordered 390 px fallbacks, which the plan gated on B2,
  and the implementer recorded it with its measured reason. My real-font run confirms it makes the single-org header fit
  at 390. Nit: impl-log says "Out-of-plan files: None" and then describes the change. Next time, list such
  within-file deviations under that heading explicitly. The plan's own fallbacks (wrapper, `hidden sm:inline` version)
  are in plan. The defect is where the wrapper's boundary sits (Issue 1), not that it exists.
- R5: checks green. New logic has tests.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `DialogField maxLength` counts UTF-16 units while the validator counts code points. An emoji-heavy summary is capped
  a little early in the input. This is harmless and stricter than the contract.
- When the summary is whitespace only, Send makes 0 requests and shows the field error. The native `required` check
  does not fire because the value is non-empty, which is fine because the validator covers it.

### Follow-ups (out of scope)
- Mobile header layout (e.g. an overflow menu) so Credits and the org name are not clipped at ≤ 390 px for multi-org
  members and at 360 px for everyone (already in impl-log follow-ups).
- Ming: confirm A1-A5 against the real org-admin-api after merge.

## Attempt 2 — 2026-11-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0. "check-layers: 1076 files, no violations"
- `pnpm test`: exit 0. "Test Files 418 passed | 1 skipped (419); Tests 4168 passed | 7 skipped (4175)" (matches
  impl-log; +1 test, the new `AppShellView.test.tsx` case)
- `pnpm build`: exit 0.
- `pnpm test:db`: not run (CI only; still no DB code in the diff).
- Attempt-2 delta (`git diff 87feb7a HEAD`): `src/ui/AppShellView.tsx`, `src/ui/AppShellView.test.tsx`,
  `src/ui/EntityFormDialog.tsx`, `src/ui/report/ReportDialog.tsx`, plus impl-log / ticket. All four source files are in
  the plan's file list and in Issue 1 / Issue 2's fix instructions. Whole branch vs `origin/main`: still no file under
  `src/app/**`, `src/server/**`, `db/**`, and no High path.

Browser re-check (reviewer). I rebuilt both Vite harnesses: `h/` from HEAD's `src`, `hm/` from `origin/main`'s `src`
(snapshot verified identical to `origin/main` for `AppShellView.tsx`). Both used the CSS from this run's `pnpm build`
(the old harness CSS was missing `sm:gap-2`), and the `next/font` woff2 files were copied to `dist/media`. The
implementer's rebuild had emptied `dist/` and dropped them, which is why DM Sans fell back in their run. Both DM Sans
font faces reported `status: "loaded"`, body `font-family` was `"DM Sans", "DM Sans Fallback"` and the Material
Symbols check was true. Admin tier and a long Vietnamese org name. The probe intersects each control's box with every
clipping ancestor and the viewport, and hit-tests the control's centre with `elementFromPoint`.

| Width | Switch btn | HEAD: actions (Switch / Report / Theme / Refresh / Sign out) | HEAD `scrollWidth` | origin/main |
|---|---|---|---|---|
| 360 | no | Report 112-156, all full + hit; Credits clipped | 360 | all full |
| 360 | yes | Switch 60-104, Report 112-156, all full + hit; Credits hidden | 360 | Switch 182-226 full; **Sign out 346-390 clipped, not hittable** |
| 390 | no | Report 142-186, all full + hit; Credits full | 390 | all full |
| 390 | yes | Switch 90-134, Report 142-186, all full + hit; Credits clipped | 390 | all full (Switch 182-226) |
| 414 | no | Report 166-210, all full + hit | 414 | all full |
| 414 | yes | Switch 114-158, all full + hit; Credits clipped | 414 | all full |
| 1280 | no / yes | Switch 825-869, Report 942-986 directly before Theme 994-1038; nothing clipped | 1280 | same positions, no Report |

The coordinates match the implementer's numbers exactly, so the font fallback in their run did not change the result.
No action button is lost at any width. At 360 with the switch, HEAD fixes main's clipped Sign out. Only Credits shrinks
(the brand/Credits clipping the attempt-1 fix instruction accepted). The dev-token badge is not in the harness, but the
new unit test asserts it is outside the clipping wrapper, and it is `flex-none` (`src/ui/AppShellView.tsx:150-161`).

Focus (`h/` harness, 1280 and 390): click "Report a problem" → `document.activeElement` is the Summary `<input>`.
Esc closes and focus returns to "Report a problem". Enter reopens with focus on Summary again, and typing goes into
Summary. 0 console messages and 0 page errors.

### Acceptance criteria
- [x] 1. Header button for every tier at desktop and 390 px, not in the sidebar. Evidence:
  `AppShellView.test.tsx › report button: shown for every tier…` and `› keeps the switch-org button and the dev badge
  outside the clipping header wrapper`, plus the real-font table above. The attempt-1 regression (Issue 1) is fixed.
- [x] 2. Validation, preview, context only when ticked. Unchanged since attempt 1 (evidence there). Tests still green.
- [x] 3. One `POST {identityBase}/auth/bug-reports`, cookie mode, no bearer, no simap route or DB. Unchanged since
  attempt 1. Tests still green.
- [x] 4. Success reference, plain-English errors that keep the text. Unchanged since attempt 1. Tests still green.
- [x] 5. Nothing logged or sent elsewhere. Unchanged. 0 console messages in this run.
- [x] 6. CSP unchanged. `src/proxy.ts` and `src/lib/security/**` are still not in the diff.

Ming verification after merge (not reviewer's; carry into the PR):
- Against the real org-admin-api, a report arrives in `GET /api/v1/bug-reports` with the right reporter, app `simap`,
  summary, details, type and `context`, and the reference shown in simap matches (A1-A4, CORS / `apps.origins`, simap
  app membership).
- A real 429 after several quick reports shows the "try again later" message.

### Issues
None. Attempt-1 Issue 1 (switch-org hidden) and Issue 2 (initial focus) are both resolved, as verified above.

Other `EntityFormDialog` callers are unchanged. `initialFocusRef` is optional, and its only use is
`initialFocusRef?.current?.focus()` after `showModal()` (`src/ui/EntityFormDialog.tsx:62`), so it is a no-op when the
prop is absent. The effect deps stay `[open]`. `rg initialFocusRef src` finds only `EntityFormDialog.tsx` and
`ReportDialog.tsx`. `DialogField`'s prop type changed from `InputHTMLAttributes<HTMLInputElement>` to
`ComponentPropsWithRef<"input">`, a superset that only adds `ref`. Typecheck and `kit.test.tsx` are green, and no
other dialog uses `autoFocus` (only `OrgPickerView` / `ProfileView`, which are not dialogs).

### Rules (CLAUDE.md)
No violations. R1 `check:layers` clean. R3/R6/R7/R2 do not apply (no env, server, route or migration). R4: every
attempt-2 change is in plan files and was required by the review. R5: checks green, and the header change has a unit
test.

### Blockers from review agents
None (no review trigger path changed in attempt 2; security-review.md attempt 1 had no blockers).

### Nits (do not block)
- `initialFocusRef` has no unit test. The static-markup test setup cannot see focus, so the browser check above is the
  evidence. A jsdom test with `showModal` stubbed would be nice later.
- impl-log attempt 2 calls the font fallback "as in the reviewer's run". My attempt-1 run did have DM Sans loaded. The
  harness `dist/media` was lost when they rebuilt. This does not change any result.
- Attempt-1 nits (UTF-16 `maxLength` vs code points; whitespace-only summary) still stand.

### Follow-ups (out of scope)
- Mobile header layout (overflow menu) so Credits / org name are not clipped at ≤ 414 px for multi-org members and at
  360 px for everyone.
- Ming: confirm A1-A5 against the real org-admin-api after merge.
