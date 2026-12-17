# Consult — frontend-developer (SIM-239, 2026-12-17)

## SIM-239 consult: bulk email invite UI ("Many addresses" mode)

### Findings

1. **The Invite dialog is not in `src/ui/members/`.** It is in `src/ui/invitations/`.
   - `InvitePeople.tsx` is the stateful container, and `InviteDialog.tsx` is the pure view. `/members/page.tsx:4` passes `<InvitePeople />` as `headerAction`.
   - `InvitePeople.tsx:32-34` hides itself for devToken sessions and for the User tier. That already covers "Admin and Manager only" (AC1).
   - `InvitePeople.tsx:54-96` is the single-send flow:
     - It validates the email and role, then reads `accountId` and `orgId` from `getAuthRuntime().store`.
     - It calls `rt.client.invite({accountId, orgId, email, role})` (`:76`). A throw is mapped by `inviteOutcome` (`src/lib/invitations/invite-flow.ts:9`) and `authErrorMessage`.
     - Only after the 201 does it call `api.record({email, role, identityInvitationId, expiresAt})` (`:86`). A record failure is "sent, not recorded" (`recordOutcome`, `invite-flow.ts:26`), never "not invited".
     - A `busy` ref guards double submission.
   - `invitations-api.ts:19` `record()` never throws. It returns `{ok}` or `{ok:false, code}`, and uses `apiFetch`, which re-sends once on 401/403.
   - `InviteDialog.tsx` wraps `EntityFormDialog`, a native `<dialog>`. The Esc and scrim close handlers, `dismissible`, `scrollable`, `wide`, `submitDisabled` and `initialFocusRef` props already exist (`EntityFormDialog.tsx:15-60`).
   - `DialogTextarea` and `DialogCheckbox` exist (`:197`, `:215`).
2. **`identityClient.invite`** (`identityClient.ts:273-296`) throws an `AuthError` `{code, retryAfterSeconds?}`.
   - `toAuthError` (`src/lib/identity/errors.ts:60-80`) sets `retryAfterSeconds` for `rate_limited` only. It is read from the Retry-After header first, then `details.retry_after`, clamped to 1..86400.
   - `SERVER_AUTH_ERROR_CODES` (`errors.ts:7-31`) includes `session_invalid`, `org_invite_unavailable`, `org_access_denied`, `validation_error`, `invite_role_forbidden`, `invitation_limit_reached`, `unknown_role`, `network` and `unknown`.
   - **`origin_not_allowed` is NOT accepted for invite.** It is only in `REMOVE_MEMBER_ERROR_CODES` (`:34-42`), so on invite it arrives as `unknown`.
   - Spec AUT-07 (`docs/spec-v1.md:287-290`) lists `origin_not_allowed` as batch-wide. To honour that, either pass an `extra` codes list in `invite` (the `post` helper already takes one, as `removeMember` shows at `:306`) or treat `unknown` as batch-wide. This is a small change to `identityClient.ts`, so it belongs in the plan.
   - `INVITE_TIMEOUT_MS` is 15 s. A timeout surfaces as `network`.
3. **Record path.**
   - `src/lib/validate/invitation.ts:6` has `KEYS = [email, role, identityInvitationId, expiresAt]` with an exact-key check at `:33`. The optional `batch` must be added to `KEYS` and to `InvitationRecordValue`.
   - `src/server/invitations/record.ts:47` writes `meta: { role: v.role }` and must become `{ role, batch }`.
   - `src/app/api/invitations/route.ts:20` already refuses a role above the inviter's own with 422 `role_not_allowed`, before any write (R7). It needs no change beyond `batch` flowing through.
   - **`recordInvitation` is an upsert, but `writeAudit` runs on every call** (`record.ts:42`). A retried record (`retryRecord` or "Sent, not recorded" retry) therefore writes a second `invitation.create` row. This conflicts with the AC "one audit row per sent invitation". The single form already has this property.
   - In the plan, either accept it and document it, or make the audit conditional on insert vs update. The insert-vs-update check would be `xmax = 0`, and I did not check what the existing db tests assume.
4. **`PendingInvitations.tsx`** is a read-only table. It is fed by `usePendingInvitations` → `api.invitations()` (`usePendingInvitations.ts:19`), which loads the full list for Admin and Manager. Its `items[].email` is the data source for the "Already invited" classification.
   - **Members are paginated.** `members-api.ts:62` `list(query, cursor)` returns `items` and `nextCursor`, default limit 50 and max 100 (`member-query.test.ts:9,27`).
   - `MemberDto.email` is `string | null` (null only for a User viewing others), so Admin and Manager see emails.
   - The current page state in `useMembers` may hold only part of the org.
5. **`src/ui/copy/invitations.ts`** is a single `invitationsCopy` const. The bulk strings should go in a new `bulk` sub-object or in `src/ui/copy/invitations-bulk.ts` (D36). Existing patterns are functions for interpolation, e.g. `sent(email)`.
6. **Test setup.** Vitest runs with `environment: "node"` (`vitest.config.ts:16`) and has no jsdom. The existing component tests use `renderToStaticMarkup` (`InviteDialog.test.tsx:1-26`) on props-driven pure views, and logic tests live in `src/lib`.

### Recommendations

**Structure (AC1-AC5)**

- Keep `InvitePeople` as the shell and keep `InviteDialog` for single mode.
- Add a mode switch in the dialog with two real tab controls ("One address" / "Many addresses"). Show the switch only when `canBulkInvite(tier)` is true (Admin or Manager). I would reuse `inviteRoleOptions`/`canInviteRole` from `src/lib/invitations/roles.ts` for this, but I did not read that file.
- Add new files:
  - `src/ui/invitations/BulkInvite.tsx`: container (hook wiring) plus a pure `BulkInviteView` taking props. Use `wide` and `scrollable` on `EntityFormDialog`.
  - `src/ui/invitations/useBulkInvite.ts`: a hook around the pure machine below.
  - Pure logic in `src/lib/invitations/`:
    - `parse-addresses.ts`
    - `bulk-preview.ts`
    - `bulk-send.ts` (reducer/machine)
- Role is a constant `"simap:user"` in bulk mode, with no picker (OQ-305).
- `InvitePeople` currently has `close()` resetting state. Bulk close must abort the run (see the next section).
- **`batch` id.** Generate it once per run with `crypto.randomUUID()` in the hook, outside the pure code. Send it on every `api.record` call. Extend `InvitationRecordValue` with `batch?: string` and validate it with `isCanonicalUuid` (the exact-keys check at `invitation.ts:33` makes this mandatory). "Retry failed" keeps the same batch id.

**Parser (`src/lib/invitations/parse-addresses.ts`, pure)**

- `parseAddresses(text): {rows: {raw, email|null, kind: "ok"|"invalid"|"duplicate"}[], tooMany}`.
- Tokenise in a way that makes `Name <a@b.c>` one token before splitting on `[,;\s\n]+`. `"Lee, Ann" <a@b.c>` should also be handled (extract the `<...>` content first). A regex like `/<([^<>\s]+)>/g` replaces each match with its inner address, then split on the separators.
- Validate with the existing `normalizeInviteEmail` (`invitation.ts:15`), which wraps `emailError` and lowercases. This keeps parity with the server's pending-per-address index (`record.ts:34`, `lower(email)`).
- First occurrence wins and later ones are `duplicate`.
- The 200 cap counts unique valid addresses. Decide whether invalid or duplicate tokens count (see Open questions). `tooMany` blocks Send and nothing is sent (AC2).
- Cap the textarea input length (for example 200 × 254 chars plus slack) so parsing stays cheap.
- Memoise the parse on text with `useMemo`.

**Preview classification (`bulk-preview.ts`, pure)**

- `classify(rows, memberEmails: Set<string>, pendingEmails: Set<string>)` returns the row `status` as one of `will | invalid | duplicate | member | invited`.
- Precedence: invalid, then duplicate, then member, then invited. Members take precedence over pending, because a member who is already in the org cannot accept an invitation anyway.
- Only `will` rows are sent. The "Send N" label uses the count of `will` rows, and Send is disabled at 0.
- **Member data source.** Spec says "an existing member row with that email, active or deactivated".
  - Option A: page through `members-api.list` with `status: "all"`, `limit` 100, following `nextCursor` while the dialog opens. A 200-row org is 2 calls, and an org with thousands of members would need many.
  - Option B: add a server endpoint `POST /api/members/emails-exist` that takes the parsed addresses (at most 200) and returns which exist. It would be scoped by `org_id` (R6) and would not need to ship the member list.
  - Option B is a larger change but does not scale with org size and does not need Option A's paging loop. Option A has no API change, and it silently under-reports if a page fails.
  - I recommend A unless the org is expected to be large, and only if the fetch can be made to fail closed (if the member or pending load fails, disable Send and show an error rather than treating the missing data as "no members").
- Treat Identity's own "already a member" as a per-row refusal as well, as a fallback.

**Pacing and retry state machine (`bulk-send.ts`, pure, injectable)**

- Do not write the machine as a `useEffect` with `setTimeout`. Write a plain async runner with injected dependencies, so it is testable in node with Vitest fake timers or a fake clock:
  ```
  runBatch({ rows, invite, record, sleep, now, signal, onEvent })
  ```
  `invite` throws an `AuthError`; `record` returns `{ok}` or `{ok:false, code}`; `sleep(ms, signal)` is injectable (default is `setTimeout` plus abort).
- Row status values: `queued`, `sending`, `waiting` (429 pause), `sent`, `sentNotRecorded`, `skipped`, `refused`, `rateLimited`, `notSent`.
- Loop per row:
  1. Wait until at least 500 ms have passed since the previous invite call started. Use `max(0, 500 - (now() - lastStart))`. Measure from call start or from call end? The spec says "at least 500 ms between calls", so measuring from the previous call's end is the safer reading.
  2. Call `invite`.
  3. On success, call `record`. A record failure gives `sentNotRecorded`, and the batch continues.
  4. On an error:
     - `rate_limited`: emit `waiting`, sleep `retryAfterSeconds * 1000`, then retry the same row. After 3 retries (the 4th 429), mark the row `rateLimited`. Default the wait to a sane fallback when `retryAfterSeconds` is undefined (for example 30 s, a constant in `src/lib`).
     - Batch-wide codes (`session_invalid`, `org_invite_unavailable`, `org_access_denied`, `origin_not_allowed`): stop the batch and mark the current row and all remaining rows `notSent`. For `session_invalid`, also call the normal sign-out path or leave it to `apiFetch`.
     - `network` and other errors: the spec lists only the four batch-wide codes, so `network`, `unknown` and `validation_error` mark only that row `refused` with a plain-English reason, and the batch continues. `network` is a candidate for the "stop" list or for a single retry. I flag it as an open question, because a dropped connection hitting 200 rows of 15 s timeouts would take 50 minutes.
     - `invitation_limit_reached` is an Identity-side cap. It is likely to apply to every row after the first hit, so it should arguably stop the batch too. The spec lists it as neither, so it falls under "other refusal", marking only that row.
  5. After a Retry-After pause, the 500 ms gap still applies from the retried call.
- **A 429 on the record call** (simap's own `rate_limited` from `apiFetch`) is separate. It is a record failure and gives `sentNotRecorded`. The `invite` retry loop must not re-invite after the Identity call already succeeded.
- **Abort.** An `AbortController` signal stops the loop after the current call. Closing the dialog or unmounting aborts and leaves unsent rows `notSent`.
  - The spec says closing or reloading the tab stops the batch (`spec-v1.md:294`). `beforeunload` needs no code.
  - The in-flight `invite` is not abortable via the current `identityClient.invite` signature (it uses its own `AbortSignal.timeout`). Decide whether the plan adds a signal parameter to `invite`, or lets the one in-flight call finish and then stops.
- **Retry failed.** Re-run `runBatch` over the `rateLimited` and `notSent` rows only, with the same `batch` id (spec: "re-sends only Rate limited and Not sent rows"). `refused`, `skipped` and `sentNotRecorded` rows are not retried by it. `sentNotRecorded` rows could offer a separate "Try saving again" per `retryRecord`, since the Identity invitation already exists and re-inviting would send a second email.
- The runner emits events (`row-update`), and the hook folds them into React state with a reducer (`bulkReducer`) that is also unit-testable.

**Dialog states (view)**

- `edit` (textarea, parse summary, role fixed), `preview` (table of rows with status), `running` (live results, progress, "Waiting for Identity…", Stop button), `done` (results list, "Retry failed", "Copy failed addresses").
- Copy uses `navigator.clipboard.writeText` via a small injectable function, with the error (permission denied or insecure context) handled as a visible message. Do not use `execCommand` fallback unless the plan wants it.
- Keep the whole dialog non-dismissible while running (`dismissible={false}`) or make Close mean "Stop batch". The first is simpler: while running, show Stop, and Esc and the scrim do nothing. Spec says closing stops the batch, so a plain Close that aborts is also acceptable.

**Accessibility**

- Textarea via `DialogTextarea` with a visible label and an `aria-describedby` hint listing the accepted separators and the 200 limit.
- Mode switch as `role="tablist"` with `aria-selected`, or as radios. Radios (a native `fieldset` and `legend`) are simpler.
- Preview and results as a real `<table>` with `<th scope>`, as in `PendingInvitations.tsx:38-45`. Never use colour alone for status; each row has a text label. With up to 200 rows, make the container scrollable and keyboard-focusable (`tabIndex={0}` plus `role="region"` and an `aria-label`), as the table pattern in the persona notes recommends.
- A polite live region (`role="status"`, `aria-live="polite"`) announces progress as a count ("12 of 87 sent"), not once per row, to avoid flooding screen readers. The "Waiting for Identity… (n s)" message goes in the same region, updated at coarse intervals rather than every second. Final summary announced once. Use `role="alert"` only for the batch-wide stop.
- Move focus to the results heading or summary when the run completes, and to the first error after a failed preview. Restore focus to the Invite button on close (the dialog shell already does this: `EntityFormDialog.tsx:69-75`).
- Buttons stay real `<button>`s, and the "Send N" count should be in the accessible name.
- Honour `prefers-reduced-motion` for any progress animation.
- The existing screen-tokens test (`src/ui/screen-tokens.test.ts:15,192`) lists `InvitePeople.tsx`, so new UI files likely need to follow the same token rules (use the design tokens and not raw colours). Check that test when adding files.

**Testability (node env, no jsdom)**

- All logic in `src/lib/invitations/`: `parse-addresses.test.ts`, `bulk-preview.test.ts`, `bulk-send.test.ts` (fake timers via `vi.useFakeTimers` plus injected `sleep`/`now`), plus the reducer.
- Machine cases to cover:
  - 500 ms gap is enforced between calls.
  - 429 uses `retryAfterSeconds`, retries up to 3 times, then `rateLimited`, with the gap still applied after the pause.
  - Each batch-wide code stops the run and marks the rest `notSent`.
  - Other refusals mark only that row.
  - Record failure gives `sentNotRecorded` and no re-invite.
  - Abort mid-run.
  - Retry-failed selects only the right rows.
  - No address appears in any logged string (spy `console`).
- View tests with `renderToStaticMarkup`, as `InviteDialog.test.tsx` does, per state (edit, preview, running, done). Check labels, `role="status"`, `scope` attributes and the counts.
- Server and validator: extend `src/lib/validate/invitation.test.ts` (batch accepted, a non-UUID `batch` is rejected, unknown key still rejected), `src/server/invitations/record.test.ts` (meta `{role, batch}`), `record.db.test.ts`, and `route.test.ts` (role refusal 422 unchanged).

### Risks

- **Audit duplicates on re-record** (Finding 3) could break "recorded once" if "Try saving again" is used after a flaky record.
- **Member list completeness.** With Option A, a paging failure must fail closed, or an "already a member" address would be sent (Identity may then accept or refuse it).
- **`origin_not_allowed` maps to `unknown`** unless `identityClient.invite` is changed. Without this the batch-wide stop in the spec cannot trigger on it.
- **Duration.** 200 rows takes about 100 s at 500 ms plus call latency, and possibly much longer if Identity 429s (Retry-After is clamped to 86400 s by `parseSeconds`). The UI needs a visible cap or Stop for very long waits.
- **Tab throttling.** A hidden or backgrounded tab throttles `setTimeout` (minimum 1 s in many browsers, and heavier throttling after a few minutes). The 500 ms gap is a minimum, so it stays safe, but a 200-row batch may take noticeably longer in a background tab. Mention in copy that the tab must stay open.
- **`apiFetch` re-sends once on 401/403** (R7 note in CLAUDE.md). `record` is a safe upsert, but the audit row duplicates (Finding 3).
- **R3**: do not put addresses into `console.*`, error text sent anywhere, or the audit meta. Per-row reasons are shown from the code, not from server text (`toAuthError` already never echoes server text).
- Identity's invitation rate limit is undocumented (OQ-307). Pacing constants should be named constants in `src/lib/invitations/` so they can be tuned once M-223 answers.

### Open questions

1. Does the 200 cap count raw tokens or unique valid addresses? Spec says "at most 200 addresses per batch". I read it as unique valid addresses, with invalid and duplicate rows shown but not counted. Confirm.
2. Member email source: page through `members-api.list` (Option A) or add a server lookup (Option B)? Does an org have more than a few hundred members, and does `status: "all"` exist in `MemberQuery`? I did not verify the status values.
3. Should `network` errors or `invitation_limit_reached` stop the batch? The spec lists only four batch-wide codes.
4. Is the duplicate audit row on a re-record acceptable, or should `recordInvitation` write audit only on insert? The single form has the same behaviour today.
5. Should `identityClient.invite` take an `AbortSignal`, so Stop and close abort an in-flight call, and an `extra` codes list for `origin_not_allowed`? Both are small `identityClient.ts` changes.
6. Where do the "Retry failed" rows' per-row reasons come from for `refused`? Reuse `authErrorMessage(error)` (`src/ui/copy/auth`) or add short bulk-specific reasons in the new copy?
7. I did not read `src/lib/invitations/roles.ts`, `useMembers.ts`, `MembersPage.tsx` in full, or the existing record/route tests. Details about `canInviteRole` and member-list state should be confirmed when writing the plan.

Key files: `/home/user/simap/src/ui/invitations/InvitePeople.tsx`, `/home/user/simap/src/ui/invitations/InviteDialog.tsx`, `/home/user/simap/src/ui/invitations/invitations-api.ts`, `/home/user/simap/src/ui/auth/identityClient.ts`, `/home/user/simap/src/lib/identity/errors.ts`, `/home/user/simap/src/lib/invitations/invite-flow.ts`, `/home/user/simap/src/lib/validate/invitation.ts`, `/home/user/simap/src/server/invitations/record.ts`, `/home/user/simap/src/app/api/invitations/route.ts`, `/home/user/simap/src/ui/members/PendingInvitations.tsx`, `/home/user/simap/src/ui/members/members-api.ts`, `/home/user/simap/src/ui/copy/invitations.ts`, `/home/user/simap/src/ui/EntityFormDialog.tsx`.
