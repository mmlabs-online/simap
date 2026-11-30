# Consult — frontend-developer (SIM-079.1, 2026-11-30)

## Findings (SIM-079.1 consult, frontend)

**Identity client reuse**
- `src/ui/auth/identityClient.ts` `post()` is private, JSON-only (`Content-Type: application/json`, `JSON.stringify(body)`), and the `IdentityClient` interface has one method per endpoint. It cannot send a raw image body, so it needs new code. `cookie` mode is `credentials: "include"` plus `X-MM-App`. Base URL comes from `getAuthRuntime()` (`src/ui/auth/runtime.ts`), which is `https://api.mmlabs.online/api/v1` in production. Paths in the contract are `/auth/bug-reports...` relative to that base. `AuthError` mapping (`src/lib/identity/errors.ts` `toAuthError`) whitelists server codes. 422 maps to `validation_error` and 429 maps to `rate_limited` with `retryAfterSeconds`. A 401 or 403 with an unlisted code becomes `unknown`, and the HTTP status is discarded (the `_status` argument is unused). Bug-report 401, 403, 422 and 429 need status-based mapping, or code mapping if org-admin-api uses the whitelisted codes. This needs checking against consumers.md.
- **No 401 retry exists in `identityClient`.** The retry-once logic lives only in `createApiFetch` (`src/lib/api/fetch.ts`), for `/api/*` calls with a bearer token. It refuses anything that is not `/api/`, so it cannot reach org-admin-api. If the report calls go through `client.*` methods, nothing is sent twice. Do NOT route them through `apiFetch`. Also do not add a retry to the new methods. POST is non-idempotent. A network error after a 201 would duplicate a report if the user clicks Send again. Mitigation: once `BugReportCreated` is received, keep the id in state and never re-POST the text. A second Send only retries the failed images.
- Recommendation: add `createBugReport(body)` and `uploadBugReportAttachment(reportId, file)` to `IdentityClient`. Alternatively, put them in a small sibling `src/ui/report/reportClient.ts` that takes the same `{baseUrl, app, fetchFn}`. The sibling avoids growing the 320-line identityClient and its interface, and it follows the same `fetchFn` injection pattern so tests can use a fake fetch. Share the `cookie` header logic only if it is cheap. A copy of 5 lines is fine.
- Raw-body upload: `fetch(url, {method:"POST", credentials:"include", headers:{"X-MM-App":app, "Content-Type": file.type}, body: file})`. Sending a `File` or `Blob` makes the browser set `Content-Length` itself, so do not set it manually (it is forbidden or ignored). Never wrap it in a stream, since that would give chunked encoding with no `Content-Length`, which the contract requires. Content-Type is advisory (the server checks content), but send the file's type. Do not use FormData. Use `encodeURIComponent(reportId)` in the path and validate the id as a UUID or non-empty before building it. Add `AbortSignal.timeout` (15 s for text, longer for an image, for example 60 s). Set `cache: "no-store"`.
- CORS: `Content-Type: image/*` and `X-MM-App` trigger a preflight. Org-admin-api's CORS must allow those headers for this origin. Ming should confirm that M-101 covers it (see open questions).

**CSP (`src/proxy.ts` is a High path)**
- `buildCsp` in `src/lib/security/headers.ts:38` sets `connect-src 'self' ${identityOrigin}`. The origin is derived from `identityBaseFrom(NEXT_PUBLIC_MM_IDENTITY_BASE)` and is `https://api.mmlabs.online` in production. The bug-report endpoints are on the same Identity host and path (`/api/v1/auth/...`). `connect-src` matches by origin, not path, so **no CSP or proxy change is needed**. The ticket stays non-High. Pin this with a test: assert that the report base URL's origin equals `identityOriginFrom(base)`. The existing `headers.test.ts` already covers the connect-src string. Image previews via `URL.createObjectURL` use `blob:`, which `img-src` already allows (`'self' data: blob:`). Do not touch `proxy.ts`.

**Header button**
- `src/ui/AppShellView.tsx` ~lines 163-192: `<div className="flex-1"/>`, then `<ThemeToggle />`, then, inside `session &&`, sync, logout and avatar. Add `<IconButton icon="bug_report" label={shellCopy.actions...}>` right after `ThemeToggle` (line 165), inside the `session &&` guard. Header tests (`AppShellView.test.tsx`) use `renderToStaticMarkup`. `IconButton` is in `src/ui/Button.tsx:77`. The `bug_report` icon must exist in `@/lib/icons` and in the sprite or icon-font subset, so check it. `AppShellView` is presentational and also used by `/dev/shell`, so add an optional `actions.reportProblem` callback, or let `AppShell.tsx` (the connected wrapper) own the dialog state and pass `onReport`. Mount the dialog in `AppShell`/`ShellWithBadge`, not in the view. This keeps the view pure and lets `renderToStaticMarkup` assert the button. The header must not overflow at 390 px: it already holds brand, version, credits, org name, switch, theme, sync, logout and avatar. Check the width and consider `shrink-0` on the button.
- The copy label goes in `src/ui/copy/report.ts` (D36). The shell label could live in `shellCopy` or reference the report copy.

**Error screens today**
- There is **no** `error.tsx`, `global-error.tsx`, `not-found.tsx` or ErrorBoundary under `src/app` or `src/ui`. The ticket's "route error view" does not exist. The existing error surfaces are inline per-feature, for example `loadFailed` strings with `apiErrorMessage(code)` in `MySeatView`, `ProfileTab`, `OrgSwitcherDialog` (`Notice kind="error"`, `src/ui/auth/fields.tsx`), `RoomMapSection`, `CheckinView`, `SeatsView` and others (about 30 files match). "Unexpected API error message" is `src/ui/copy/api.ts` `apiErrorMessage`.
- **There is no request id anywhere in simap.** `ApiErrorBody` (`src/lib/api/error.ts`) is `{error:{code,...}}` only, and no `x-request-id` or `requestId` is read or set in respond/with-auth/proxy. "Request id prefilled" has nothing to prefill unless the server adds one. Adding a header to route handlers is out of scope (R4). Plan for code-only prefill, and treat request id as optional or absent, or drop it from the ticket's wording. Flag it as a spec conflict.
- No toast component exists (grep for Toast found nothing in `src/ui`). The "Thanks — report sent" toast needs a minimal one built (a live region, `role="status"`, auto-dismiss), or reuse `Notice`. This is extra scope. Decide in the plan.
- Suggested design: a small `ReportProvider` or context in `src/ui/report/` exposing `openReport(prefill?: {code?: string})`, plus a `ReportProblemButton` for error surfaces. Adding it to about 30 inline error sites is wide, so limit the first PR to the three named surfaces (map load error in `RoomMapSection`/`RoomMap`, the generic API error message path, and a new route-level `src/app/(app)/error.tsx` only if the planner accepts new scope). Note that `error.tsx` must be a client component and sits inside the shell layout. Its `reset` and `error.digest` could serve as the code.

**Dialog**
- `EntityFormDialog` (`src/ui/EntityFormDialog.tsx`): native `<dialog>`, props `open,title,subtitle,submitLabel,submitting,error,onClose,onSubmit,children`. It takes a single `error` line, so partial image failure with a per-image retry needs extra UI in `children`. Esc and scrim click call `onClose`, so guard against closing mid-upload (confirm, or ignore while `submitting`). Memory: revoke object URLs on remove and close. Disable the Send button while submitting to stop double POSTs.

**Testability (Vitest node env, no DOM lib)**
- `vitest.config.ts` has `environment: "node"`. UI tests use `renderToStaticMarkup`, which cannot test click, file input or object URLs. Keep all logic out of components, in pure modules under `src/lib/report/` or `src/ui/report/*-state.ts`, following the repo's `*-state.ts` pattern:
  - `validateReport(fields)` (pure, in `src/lib/validate/`, NFC-preserving, trim, limits from the contract)
  - `validateImages(files: {type,size,name}[])`, which takes plain objects so no `File` is needed (Node 22 has global `File`/`Blob` anyway)
  - `buildPayload(fields, tech, includeTech)` and `buildTechDetails({path, version, ua, viewport, now, tier, code})`. The preview in the form must render the same object that is sent, which is how "exactly what is sent" is guaranteed.
  - `sendReport({client, payload, files, reportId?})`, a state machine returning `{reportId, failed:[{index,error}]}` that uploads images sequentially, with a fake `fetchFn` asserting call counts, headers (`credentials:"include"`, `X-MM-App`), `Content-Length` or body type, and that a retry only re-sends failed images and never re-POSTs the text.
  - `mapReportError(status/code)` to copy.
- Tests that a 401 does not trigger a second POST (count fake fetch calls).
- A Playwright check at review with a mocked org-admin-api (route intercept of `api.mmlabs.online`) is the only place to cover real file input, preflight-less mock, and 390 px layout.

## Recommendations
1. New `src/ui/report/reportClient.ts` (fetchFn-injected, `cookie` semantics, no retry, timeouts), or two new `IdentityClient` methods. Get the base URL from `getAuthRuntime()`. (AC3, AC5)
2. No CSP or proxy change; add a unit assertion tying the report base origin to `identityOriginFrom`. (ticket CSP clause)
3. Dialog and state mounted in `AppShell.tsx`; `AppShellView` gets only an optional callback and the icon button after `ThemeToggle`. (AC1)
4. Keep `reportId` after the POST succeeds; the second Send retries only failed images. (AC4 and no duplicate send)
5. Map errors by HTTP status, since `toAuthError` drops the status. Either extend `toAuthError` (shared, so it is risky and needs tests) or map status in the report client and return `{status, code?, retryAfterSeconds?}`. Prefer the latter.
6. Image validation by MIME plus size plus count in the browser only; the server verifies by content. Reject empty files (0 bytes). Don't trust `file.type` blank. Accept by type and extension fallback only if the contract says so.
7. State assumptions for the contract in plan.md (see questions). Do not log anything (no `console.*` of payloads or errors, R3 and AC5). Technical details contain the page path, so strip the query string and fragment (they can hold the invitation token on `/accept-invitation`, `/reset-password` and `/verify-email`). In practice, sending the pathname only is safer.

## Risks
- Duplicate report on retry after a network error or timeout when the 201 was lost. Cannot be fully prevented without an idempotency key. Tell the user "check before sending again", or accept the risk.
- Preflight and CORS on the raw image upload, and whether `apps.origins` includes localhost and the production origin (unconfirmed in the contract).
- Header overflow at 390 px; the toast and error-screen scope is bigger than the ticket assumes (no existing toast, no error boundary, no request id).
- `toAuthError` discards the status, so 401 vs 403 vs unknown-code could collapse into `unknown`.
- The upload window may expire while the user retries a failed image (needs a distinct message, probably 403 or 409/422).
- Personal data in technical details (path with tokens, user agent) leaves simap to org-admin-api, which is allowed by the ticket but shown in the preview.
- Memory and jank with 5 images at 5 MB: sequential upload, revoke object URLs.

## Open questions for Ming or the planner
1. Org-admin-api `docs/consumers.md` field names and limits for the body and `BugReportCreated` (not in this repo; I did not find it). Is the reference the `id` or a separate field?
2. Upload window length and "open" meaning; the error status or code when it has closed.
3. Is simap's production origin (and `http://localhost:3000`) in `apps.origins`, and does CORS allow `X-MM-App` and an image `Content-Type` on the attachment route?
4. Request id: simap has none. Drop it from the acceptance wording, or add a server-side id (out of scope and likely High path)?
5. Toast and a route `error.tsx`: build a minimal toast and add `src/app/(app)/error.tsx` inside this ticket, or follow-ups (R4)?
6. Does the `bug_report` icon exist in `@/lib/icons`?

Relevant files: src/ui/auth/identityClient.ts, src/ui/auth/runtime.ts, src/lib/api/fetch.ts, src/lib/identity/errors.ts, src/lib/security/headers.ts, src/proxy.ts, src/ui/AppShellView.tsx, src/ui/AppShell.tsx, src/ui/EntityFormDialog.tsx, src/ui/copy/api.ts, src/ui/AppShellView.test.tsx, vitest.config.ts, docs/requests/org-admin-api-bug-reports.md.
