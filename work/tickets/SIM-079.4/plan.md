Status: READY

# Plan — SIM-079.4: "Report this problem" on error screens

## Scope summary
- Ticket Scope: "A `ReportProblemButton` (tonal, icon `bug_report`) that opens the SIM-079.1 dialog through `openReport({ code })`. Place it in the map load error (`src/ui/roomlayout/RoomMapSection.tsx`) and the rooms load error (`src/ui/rooms/RoomsView.tsx`), and add a route-level `src/app/(app)/error.tsx` (client component inside the shell) showing a plain-English message, Retry (`reset`) and "Report this problem" with the error digest as the code. Only inside the signed-in shell; never on AuthGate/DevGate views."
- `docs/spec-v1.md` SYS-05: "... and from a "Report this problem" button on error screens, which prefills the error code ..." (request id dropped, SIM-079.1 plan A6; simap has none).
- Out of scope (ticket): the button on every inline error; a server request id.
- Already built by SIM-079.1/.3 (read from the code): `useReport().openReport(prefill?: { errorCode?: string })` in `src/ui/report/ReportProvider.tsx:13-21` (no-op default context; does nothing without a session); `buildTechDetails` keeps `errorCode` only if it matches `^[a-z0-9_]{1,64}$` and the dialog shows it in "What will be sent" and sends it only when "Include technical details" is ticked (A8). `reportCopy` lives in `src/ui/copy/report.ts`.
- Note: the ticket says `openReport({ code })`; the real prop name is `errorCode`. Use `errorCode`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The map load error, the rooms load error and the new route error view show "Report this problem". | `RoomMapSection.test.tsx › error state shows Report this problem`; `RoomsView.test.tsx › error state shows Report this problem`; `RouteErrorView.test.tsx › shows message, Retry and Report this problem`; the button is absent in `loading`/`ready` states (same tests). |
| 2 | It opens the report dialog with the error code in the technical details (sent only when the box is ticked). | `ReportProblemButton.test.tsx › click calls openReport({ errorCode })` (stub context provider, direct `onClick` prop call via element tree); `route-error.test.ts` for the code; existing `tech-details.test.ts` / `contract.test.ts › omits context when unticked` already cover "sent only when ticked". Browser (Playwright, ad hoc as in SIM-079.1 B1-B5): force a map load error and a thrown route error, click the button, expand "What will be sent", see the `error_code` line. |
| 3 | The route error view offers Retry and keeps the shell; nothing appears outside the signed-in shell. | `RouteErrorView.test.tsx › Retry button calls reset`; Playwright: thrown error under `(app)` still shows header and nav and Retry re-renders; `rg -n "ReportProblemButton" src` shows use only in `RoomMapSection`, `RoomsView`, `RouteErrorView` (none under `src/ui/auth/**`); `src/app/(app)/error.tsx` sits below `AuthGate` + `AppShell` in `(app)/layout.tsx`, so it cannot render in the gate views. |

**Checks (R5):** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- In production simap, an induced load failure shows the button and a received report carries `error_code` in its context (needs the real org-admin-api, same as SIM-079.1).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/report/ReportProblemButton.tsx` (new) | `ReportProblemButton({ errorCode?: string, size? })`: `Button variant="tonal" size="sm" icon="bug_report"`, label `reportCopy.reportThis`, `onClick={() => openReport({ errorCode })}` via `useReport()`. No `"use client"` needed beyond what `Button`/context need: add `"use client"` since it uses a hook. | The shared button the scope asks for. | No |
| `src/ui/report/ReportProblemButton.test.tsx` (new) | Static markup: label, icon, tonal; click handler calls `openReport` with the code. | R5 | No (test) |
| `src/ui/report/RouteErrorView.tsx` (new) | `"use client"`. `RouteErrorView({ digest, reset })`: `Card` with `<h1>` "Something went wrong" (copy), plain message, `Button` Retry (`onClick={reset}`), `ReportProblemButton errorCode={routeErrorCode(digest)}`. Never renders `error.message`. Uses `role="alert"` on the message. | Keeps `src/app/(app)/error.tsx` thin (pages may import ui only via `@/ui`); testable without Next. | No |
| `src/ui/report/RouteErrorView.test.tsx` (new) | See Tests. | R5 | No (test) |
| `src/lib/report/route-error.ts` (new) | `routeErrorCode(digest: string \| undefined): string` → digest lowercased if it matches `^[a-z0-9_]{1,64}$`, else `"render_error"`. Pure. | Digest is server-made; must satisfy the tech-details code pattern or the line is dropped. | No |
| `src/lib/report/route-error.test.ts` (new) | See Tests. | R5, rule 6 | No (test) |
| `src/app/(app)/error.tsx` (new) | `"use client"`; `export default function Error({ error, reset })` renders `<RouteErrorView digest={error.digest} reset={reset} />` imported from `@/ui`. Sits inside `(app)/layout.tsx` (AuthGate > AppShell), so the shell and `ReportProvider` stay mounted. | Route-level error view. | No |
| `src/ui/index.ts` | Add `export { RouteErrorView } from "./report/RouteErrorView";` | Pages import ui through the barrel (as `(app)/layout.tsx` does). | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | In the `failure` block (l.81-90), add `<ReportProblemButton errorCode={state.errorCode ?? "internal"} />` next to Retry (wrap both in `flex flex-wrap gap-2`). | Scope. | No |
| `src/ui/rooms/RoomsView.tsx` | In the error `Card` (l.54-63), same button with `errorCode ?? "internal"` next to Retry. | Scope. | No |
| `src/ui/roomlayout/RoomMapSection.test.tsx`, `src/ui/rooms/RoomsView.test.tsx` | Add error-state assertions; existing cases untouched. | R5 | No (test) |
| `src/ui/copy/report.ts` | Add `reportThis: "Report this problem"` and `routeError: { title, message, retry }` ("Something went wrong", "This page could not be shown. Try again; if it keeps happening, report it.", "Try again"). | D36 | No |

No High path is touched (`src/app/**`, `src/ui/**`, `src/lib/**` are not in `risk-tiers.yml` `high:`), so the plan gate does not apply to this P2 ticket. Not touched: `AppShell*`, `ReportProvider`, `ReportDialog`, `src/ui/auth/**`, `src/proxy.ts`, `src/server/**`.

## Data model / migration
None.

## API contract
None. No simap endpoint added or changed; the report call is the existing browser-to-org-admin-api create from SIM-079.1.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/report/route-error.test.ts › digest "1234567890" kept` | AC2 |
| `… › undefined, empty, uppercase-with-spaces/symbol digest, 65+ chars → "render_error" (uppercase hex lowercased and kept)` | privacy and pattern edge cases |
| `src/ui/report/ReportProblemButton.test.tsx › renders tonal button with bug_report icon and "Report this problem"` | AC1 |
| `… › click calls openReport with { errorCode }` (wrap in `ReportContext`-compatible provider; if the context is not exported, call the button's `onClick` through a small injectable `onReport` prop defaulting to `useReport().openReport`) | AC2 |
| `src/ui/report/RouteErrorView.test.tsx › shows title, message, Retry and Report this problem; never shows the error message text` | AC1, AC3 |
| `… › Retry onClick is reset` | AC3 |
| `src/ui/roomlayout/RoomMapSection.test.tsx › error state: Report this problem next to Retry; ready/loading: absent` | AC1 |
| `src/ui/rooms/RoomsView.test.tsx › error state: Report this problem next to Retry; loading/ready: absent` | AC1 |

## Approach
1. `route-error.ts` + test (pure first).
2. `copy/report.ts` additions.
3. `ReportProblemButton.tsx` + test. To keep it testable without a DOM library (D2), give it an optional `onReport?: (code?: string) => void` prop that defaults to `useReport().openReport`.
4. `RouteErrorView.tsx` + test; barrel export; `src/app/(app)/error.tsx`.
5. Insert the button in `RoomMapSection.tsx` and `RoomsView.tsx`; extend their tests.
6. Run the checks. Playwright (forced map error via route mock of the layout API, thrown error via a temporary dev-only throw not committed) is left to the reviewer, as in SIM-079.1.

Rules: R1 — `error.tsx` (pages) imports `@/ui` only; ui imports lib; `check:layers` proves it. R3 — no env, no logging of the error. R4 — files above only. R5 — tests above. R6/R7 — no route handler. Privacy: only the digest/api code is used, never `error.message` or stack.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- Prop is `errorCode` (ticket text says `code`).
- Next passes `error.digest` only for server-rendered errors; for client-side render errors it is undefined, so the code is `render_error`.
- Existing API error codes (e.g. `internal`) match the code pattern; any that do not simply show no code line.
- `RoomsView` stays presentational: the button reads the context default (no-op outside the shell), so `/dev/*` previews render it inert. It is still inside the shell in the app.
- Hotspots: `RoomMapSection.tsx`, `RoomsView.tsx` and `copy/report.ts` are not edited by any other open ticket known to this plan; SIM-079.1/.3 are earlier slices already on the branch base.
- A Next route `error.tsx` does not catch errors thrown in `(app)/layout.tsx` itself; those fall back to Next's default screen. Accepted (needs `global-error`, out of scope).

## Blocking questions
None.

## Split proposal
None. About 150 production lines plus about 150 test lines.
