Status: READY

# Plan — SIM-079.3: Attach images to a problem report

Gate note: Size S, Gate none, fast lane (no consult). No file below matches a High path in `.claude/loop.config.md`
(checked: `src/lib/report/**`, `src/ui/report/**`, `src/ui/copy/**` are not `**/config.*`, `src/server/http/**`,
`.env.example`, migrations or deploy files). No plan approval needed; Ming reviews the Assumptions in the PR.

## Scope summary
- Ticket scope: "In the report dialog: 'Add images' (hidden file input, `accept` PNG/JPEG/WebP/GIF, multiple), a list of
  rows with a thumbnail (`blob:` URL, revoked on remove/close), name, size and a remove button; at most 5, each ≤ 5 MB,
  no empty files; refused files listed inline with the reason." "After the report is created, upload each image one at a
  time with `POST /api/v1/auth/bug-reports/{id}/attachments` (raw `File` body, `Content-Type` from the file, cookie
  mode, `X-MM-App`, no manual `Content-Length`), through the SIM-079.1 report client." "Partial failure: the report id is
  kept; failed images are marked and 'Retry failed images' re-uploads only those, never creating the report again; a
  closed upload window says the report was sent without those images; a 429 stops and offers retry."
- D90: "Images: up to 5 per report, chosen from the device (no in-app screenshot)"; direct call with session cookie and
  `X-MM-App`; simap has no report route and "stores nothing".
- Contract (`docs/requests/org-admin-api-bug-reports.md`, ADM-030): "One image per request (PNG / JPEG / WebP / GIF, at
  most 5 MB, at most 5 per report). The body is the raw file; `Content-Length` is required. The type is checked from the
  content, not the header. Only the reporter may upload, while the report is open and inside its upload window."
- SIM-079.1 plan, slice 2 (lines 247-251): `reportClient.upload(reportId, file)`, 60 s timeout, 404/409/410 assumed for a
  closed window, 413/415 messages.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Up to 5 PNG/JPEG/WebP/GIF images of at most 5 MB each can be added and removed; other files are refused with a reason. | `src/lib/report/images.test.ts` (type, size = 5 MB ok / 5 MB + 1 refused, 0 byte, count cap incl. already-added, reasons per file); `ReportDialog.test.tsx › add images: rows with name and size, remove drops the row, refused files listed with reason, input accept and multiple`. |
| 2 | After a successful create, each image is uploaded once, in order, as a raw body with the session cookie and `X-MM-App`. | `reportClient.test.ts › upload: POST path with id, raw File body, Content-Type from file, credentials include, X-MM-App, no Content-Length, no Authorization`; `upload-state.test.ts › uploads in order, one call each, after create`. |
| 3 | If an image fails, the report is not created again; only the failed images are retried; a closed upload window or a 429 shows a clear message. | `upload-state.test.ts › failure keeps report id, retry uploads only failed, never calls create`; `› 429 stops the rest and marks them not sent`; `› 404/409/410 gives window_closed`; `ReportDialog.test.tsx › partial phase shows Retry failed images, window-closed text, 429 text`. |
| 4 | Object URLs are revoked and nothing about the report or images is logged. | `ReportDialog.test.tsx › revokes object URLs on remove, on close and on unmount` (spy `URL.revokeObjectURL`); `rg "console\." src/ui/report src/lib/report` returns nothing new; reviewer reads the diff for logging. |

## Ming verification after merge
- With the real org-admin-api and a real session: attach 2 images, confirm they appear in the staff view
  (`GET /api/v1/bug-reports/{id}`), and confirm simap's origin is in `apps.origins` for uploads too.
- Confirm the real upload window length and the status code used when it is closed (see Assumptions A2).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/report/contract.ts` | Add `REPORT_PATHS.attachment(id)` (`/auth/bug-reports/{id}/attachments`, id URL-encoded), `IMAGE_LIMITS` (`maxCount: 5`, `maxBytes: 5 * 1024 * 1024`, `types`). | Single place for contract shapes (file header). | No |
| `src/lib/report/images.ts` (new) | Pure `checkImages(existing, picked)` returning `{ accepted, refused: {name, reason}[] }`; reasons `type`, `too_large`, `empty`, `too_many`; `formatBytes`. Type from `file.type` against the allow-list (client check only; org-admin-api checks content). | Pure logic first (rule 6). | No |
| `src/lib/report/images.test.ts` (new) | Unit tests. | R5. | No |
| `src/lib/report/errors.ts` | Add `UploadError` (`kind`: `session`, `forbidden`, `window_closed`, `too_large`, `unsupported`, `invalid`, `rate_limited`, `network`, `unknown`) and `uploadErrorFrom(status, headers, json)` reusing `retryAfter`; keep `ReportErrorKind` unchanged. | Upload status mapping; no change to create mapping. | No |
| `src/lib/report/errors.test.ts` | Add upload mapping cases (401, 403, 404/409/410 → window_closed, 413, 415, 422, 429 with/without Retry-After, other). | R5. | No |
| `src/ui/report/reportClient.ts` | Add `upload(reportId, file)`: `fetch(baseUrl + path, { method: "POST", credentials: "include", headers: { "Content-Type": file.type, "X-MM-App": app }, body: file, cache: "no-store", signal: AbortSignal.timeout(60000) })`; never throws, never retries, never logs; ignores the response body on success. Type `UploadResult`. | AC2. | No |
| `src/ui/report/reportClient.test.ts` | Add upload tests with a fake fetch. | AC2. | No |
| `src/ui/report/upload-state.ts` (new) | Pure `uploadImages({ reportId, items, upload })`: sequential, one call per item, marks each `done` / `failed(error)`; on `rate_limited` or `session` stops and marks the rest `not_sent`; `retryFailed` runs only `failed` / `not_sent` items. Types `UploadItem`, `UploadStatus`. | Keeps component thin; testable with fake upload. | No |
| `src/ui/report/upload-state.test.ts` (new) | Order, once-each, retry-only-failed, 429 stop, never calls create. | AC2, AC3. | No |
| `src/ui/report/report-state.ts` | `SendReport` takes `(form, files)`; `submitReport` gains `files` and `upload`; after a created report with files it runs `uploadImages` and returns `{ name: "sent", reference, notSent?: ... }` or new phase `{ name: "partial"; reportId; reference; items }` when any image did not upload. Add `retryImages(reportId, reference, items, upload)` returning the next phase. Create path and `INITIAL_FORM` unchanged. | Report id kept; no second create. | No |
| `src/ui/report/report-state.test.ts` | Add: images after create, partial phase, retry never creates, no files = unchanged behaviour. | AC3. | No |
| `src/ui/report/ReportDialog.tsx` | Add image picker (hidden `input type=file`, `accept="image/png,image/jpeg,image/webp,image/gif"`, `multiple`), rows (thumbnail from `URL.createObjectURL`, name, size, remove button), inline refused list (`role="status"`), image state in the dialog, revoke on remove / close / unmount, `partial` phase UI (per-image status, "Retry failed images", Done), controls disabled while sending. Wrap existing sections unchanged. | AC1, AC3, AC4. | No |
| `src/ui/report/ReportDialog.test.tsx` | Add image and partial-phase tests. | AC1, AC3, AC4. | No |
| `src/ui/report/ReportProvider.tsx` | Pass `files` and `rt.report.upload` to `submitReport`; add `onRetry` callback to `ReportDialog`. | Wiring to the SIM-079.1 client. | No |
| `src/ui/copy/report.ts` | Add `images` copy group: add button, hint ("Up to 5 images, 5 MB each"), refusal reasons, per-image status, retry label, window-closed message ("Your report was sent, but the images could not be added because the upload time has passed."), 429 message, partial summary. | D36: UI copy in `src/ui/copy/`. | No |

No change to `src/app/api/**`, `src/server/**`, `db/**`.

## Data model / migration
None. simap stores nothing (D90).

## API contract
simap adds no endpoint. It calls org-admin-api (external, auth class `cookie`):
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `{identityBase}/auth/bug-reports/{report_id}/attachments` | raw file body, `Content-Type` from `file.type`, `X-MM-App`, cookie; browser sets `Content-Length` | 201 `BugReportAttachmentRead` (body ignored) | 401 session; 403 forbidden; 404/409/410 window closed (assumed); 413 too large; 415 unsupported; 422 invalid; 429 rate limited (`Retry-After`) | reporter only, report open, inside upload window |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `images.test.ts › accepts png jpeg webp gif` | AC1 types |
| `images.test.ts › refuses other types (svg, pdf, empty type) with reason` | AC1 |
| `images.test.ts › 5 MB accepted, 5 MB + 1 refused, 0 byte refused` | AC1 size and empty edge cases |
| `images.test.ts › count cap counts already-added files; extra files refused as too_many` | AC1 |
| `images.test.ts › same file name twice is allowed; Vietnamese diacritics in names kept` | Domain focus |
| `errors.test.ts › uploadErrorFrom maps each status` | AC3 |
| `reportClient.test.ts › upload: request shape` | AC2 |
| `reportClient.test.ts › upload: network failure and timeout give network error, no retry` | AC3 |
| `upload-state.test.ts › sequential, once each, in order` | AC2 |
| `upload-state.test.ts › retry only failed, never create` | AC3 |
| `upload-state.test.ts › 429 stops and marks the rest not_sent` | AC3 |
| `report-state.test.ts › create failure uploads nothing and keeps files` | AC3 |
| `ReportDialog.test.tsx › add / remove / refused list / accept attribute` | AC1 |
| `ReportDialog.test.tsx › object URLs revoked on remove, close, unmount` | AC4 |
| `ReportDialog.test.tsx › partial phase: retry button, window closed text, 429 text` | AC3 |

## Approach
1. Add contract constants and pure `images.ts` with tests (types, size, count, empty).
2. Add `UploadError` mapping in `errors.ts` (create mapping untouched) with tests.
3. Add `reportClient.upload` (cookie mode like `create`, 60 s timeout, no retry, no logging) with tests.
4. Add `upload-state.ts` (sequential upload, stop on 429/401, retry failed only) with tests.
5. Extend `submitReport` / add `retryImages`; the report id and reference live in the `partial` phase so retry never
   reaches `create`.
6. UI: picker, rows, refused list, partial phase; copy in `src/ui/copy/report.ts`; wire through `ReportProvider`.
   `blob:` URLs are created once per added file, stored with the row, and revoked in remove, close and an unmount
   effect. 390 px: rows use `min-w-0`, `truncate` names, and the existing `scrollable` dialog.
7. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
Rules: R1 (UI imports only `@/lib`; no server code), R3 (no config added), R7 not applicable (no route handler),
R4 (no scope beyond the file list). Nothing logged: no `console.*`, no file names or ids in errors.

## Specialist input used
None (fast lane).

## Assumptions
- A1 Upload response body is not needed; only 201 counts as success.
- A2 Upload window and "closed" status are not known upstream (the contract doc says only "inside its upload window").
  Assumed: 404, 409 or 410 means the window is closed or the report is no longer open, per SIM-079.1 plan slice 2.
  Ming: confirm against org-admin-api `docs/consumers.md` / `auth_router.py:107`; a correction touches only
  `uploadErrorFrom` and its test.
- A3 413 maps to "too large" and 415 to "unsupported type" for that image only; other images still upload.
- A4 401 or `session` expiry during uploads stops the remaining images (marked not sent) and offers retry after sign-in is
  not promised; the message says the report was sent without those images.
- A5 The client type check uses `file.type`; a file with an empty or wrong `type` is refused client-side. The server's
  content check is the real gate.
- A6 Browser test: Playwright is not in `package.json`. The "two images, one failing then retried; 390 px dialog scrolls"
  check is covered by the Vitest component tests with a fake fetch; the 390 px scroll check is a manual note in
  `impl-log.md` (no new dependency, per "do not change the stack"). Ming may ask for Playwright separately.
- A7 Images are in memory only; closing the dialog discards them (same as the text draft).
- Hotspots: `ReportDialog.tsx`, `ReportProvider.tsx`, `report-state.ts`, `copy/report.ts` are also edited by SIM-079.4
  (error-screen buttons uses `openReport`, likely only `ReportProvider.tsx` / `useReport`); expect a possible small
  rebase on `ReportProvider.tsx`. SIM-079.2 is on hold.

## Blocking questions
None.

## Split proposal
None. Estimated 350-450 changed lines including tests; if the dialog part overruns, the implementer may land
`images.ts`, `errors.ts`, `reportClient.upload`, `upload-state.ts` first, but this stays one ticket.
