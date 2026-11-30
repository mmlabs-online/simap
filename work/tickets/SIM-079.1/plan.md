Status: READY

# Plan — SIM-079.1: Report a problem from inside the app (slice 1 of 3: header entry, text report, technical details)

## Scope summary
Scope sources quoted:

- `docs/spec-v1.md` SYS-05 (l.666-681):
  - "Any signed-in member (every tier) can send a problem report from a "Report a problem" icon button (`bug_report`)
    in the app header, next to the theme toggle, at every width (not in the sidebar), and from a "Report this problem"
    button on error screens, which prefills the error code and request id."
  - "The report form has a short summary, details, a type (something is broken / looks wrong / other), up to 5 images
    […] and "Include technical details" (on by default, shown before sending): page path, app version, browser,
    viewport, time, tier, error code and request id when known. It never sends tokens, page content or seat, device or
    member data. Field limits follow the org-admin-api contract."
  - "simap stores nothing and has no report route: the browser sends the report straight to org-admin-api
    (`POST /api/v1/auth/bug-reports`, then one `POST …/attachments` per image) with the Identity session cookie and
    `X-MM-App`, as the other Identity calls do".
  - "On success the reporter sees the reference returned by org-admin-api; on failure (including a rejected image) the
    form keeps the text and images so they can be sent again. There is no report history or status in simap."
- `work/decisions.md` D90 (amends D89): "the browser calls `POST /api/v1/auth/bug-reports` and `…/attachments`
  directly with the Identity session cookie and `X-MM-App` (auth class `cookie`, like the other Identity calls); simap
  has no report route and no app key for it, and keeps the "stores nothing" rule; reporter and app come from the
  session and header; org-admin-api rate-limits."
- `docs/requests/org-admin-api-bug-reports.md` (contract): "Every request needs the `mm_device` cookie
  (`credentials: "include"`), an `Origin` listed in the app's `apps.origins`, and the header `X-MM-App: <key>`.";
  create = "201 `BugReportCreated` […] Errors: 401 / 403 / 422 / 429."
- Ticket rules: R1 (ui → lib only), R3 (no secrets in the client bundle), D36 (copy in `src/ui/copy/report.ts`).

**This plan covers slice 1 only** (see `## Split proposal`): the header button, the report dialog with summary,
details, type and technical details, the create call, error mapping and the success reference. Images (SIM-079.3) and
the "Report this problem" buttons on error screens (SIM-079.4) are later slices that plug into what this slice builds
(`openReport(prefill)` and the contract module).

## Acceptance criteria → verification
Ticket ACs, reduced to this slice. The parts that move to the follow-up slices are marked → SIM-079.3 / SIM-079.4.

| # | Criterion (slice 1) | How the reviewer verifies it |
|---|---|---|
| 1 | A signed-in member of every tier sees the "Report a problem" icon button in the app header (desktop and 390 px), not in the sidebar. (Error-screen button → SIM-079.4.) | `AppShellView.test.tsx › report button: shown for every tier, in the header not the nav, absent when signed out`; Playwright step B1/B2 (desktop 1280x800 and 390x844: button visible, 44 px, no horizontal page scroll). |
| 2 | The form validates summary / details / type within the contract limits, shows the technical details before sending, and sends them only when the box is ticked. (Image refusals → SIM-079.3.) | `validate/report.test.ts`, `report/tech-details.test.ts`, `report/contract.test.ts › omits context when unticked`, `ReportDialog.test.tsx › preview lists exactly the values sent`; Playwright B3 (expand "What will be sent", untick, send, inspect the intercepted body). |
| 3 | Sending makes exactly one `POST {identityBase}/auth/bug-reports` with `credentials: "include"` and `X-MM-App: simap`, no `Authorization`; simap adds no server route and writes nothing to its database. (Attachment uploads → SIM-079.3.) | `reportClient.test.ts › create: one call, cookie mode headers, no bearer, no retry on 401`; `git diff --stat main` shows no file under `src/app/api/**`, `src/server/**`, `db/**`; Playwright B4 (exactly one intercepted request). |
| 4 | Success shows the returned reference; 401 / 403 / 422 / 429 and network errors show plain-English messages and keep the text. (Image keep/retry → SIM-079.3.) | `report/errors.test.ts`, `report-state.test.ts › keeps the form on every failure, never re-creates after success`, `ReportDialog.test.tsx › success shows the reference`; Playwright B5 (mock returns 201 / 401 / 403 / 422 / 429 / abort in turn). |
| 5 | No token, report text or personal data is logged or sent anywhere but org-admin-api. | `rg -n "console\." src/lib/report src/ui/report src/lib/validate/report.ts` returns nothing; `reportClient.test.ts › only calls the Identity base URL`; `contract.test.ts › body has no token or member/seat/device fields`; review of the diff. |
| 6 | CSP unchanged: the report URL shares the Identity origin. | `reportClient.test.ts › report origin equals identityOriginFrom(base)` for the prod base and a localhost dev base; `src/proxy.ts` and `src/lib/security/headers.ts` absent from the diff. |

**Checks (R5):** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

**Browser check at review (Playwright, recorded in review.md).** Playwright is not a repo dependency; the reviewer runs
it ad hoc, as in SIM-078. `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm seed:dev`,
`pnpm dev:token`, `pnpm dev`. Mock org-admin-api with `page.route("**/api/v1/auth/bug-reports", …)` (all requests
intercepted, none reach a real service). Then:
- B1 Desktop 1280x800, every seeded tier you can sign in as with the dev token (at least Admin and User): the
  `bug_report` button sits right before the theme toggle in the header; no report entry in the nav.
- B2 390x844: same button visible and fully on screen, no horizontal page scroll (`document.documentElement.scrollWidth
  <= innerWidth`), org name truncates. Open the dialog: at 390x667, with the preview expanded, the body scrolls and
  "Send report" stays reachable.
- B3 Fill in a summary with Vietnamese diacritics ("Bản đồ phòng không tải được"), expand "What will be sent", compare
  each line with the intercepted request body's `context`; untick "Include technical details", send again (new
  dialog): no `context` key.
- B4 Count intercepted requests per Send: exactly 1; headers include `x-mm-app: simap`, no `authorization`;
  `request.postDataJSON()` matches the field names in `src/lib/report/contract.ts`.
- B5 Mock answers in turn: 401, 403, 422, 429 (`Retry-After: 120`), `route.abort()` (network): each shows its message,
  the text stays, Send works again. Then 201 `{ "id": "<uuid>", "reference": "BR-1234" }`: the dialog shows "BR-1234"
  and Done; Done closes the dialog and focus returns to the header button. Press Esc while the mock delays a 201 by
  3 s: the dialog stays open.

## Ming verification after merge
- Against the real org-admin-api (production simap, and `http://localhost:3000` if Ming wants local reports): a report
  arrives in the staff list (`GET /api/v1/bug-reports`) with the right reporter, app `simap`, summary, details, type and
  `context`; the reference shown in simap matches. This confirms the assumed field names (A1-A4), CORS / `apps.origins`
  for simap's origin and that every simap member is a member of the simap app.
- A real 429 after several quick reports shows the "try again later" message.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/report/contract.ts` (new) | The **only** place holding the assumed org-admin-api shapes: `REPORT_PATHS.create` (`/auth/bug-reports`, relative to the Identity base that already ends in `/api/v1`), `REPORT_TYPES` (`broken`, `looks_wrong`, `other`), `REPORT_LIMITS` (summary/details/context lengths), `CONTEXT_KEYS`, `toRequestBody(report, tech, accountId)` (field names), `readCreated(json)` (→ `{ id, reference }`). Header comment: "Assumed; confirm against org-admin-api docs/consumers.md (SIM-079.1 plan A1-A5)". | A correction from Ming changes one file and its test. | No |
| `src/lib/report/contract.test.ts` (new) | Body shape, limits exported, `readCreated` variants. | R5 | No (test) |
| `src/lib/validate/report.ts` (new) | `validateReport({ summary, details, type })`: NFC + trim, length by code points against `REPORT_LIMITS`, summary required, type in `REPORT_TYPES`; returns `{ ok, value }` or per-field error keys. | Pure validation (rule 6, CLAUDE.md validators in `src/lib/validate/`). | No |
| `src/lib/validate/report.test.ts` (new) | See Tests. | R5 | No (test) |
| `src/lib/report/tech-details.ts` (new) | `buildTechDetails({ pathname, appVersion, userAgent, viewport, openedAt, tier, errorCode })` → ordered `{ key, value }[]`; pathname stripped of `?`/`#`, values capped at `REPORT_LIMITS.contextValueMax`, `errorCode` kept only if it matches `^[a-z0-9_]{1,64}$`, time as UTC ISO (`toISOString()`). The preview renders this array and `toRequestBody` serialises the same array. | "Shown before sending" must equal what is sent; no tokens or data in the path. | No |
| `src/lib/report/tech-details.test.ts` (new) | See Tests. | R5 | No (test) |
| `src/lib/report/errors.ts` (new) | `reportErrorFrom(status, headers, json)` → `ReportError { kind: "session" \| "email_unverified" \| "not_member" \| "forbidden" \| "invalid" \| "rate_limited" \| "unknown", retryAfterSeconds? }` by HTTP status first (401, 403, 422, 429, other), 403 sub-kind from `error.code` (`email_unverified`, `not_member`) when present; `Retry-After` header (digits, capped at 86400). `networkReportError()` → `{ kind: "network" }`. Never reads or returns server text. | `toAuthError` drops the status (`src/lib/identity/errors.ts:49`), so it cannot tell 401 from 403 for unlisted codes. | No |
| `src/lib/report/errors.test.ts` (new) | See Tests. | R5 | No (test) |
| `src/ui/report/reportClient.ts` (new) | `createReportClient({ baseUrl, app, fetchFn })` → `{ create(body): Promise<{ ok: true; created: { id: string \| null; reference: string \| null } } \| { ok: false; error: ReportError }> }`. Never throws. `fetch(baseUrl + REPORT_PATHS.create, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-MM-App": app }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(15000) })`. No retry, no `Authorization`, no logging. Same pattern as `identityClient.ts:122-154` but a sibling file (keeps `IdentityClient` unchanged; slice 2 adds `upload` here). | AC3, AC5; `identityClient.post` is private and JSON-only. | No |
| `src/ui/report/reportClient.test.ts` (new) | Fake fetch; see Tests. | R5, AC6 | No (test) |
| `src/ui/report/report-state.ts` (new) | Pure flow: `ReportForm` (`type`, `summary`, `details`, `includeTech`), `ReportPhase` (`editing` with `fieldErrors` / `error`, `sending`, `sent` with `reference`), `submitReport({ form, tech, accountId, create })` → next phase (validate → `toRequestBody` → `create` once → `sent` or `editing` + error, form untouched). | Logic out of components (no DOM test library, D2). | No |
| `src/ui/report/report-state.test.ts` (new) | See Tests. | R5 | No (test) |
| `src/ui/report/ReportDialog.tsx` (new) | Presentational + local state on `EntityFormDialog` (`scrollable`, `dismissible={phase !== "sending"}`, `submittingLabel`): Type (`DialogSelect`, icon `category`, default `broken`), Summary (`DialogField`, `maxLength`, required, counter), Details (`DialogTextarea`, 5 rows, counter), "Include technical details" (`DialogCheckbox`, default on) and a native `<details><summary>` "What will be sent" rendering the `buildTechDetails` array as a `<dl>` (hidden when unticked; prefilled error code shown as its line). Success phase: "Thanks — report sent." + "Reference: <ref>" (`font-mono`, `select-all`), Done button only (`showCancel={false}`); no reference → "Thanks — report sent." alone. Props: `open`, `tech` (the snapshot), `onSend(form) => Promise<ReportPhase>`, `onClose`. A `busy` ref blocks a second submit. | AC1-AC4. | No |
| `src/ui/report/ReportDialog.test.tsx` (new) | `renderToStaticMarkup` of each phase (initial state injected via an `initial` prop for tests). | R5 | No (test) |
| `src/ui/report/ReportProvider.tsx` (new) | `"use client"`. Context `{ openReport(prefill?: { errorCode?: string }) }` + `useReport()` (no-op default). On open: snapshot `buildTechDetails` from `usePathname()`, `APP_VERSION`, `navigator.userAgent`, `innerWidth x innerHeight`, `new Date()`, `useSession().tier`, `prefill.errorCode`. On send: `getAuthRuntime()` → `report.create`, `store.accountId()` (as `InvitePeople.tsx:67` does at click time). Renders `ReportDialog` when open (form state discarded on close). | Single mount, reachable from the header now and error screens in SIM-079.4. | No |
| `src/ui/copy/report.ts` (new) | All strings: header label "Report a problem", dialog title/subtitle, field labels, type option labels, counter text, checkbox label, "What will be sent", context line labels per `CONTEXT_KEYS`, "Send report", "Sending…", success text, "Reference", "Done", field errors, one message per `ReportError.kind` (401: "Your session has ended. Sign in again, then send the report."; 403 / `email_unverified` / `not_member`; 422: "Some of the report was not accepted. Check the fields and try again."; 429: "Too many reports. Try again in N minutes." / "later" without Retry-After; network: "Could not reach the report service. Check your connection and try again. If it was only slow, the report may already have arrived."; unknown). | D36. | No |
| `src/ui/EntityFormDialog.tsx` | Optional props, defaults keep today's behaviour: `submittingLabel` (default `kitCopy.saving`), `dismissible` (default `true`; `false` = Esc and scrim ignored, Cancel disabled), `showCancel` (default `true`), `scrollable` (default `false`; `true` = dialog `max-h-[calc(100dvh_-_2*var(--space-5))]`, form `min-h-0 overflow-y-auto`, footer `sticky bottom-0 bg-surface border-t border-divider`). New kit fields `DialogTextarea` (FIELD_BOX look, `resize-y`) and `DialogCheckbox` (44 px target, label wraps input). Lines 15-108, add after 155. | Send must stay reachable at 390 px; no close mid-send (duplicate report risk). | No |
| `src/ui/kit.test.tsx` | Defaults unchanged (existing tests untouched); new props and fields render. | R5 | No (test) |
| `src/ui/AppShellView.tsx` | New optional prop `onReport?: () => void`. Insert before `<ThemeToggle />` (l.165): `{session && <IconButton icon="bug_report" label={reportCopy.open} onClick={onReport} disabled={!onReport} />}`. No responsive hiding. If B2 shows overflow, apply in order: left cluster wrapper `min-w-0 overflow-hidden`; version label `hidden sm:inline`. | AC1. | No |
| `src/ui/AppShellView.test.tsx` | New cases, see Tests. | R5 | No (test) |
| `src/ui/AppShell.tsx` | Wrap `ShellWithBadge` in `ReportProvider` (inside the existing providers, l.43-51); `ShellWithBadge` passes `onReport={() => openReport()}`. | Wiring; keeps `AppShellView` presentational (`/dev/shell` passes nothing, so the button renders disabled there). | No |
| `src/ui/auth/runtime.ts` | Add `report: ReportClient` to `AuthRuntime` (l.8-13), built in `getAuthRuntime()` from the same `baseUrl` and `APP_KEY` (l.30-35). | One source for the Identity base URL → same origin as `connect-src`. | No (`src/ui/auth/**` is not in `risk-tiers.yml` `high:`; `src/lib/identity/config.ts` is High via `**/config.*` and is **not** touched) |
| `src/lib/icons.ts` | Add `"bug_report"` between `"block"` and `"category"` (alphabetical; `icons.test.ts` checks order). | `Icon` only accepts listed names; the font subset URL is built from the list. | No |
| `docs/requests/org-admin-api-bug-reports.md` | One line under "Not yet known in simap": "Assumed by SIM-079.1 until confirmed: `src/lib/report/contract.ts` (plan A1-A5)." | Ming confirms or corrects in one place. | No (docs) |

Not touched: `src/proxy.ts`, `src/lib/security/headers.ts`, `src/lib/identity/config.ts`, `src/ui/auth/identityClient.ts`,
`src/lib/identity/errors.ts`, `src/lib/api/fetch.ts`, anything under `src/app/**`, `src/server/**`, `db/**`.
**No High path is touched**, so the plan-approval gate (`high-paths+P1`) does not apply to this P2 ticket.

## Data model / migration
None. simap stores nothing about reports (D90).

## API contract
No simap endpoint is added or changed. Outbound call from the browser (org-admin-api ADM-028; shapes marked *assumed*
live only in `src/lib/report/contract.ts`):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `{identityBase}/auth/bug-reports` (= `https://api.mmlabs.online/api/v1/auth/bug-reports` in production) | `credentials: "include"` (`mm_device` cookie), `X-MM-App: simap`, `Content-Type: application/json`; body *assumed* `{ "summary": string, "details": string, "type": "broken" \| "looks_wrong" \| "other", "context"?: { "page_path", "app_version", "browser", "viewport", "occurred_at", "tier", "error_code"? : string }, "account_id"?: uuid }` | 201 `BugReportCreated`, *assumed* `{ "id": uuid, "reference"?: string, … }` (extra fields ignored) | 201; 401 / 403 / 422 / 429 (contract); others → generic | org-admin-api: verified email + member of app `simap`; reporter from the session, app from the header |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/report.test.ts › accepts a valid report and returns NFC-trimmed values` | happy path |
| `… › keeps Vietnamese diacritics (NFD input comes back NFC, same letters)` | Domain focus |
| `… › counts length in code points: exactly summaryMax passes, +1 fails; same for details` | limits |
| `… › summary empty or whitespace-only is required; details may be empty` | required fields, empty fields |
| `… › type outside REPORT_TYPES is refused` | enum |
| `src/lib/report/contract.test.ts › toRequestBody uses the assumed field names and the type key` | A1 |
| `… › omits context when technical details are off; includes every tech line when on` | AC2 |
| `… › adds account_id only when an account id is known` | A3 |
| `… › body never carries a token, email, org, seat, device or member field` | AC5 |
| `… › readCreated: reference preferred, else id, else nulls for an unreadable body` | A2 |
| `src/lib/report/tech-details.test.ts › lines in fixed order, time is UTC ISO with Z` | UTC vs UTC+7 |
| `… › pathname loses query and fragment (/accept-invitation?token=x#y → /accept-invitation)` | AC5 privacy |
| `… › error code kept only when it matches the code pattern; absent → no line` | prefill, privacy |
| `… › long user agent is cut to contextValueMax` | limits |
| `src/lib/report/errors.test.ts › 401 → session; 403 → forbidden / email_unverified / not_member by code; 422 → invalid; 429 → rate_limited with Retry-After seconds (header, capped; missing → undefined); 500 / unreadable → unknown` | AC4 |
| `… › never returns server-provided message text` | AC5 |
| `src/ui/report/reportClient.test.ts › create: one call to baseUrl + /auth/bug-reports with POST, credentials include, X-MM-App simap, JSON content type, cache no-store, a signal, no Authorization header` | AC3, AC5 |
| `… › 401 response: exactly one fetch call (no retry), error kind session` | ticket note "does not send a report twice" |
| `… › fetch rejects (network / timeout) → kind network, no second call` | AC4 |
| `… › 201 with an unreadable body → ok with null id and reference (never a failure that invites a resend)` | duplicate guard |
| `… › report origin equals identityOriginFrom(base) for IDENTITY_BASE_PROD and http://localhost:4000/api/v1` | AC6 (CSP unchanged) |
| `src/ui/report/report-state.test.ts › invalid form → editing with field errors, create not called` | AC2 |
| `… › create called once with the built body; success → sent with reference` | AC3, AC4 |
| `… › each failure kind → editing with that error and the form values unchanged` | AC4 |
| `… › includeTech false → body has no context` | AC2 |
| `src/ui/report/ReportDialog.test.tsx › initial: type, summary (maxLength, required), details (maxLength), checkbox checked, "What will be sent" lists every tech value` | AC2 |
| `… › unticked: no preview values rendered` | AC2 |
| `… › error phase: role=alert message, fields keep their values` | AC4 |
| `… › sent phase: reference text and Done, no Cancel` | AC4 |
| `src/ui/AppShellView.test.tsx › report button: aria-label "Report a problem" for admin, manager and user tiers; not inside <nav>; absent when session is null; rendered before the theme toggle` | AC1 |
| `src/ui/kit.test.tsx › EntityFormDialog: submittingLabel, dismissible=false disables Cancel, showCancel=false, scrollable classes; DialogTextarea and DialogCheckbox render label and value` | kit changes |
| existing `src/lib/icons.test.ts` (unchanged) | `bug_report` sorted and snake_case |

## Approach
1. `icons.ts`: add `bug_report`.
2. Pure lib: `contract.ts` (assumptions in one place) → `validate/report.ts` → `tech-details.ts` → `errors.ts`, each with its
   test. lib imports lib only (R1).
3. `reportClient.ts` (fetchFn-injected, cookie mode, no retry, 15 s timeout, never throws) + test; add `report` to
   `AuthRuntime` in `runtime.ts`. It is not routed through `apiFetch` (`src/lib/api/fetch.ts`), whose 401 resend would
   repeat a write (R7 note).
4. `report-state.ts` + test.
5. `EntityFormDialog.tsx` optional props and the two kit fields; extend `kit.test.tsx` without changing existing cases.
6. `copy/report.ts`, `ReportDialog.tsx` + test, `ReportProvider.tsx`.
7. `AppShellView.tsx` button + test; `AppShell.tsx` wiring.
8. Docs line; run the checks; leave the Playwright run to the reviewer.

Rules: R1 — new code lives in `src/ui/report/**` (ui → ui, lib) and `src/lib/**` (lib → lib); no `src/server` import;
`pnpm check:layers` proves it. R3 — no env read added (the base URL comes from the existing `getAuthRuntime()`), no key,
no `console.*` in new files. R4 — files listed above only. R5 — tests listed above. R6/R7 — no route handler or query.
Duplicate-report guard: Send disabled and a busy ref while sending; the dialog cannot be dismissed while sending; no
automatic retry; after a 2xx the dialog never offers Send again.

## Specialist input used
- frontend #1 (sibling `reportClient.ts`, fetchFn injection, no retry, timeouts): **adopted**.
- frontend #2 / ux Findings CSP: **adopted** — same origin, no CSP/proxy change, pinned by a test.
- frontend #3 / ux #1 (dialog owned by `AppShell`, view gets a callback): **adopted**; placement before the theme
  toggle (ux) rather than after (frontend), so it sits next to it and inside the session guard.
- frontend #4 / ux #7 (keep the report id, retry only images): **deferred to SIM-079.3** with images; slice 1 never
  re-creates after a 2xx.
- frontend #5 (map by status in the report client, do not touch shared `toAuthError`): **adopted** (`lib/report/errors.ts`).
- frontend #6 (image checks, reject 0-byte files): **deferred to SIM-079.3**.
- frontend #7 / ux #6 (pathname only, no logging): **adopted**.
- ux #2 (390 px fallbacks): **adopted** as ordered fallbacks, gated by Playwright B2.
- ux #3 (scrollable body, pinned footer, `submittingLabel`, `dismissible`): **adopted** as opt-in props.
- ux #4 (field order, `DialogTextarea`, `DialogCheckbox`, counters): **adopted**; counters are not live regions.
- ux #5 (image picker): **deferred to SIM-079.3**.
- ux #8 (toast vs success panel): **success panel adopted** — no toast infrastructure exists, a toast can vanish before
  the reference is copied, and the spec only requires that "the reporter sees the reference". See A7.
- ux #9 / frontend "error screens": **deferred to SIM-079.4**; `openReport({ errorCode })` and the tech-details
  `error_code` line are built now. Request id dropped (A6).
- ux #10 (accessibility): adopted where the kit allows: `required` + `aria-invalid` + `aria-describedby` on field errors,
  one `role="alert"` for submit errors, `<details>` for the preview; initial focus on Summary via `autoFocus`.
- ux #11 `AbortController` on close: **rejected** for slice 1 — the dialog cannot close while sending, and the provider
  lives in the persistent `(app)` layout; the 15 s timeout bounds the call.

## Assumptions
Contract (org-admin-api `docs/consumers.md` is not in this repo and was not reachable; all of A1-A5 live only in
`src/lib/report/contract.ts` so a correction is a one-file change plus its test). **Ming: confirm or correct A1-A5.**
- **A1 Request body names:** `summary` (string), `details` (string, may be empty), `type` (`broken` \| `looks_wrong` \|
  `other`), optional `context` object of strings with keys `page_path`, `app_version`, `browser`, `viewport`
  (`"390x844"`), `occurred_at` (UTC ISO), `tier` (`admin` \| `manager` \| `user`), `error_code` (only when known).
  These follow the SYS-05 / D89 vocabulary that org-admin-api was asked to implement. If org-admin-api has no
  `context` field, the fallback is to append the same lines as a plain-text block to `details` (one-function change in
  `toRequestBody`).
- **A2 `BugReportCreated`:** JSON with `id` (string, UUID) and maybe `reference` (short human string). simap shows
  `reference` when present, else `id`; with neither, "Thanks — report sent." without a reference. Other fields ignored.
- **A3 `account_id`:** every other `cookie`-mode Identity POST in simap sends `account_id` (the `mm_device` cookie can
  hold several accounts; `identityClient.ts:221-304`). The body includes `account_id` from `store.accountId()` when
  known and omits it otherwise. If org-admin-api rejects unknown fields with 422, drop it in `toRequestBody`.
- **A4 Limits:** summary 1-200 code points, details 0-5000, each context value ≤ 500, counted after NFC + trim.
- **A5 Error body:** the Identity shape `{ "error": { "code", "details"? } }`; 429 carries `Retry-After` (seconds).
  simap maps by HTTP status first, so a different body shape only loses the 403 sub-messages.
Product and wording:
- **A6 Request id: simap has none.** No simap response carries one (`ApiErrorBody` in `src/lib/api/error.ts` is
  `{ error: { code } }`) and adding one would change route handlers and `src/server/http/**` (High, out of scope).
  Proposed wording (the orchestrator records it for Ming): SYS-05 bullet 1 "which prefills the error code and request
  id" → "which prefills the error code"; bullet 2 "error code and request id when known" → "error code when known";
  ticket Scope and AC1 the same. A server request id, if wanted, is its own ticket.
- **A7 Success panel instead of a toast.** Ticket Scope wording "Success: dialog closes, toast "Thanks — report sent"
  with the reference" → "Success: the dialog shows "Thanks — report sent" and the reference, with a Done button that
  closes it". The spec needs no change.
- **A8 Error code follows the checkbox.** It is one of the technical details (SYS-05 bullet 2 lists it there); when
  "Include technical details" is off it is not sent. Used from SIM-079.4.
- **A9 "Time"** is when the dialog opened (the snapshot the preview shows), in UTC ISO; it is what is sent.
- **A10 Dev token (`pnpm dev`, DevGate):** the button shows (a session exists) but the browser usually has no Identity
  cookie, so a real send gets 401 → "Sign in again" message. Accepted: the review check mocks org-admin-api, and real
  sends are Ming's step after merge.
- **A11 CORS:** existing `cookie`-mode calls from simap's origin already send `X-MM-App` + JSON (preflighted), so the
  create call needs nothing new from org-admin-api if its CORS is global; confirmed in Ming's post-merge check.
- **A12 Closing the dialog** (Cancel, Esc, scrim, Done) discards the draft; only failures keep it (as the ticket asks).
- **Hotspots:** no other open ticket (`IN_PROGRESS`, `REVIEW`, `DONE`) edits these files; SIM-020 (DONE) lists
  `src/ui/auth/identityClient.ts` as not touched and this plan does not touch it either. SIM-079.3 and SIM-079.4 will
  edit `ReportDialog.tsx`, `ReportProvider.tsx`, `reportClient.ts` and `copy/report.ts` after this merges.
- Size: about 650 production lines plus about 400 test lines, above the ~400-line guide. It is the smallest slice that
  gives members a working report path (entry → send → reference); splitting further would ship code with no entry point.

## Blocking questions
None. The contract shapes (A1-A5) would change the request, not the plan, and are isolated in one module; Ming
confirms them in the approval round or after merge (`## Ming verification after merge`).

## Split proposal
The ticket (header entry, text form, images with per-image retry, error-screen entries) is well above one
implement/review cycle. Three slices:
1. **SIM-079.1 (this plan):** header button, `ReportProvider` / `openReport(prefill)`, dialog with type / summary /
   details / technical details + preview, create call, error mapping, success reference. Covers ticket AC1 (header part),
   AC2 (text and technical details), AC3 (create call), AC4 (text), AC5.
2. **SIM-079.3 Images in the report (Depends on SIM-079.1):** picker (PNG / JPEG / WebP / GIF, ≤ 5 MB, ≤ 5, 0-byte
   refused) with previews and remove (object URLs revoked), `reportClient.upload(reportId, file)` (raw `File` body, no
   manual `Content-Length`, `Content-Type: file.type`, 60 s timeout), sequential upload after the create, the "report
   sent, N images not uploaded" state with per-image retry that never re-creates the report, upload-window-closed message
   (404/409/410 assumed), 413/415 messages. Covers ticket AC2 (image refusals), AC3 (uploads), AC4 (image keep/retry).
3. **SIM-079.4 "Report this problem" on error screens (Depends on SIM-079.1):** a `ReportProblemButton` using
   `openReport({ errorCode })` in the map load error (`src/ui/roomlayout/RoomMapSection.tsx:53-63`), the rooms list load
   error (`src/ui/rooms/RoomsView.tsx:54-63`) and a new `src/app/(app)/error.tsx` route error view (client component,
   inside the shell; fixed code `render_error`, never `error.message`). Covers ticket AC1 (error-screen part).
