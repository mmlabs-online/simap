Status: READY

# Plan — SIM-239: Bulk email invite on the Members page

## Scope summary
Spec AUT-07 (`docs/spec-v1.md:272-296`), with OQ-305 to OQ-309 accepted 2026-12-17 (`:5056-5071`, D220):
- "the Invite dialog has a "Many addresses" mode for the same callers as the single form (Admin and Manager, OQ-306) ... split on commas, semicolons, spaces and new lines, `Name <a@b.c>` keeps only the address, case-folded and de-duplicated. At most 200 addresses per batch (OQ-307); more is refused in the dialog before anything is sent."
- "Role: `simap:user` only (OQ-305) ... `POST /api/invitations` keeps refusing (422 `role_not_allowed`), a role above the inviter's own."
- "a preview lists each row as *Will invite*, *Invalid address*, *Duplicate*, *Already a member* (an existing member row with that email, active or deactivated) or *Already invited* (a pending simap invitation); the last two are skipped (OQ-308). The inviter confirms with "Send N invitations"."
- "one at a time with at least 500 ms between calls (OQ-307). After each 201 it records the row with `POST /api/invitations` ... one `invitation.create` audit row with meta `{role, batch}` (OQ-309)."
- "A 429 pauses the whole batch for `Retry-After` (shown as "Waiting for Identity…"), then retries that row, up to 3 times, then marks it *Rate limited*. A refusal that affects every row (`session_invalid`, `org_invite_unavailable`, `org_access_denied`, `origin_not_allowed`) stops the batch and marks the rest *Not sent*. Any other refusal marks only that row *Refused* ..."
- "A result list shows one line per address: *Sent* (with expiry), *Sent, not recorded* ..., *Skipped* (with why), *Refused*, *Rate limited* or *Not sent*. "Retry failed" re-sends only *Rate limited* and *Not sent* rows; "Copy failed addresses" copies them."
- "Closing or reloading the tab stops the batch ... no server-side queue and no stored batch beyond the audit `batch` id." "Addresses are never logged (R3)."
- OQ-309: "a random batch id from the browser; no batch summary row."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admin and Manager see the mode; role is `simap:user` only; the API still refuses a role above the inviter's (422 `role_not_allowed`) | `roles.test.ts › canBulkInvite`; `BulkInviteView.test.tsx › has no role picker`; `InviteModeSwitch` rendered only from `InvitePeople` (already hidden for User / dev token, `InvitePeople.tsx:32-34`); `route.test.ts › manager + simap:manager + batch → 422, service not called` |
| 2 | Parsing and preview classify every row as in AUT-07; >200 refused before sending | `parse-addresses.test.ts`, `bulk-preview.test.ts`; `BulkInviteView.test.tsx › too many: error shown, Send disabled` |
| 3 | Sequential, ≥500 ms apart; 429 waits `Retry-After`, ≤3 retries; batch-wide refusals stop the batch | `bulk-send.test.ts` (fake clock/sleep): gap, 429 retry, stop codes, per-row refusals |
| 4 | Each sent invitation recorded once with one `invitation.create` audit row `{role, batch}` | `bulk-send.test.ts › record called once per 201, never re-invites`; `record.test.ts` / `record.db.test.ts` meta; `invitation.test.ts` batch validation |
| 5 | Results, Retry failed and Copy behave as in AUT-07; addresses never logged | `bulk-preview.test.ts › failedRows / copyText`; `bulk-send.test.ts › retry keeps batch id, only rateLimited+notSent`; `bulk-send.test.ts › no console output` (spy); grep of the diff for `console.` in new files |

## Ming verification after merge
- Paste ~10 addresses (mix: one existing member, one pending, one invalid, one duplicate, `Name <a@b.c>`), send; emails arrive from Identity; the Members page (after reload) lists the new pending invitations; Audit shows one `invitation.create` per sent row with the same `batch`.
- Ask Identity for its documented invitation rate limit with the M-223 request (OQ-307); tune `BULK_GAP_MS` later if needed.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/invitation.ts` | add `"batch"` to `KEYS` (:6); `batch?: string` on `InvitationRecordValue` (:20-25); if present it must pass `isCanonicalUuid`, else `{ok:false, field:"batch"}`; returned only when present | validator refuses unknown keys today (:33) | no |
| `src/server/invitations/record.ts` | :47 `meta: v.batch === undefined ? { role } : { role, batch }` | OQ-309 audit meta | no |
| `src/app/api/invitations/route.ts` | no code change expected (`v.value` already flows to `recordInvitation`); touch only if typecheck needs it | AC1/AC4 | no |
| `src/lib/identity/errors.ts` | add `INVITE_ERROR_CODES = ["origin_not_allowed"]` | spec batch-wide code arrives as `unknown` today (consult FE §2) | no |
| `src/ui/auth/identityClient.ts` | `invite` (:35-40, :273-282): optional `signal?: AbortSignal` in the arg (not sent in the body), combined with the timeout via `AbortSignal.any`; pass `INVITE_ERROR_CODES` as `accept` | stop / close aborts the in-flight call; `origin_not_allowed` | no (security review trigger `**/auth*`) |
| `src/lib/invitations/roles.ts` | `canBulkInvite(tier)` = `inviteRoleOptions(tier).includes("simap:user")`; `BULK_ROLE = "simap:user"` | AC1 | no |
| `src/lib/invitations/parse-addresses.ts` (new) | `parseAddresses(text)` → `{ rows, validCount, tooMany }`; constants `BULK_MAX = 200`, `BULK_MAX_TOKENS = 1000`, `BULK_INPUT_MAX_CHARS = 60_000` | AC2 | no |
| `src/lib/invitations/bulk-preview.ts` (new) | `classify(rows, known)`; `collectKnown(loadPage, loadPending)` (pages members `status:"all"`, `limit:100`, max 100 pages; fail-closed); `summary(rows)`; `failedRows`, `copyText` | AC2, AC5 | no |
| `src/lib/invitations/bulk-send.ts` (new) | `runBatch(deps)` async runner + `bulkReducer`; constants `BULK_GAP_MS = 500`, `BULK_MAX_RETRIES = 3`, `RETRY_AFTER_FALLBACK_S = 30`, `BATCH_STOP_CODES` | AC3-AC5 | no |
| `src/ui/invitations/useBulkInvite.ts` (new) | hook: text state, known-data load, `crypto.randomUUID()` batch id, `AbortController`, wires `runBatch` to `rt.client.invite` and `api.record`, reducer state; aborts on unmount | AC3-AC5 | no |
| `src/ui/invitations/BulkInviteDialog.tsx` (new) | pure `BulkInviteView` (edit / preview / running / done) on `EntityFormDialog` (`wide`, `scrollable`, `dismissible={false}` while running) + container | AC1-AC5 | no |
| `src/ui/invitations/InviteModeSwitch.tsx` (new) | `fieldset`/`legend` radios "One address" / "Many addresses"; disabled while running | AC1 | no |
| `src/ui/invitations/InviteDialog.tsx` | render `InviteModeSwitch` slot above the fields (new optional prop `modeSwitch?: ReactNode`) | mode switch in the same dialog | no |
| `src/ui/invitations/InvitePeople.tsx` | `mode` state; when `canBulkInvite(tier)` pass the switch; render `BulkInviteDialog` in bulk mode; reset mode on close | AC1 | no |
| `src/ui/copy/invitations-bulk.ts` (new) | all bulk strings (D36), interpolation as functions; row reasons via `authErrorMessage` | copy rule | no |
| `src/ui/screen-tokens.test.ts` | add the three new `.tsx` files to `MIGRATED` | token rule for new screens | no |
| Tests (see below) | new/extended | R5 | no |

No file matches a High path (`.github/risk-tiers.yml`). The gate is P1 (`high-paths+P1`). Areas include security, so `security-ai-generated-code-auditor` runs (`src/server/`, `**/auth*`).

## Data model / migration
None. `batch` lives only in `audit_log.meta` (no `invitations` column; R2 does not apply).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/invitations` | existing body + optional `batch` (lowercase canonical UUID; `null`, `""`, non-canonical refused) | 201 `PendingInvitationDto` (unchanged) | 400 `invalid_request` (bad `batch` too), 422 `role_not_allowed`, 503 — all before the write (R7) | Manager+ (unchanged). `batch` has no effect on permissions or lookups. |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/invitation.test.ts` › batch: valid UUID returned; absent → no `batch` key; uppercase, non-UUID, number, `null`, `""` → `field:"batch"`; unknown key still refused | AC4 |
| `src/server/invitations/record.test.ts` › meta `{role, batch}` with batch, `{role}` without | AC4 |
| `src/server/invitations/record.db.test.ts` › batch meta stored; repeat call → one pending row, two audit rows (documents the accepted behaviour) | AC4 |
| `src/app/api/invitations/route.test.ts` › valid batch → 201, service gets `batch`; bad batch → 400, service not called; manager + `simap:manager` + batch → 422, not called | AC1, AC4 |
| `src/lib/identity/errors.test.ts` › `origin_not_allowed` accepted with `INVITE_ERROR_CODES`, still `unknown` without | AC3 |
| `src/ui/auth/identityClient.test.ts` › invite: `origin_not_allowed` → that code; external abort → rejects `network`, signal not in body | AC3 |
| `src/lib/invitations/roles.test.ts` › `canBulkInvite`: admin, manager true; user false | AC1 |
| `src/lib/invitations/parse-addresses.test.ts` › separators (`,` `;` space, `\n`, `\r\n`, tabs); `Name <a@b.c>`; `"Lee, Ann" <a@b.c>`; `Nguyễn Văn A <a@b.c>` keeps only the address; `nguyễn@x.vn` invalid; case-fold + first occurrence wins; empty/whitespace input → 0 rows; 200 valid ok, 201 → `tooMany`; invalid/duplicates not counted; >1000 tokens → `tooMany` | AC2 |
| `src/lib/invitations/bulk-preview.test.ts` › precedence invalid > duplicate > member > invited > will; member match case-insensitive, null emails ignored, deactivated counts; `collectKnown` follows `nextCursor`, fails closed on any page error, on pending error and past 100 pages; `summary` counts; `failedRows` = rateLimited + notSent; `copyText` newline-joined | AC2, AC5 |
| `src/lib/invitations/bulk-send.test.ts` (fake `now`/`sleep`) › one call at a time; ≥500 ms from previous invite end to next start; 429 sleeps `retryAfterSeconds`, fallback 30 s, 4th 429 → `rateLimited`, then continues; each code of `BATCH_STOP_CODES` → current + rest `notSent`; `validation_error`/`unknown` → `refused`, continues; record `{ok:false}` → `sentNotRecorded`, no re-invite; every record call carries the same `batch` and role `simap:user`; abort during sleep or call → rest `notSent`; retry run over failed rows keeps batch id; `console.*` never called | AC3-AC5 |
| `src/lib/invitations/bulk-send.test.ts` › `bulkReducer` folds row events and progress counts | AC5 |
| `src/ui/invitations/BulkInviteDialog.test.tsx` (`renderToStaticMarkup`) › edit: labelled textarea, hint, no role picker; preview: table with `scope` headers, text status per row, "Send N invitations", disabled at 0 / tooMany / known-load error; running: `role="status"` progress, Stop; done: results, Retry failed, Copy failed addresses | AC1, AC2, AC5 |

## Approach
1. **Server first** (the validator refuses `batch` today): validator, `record.ts` meta, route tests. R7: the `batch` check sits in the validator before the write; R6 unchanged (scope from the token); R3: the id is a random UUID, no address in meta.
2. **Identity client**: `INVITE_ERROR_CODES`; optional `signal` combined with `AbortSignal.timeout(INVITE_TIMEOUT_MS)` via `AbortSignal.any`.
3. **Parser** (pure): normalise `\r`; drop text inside double quotes (display names); split into entries on `,` `;` and new lines; an entry with `<…>` yields only each bracket content; otherwise split on whitespace. Each token → `normalizeInviteEmail`; first valid occurrence wins, later ones `duplicate`. `validCount` = unique valid addresses; `tooMany` if > 200 or tokens > 1000. Textarea `maxLength` = `BULK_INPUT_MAX_CHARS`. Invalid `raw` shown truncated to 80 chars.
4. **Known data** (`collectKnown`): on entering bulk preview, page `members-api.list({status:"all", q:"", limit:100}, cursor)` and `invitations()`; any failure → error with "Try again", Send disabled (fail closed). Emails lowercased into two `Set`s.
5. **Runner** (`runBatch({rows, batch, invite, record, now, sleep, signal, onEvent})`): for each `will` row: wait `max(0, BULK_GAP_MS - (now() - lastEnd))`; invite; on 201 record `{email, role:"simap:user", identityInvitationId, expiresAt, batch}` → `sent` (with expiry) or `sentNotRecorded`; on `rate_limited` emit `waiting(seconds)`, sleep, retry (max 3) → `rateLimited`; on a `BATCH_STOP_CODES` code (`session_invalid`, `org_invite_unavailable`, `org_access_denied`, `origin_not_allowed`, `network`, `invitation_limit_reached`) mark current + rest `notSent` and emit `stopped(code)`; other codes → `refused(code)`. If `signal.aborted`, remaining rows `notSent`. Stop button = abort; unmount aborts. No `console` calls.
6. **UI**: `InvitePeople` keeps the single form; switch shown when `canBulkInvite`. Bulk dialog states edit → preview → running → done; non-dismissible while running (Stop instead). Progress announced as counts in one polite live region, batch-wide stop in `role="alert"`; tables in a focusable scroll region; focus to the summary on done. Per-row reasons: `authErrorMessage({code})`; skipped reasons and labels from `invitations-bulk.ts`. Copy via injected `navigator.clipboard.writeText`, failure shown as a message.
7. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers` (R1: lib pure, ui → lib only), `pnpm test`, `pnpm build`; `pnpm test:db` in CI.

## Specialist input used
- frontend-developer: adopted the dialog location (`src/ui/invitations/`), pure runner with injected deps, reducer, precedence order, fail-closed member load (Option A), `origin_not_allowed` + signal in `invite`, accessibility notes, screen-tokens test, node-only tests. Rejected a separate per-row "Try saving again" for `sentNotRecorded` (not in AUT-07; follow-up).
- api-platform-engineer: adopted canonical-UUID `batch`, meta only when present, no migration, keep upsert and `canInviteRole`, no server limiter, server does not infer bulk mode from `batch`, the listed validator/route/record tests.

## Decisions for Ming
Defaults applied (Ming: "Duyệt mặc định"); each can be changed at plan approval.
1. **200 cap** counts unique valid addresses; invalid and duplicate rows are shown, not counted. Also refused: more than 1,000 tokens, and input over 60,000 characters (to keep parsing cheap).
2. **Member data**: paging through the existing members list (`status:"all"`, 100 per page, at most 100 pages) plus the pending list; if any load fails the preview fails closed (Send disabled, "Try again"). No new endpoint.
3. **Batch-wide stop** adds `network` and `invitation_limit_reached` to the four spec codes (a small widening of AUT-07). Not added (still per-row): `org_invite_forbidden`, `invite_role_forbidden`, `unknown_role`, `validation_error`, `unknown`.
4. **Duplicate audit row** on a re-record (e.g. `apiFetch` re-send) is accepted, as with the single form today.
5. **`identityClient.invite`** gets an optional `AbortSignal` and accepts `origin_not_allowed`.
6. **Per-row refusal reasons** reuse `authErrorMessage`.
7. **Pacing** measures 500 ms from the end of the previous Identity call; missing `Retry-After` waits 30 s; "3 retries" = up to 4 attempts per row.
8. **Stop / close**: while running the dialog cannot be dismissed; Stop aborts the run (and an in-flight call, whose row shows *Not sent*); leaving the page aborts too. "Copy failed addresses" copies the same rows Retry failed resends (*Rate limited*, *Not sent*), as the spec says.

## Assumptions
- `InvitePeople` already hides itself for the User tier and dev-token sessions; no page change needed.
- The pending list on the Members page is not refreshed live after a batch (it lives in `MembersPage`); a page reload shows the rows. Live refresh is a follow-up.
- Expired pending invitations are not returned by `/api/members/invitations` (`manage.ts:241-242`), so they show as *Will invite*.
- `AbortSignal.any` is available in the supported browsers and Node 22.
- Hotspots: no open ticket (SIM-228 IN_PROGRESS, SIM-225 DONE) edits these files.

## Blocking questions
None.

## Split proposal
None required. Estimate: about 600 non-test lines (lib about 250, UI about 300, copy about 60, server/client about 25), above the ~400 guide. If Ming prefers smaller PRs, split into (A) server + validator + identity client + pure lib with tests and (B) hook, views and copy. This plan covers both, in that order, as one ticket.
