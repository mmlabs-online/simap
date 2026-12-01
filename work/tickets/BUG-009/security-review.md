# Security review — BUG-009

> Orchestrator note: the follow-up "account_id is client-editable" is covered upstream: org-admin-api
> `app/modules/bug_reports/service.py:68` `resolve_reporter(session, device, account_id)` resolves "the active,
> verified user behind `account_id` on this device" (clone at 9c369b6).

## Attempt 1

## BUG-009 privacy and security review: PASS, no blockers

The new request leaks no tokens, secrets or URL query/fragment. With "Include technical details" off, nothing technical is sent.

I had no shell, so I could not run `git diff`. I reviewed the files the ticket names and everything that calls them: `src/lib/report/contract.ts`, `src/lib/report/tech-details.ts`, `src/ui/report/report-state.ts`, `src/ui/report/reportClient.ts`, `src/ui/report/ReportProvider.tsx`, `src/ui/report/ReportDialog.tsx`, the matching tests, and `docs/requests/org-admin-api-bug-reports.md`.

### Findings

**🔴 Blockers:** none.

**🟡 Should-fix:** none.

**🟢 Notes (all OK, nothing to fix):**

1. **Query and fragment are stripped twice.**
   - `/home/user/simap/src/lib/report/tech-details.ts:25` cuts `page_path` at `?`/`#`.
   - `/home/user/simap/src/lib/report/contract.ts:110-112` rebuilds `page_url` as `url.origin + url.pathname` from `window.location.origin`, so no search, hash or userinfo can get in.
   - A path starting with `//` stays on simap's own host, because the origin is fixed in front of it.
   - The test `tech-details.test.ts:35` (`/accept-invitation?token=x#y`) covers the invitation-token case.
   - The only dynamic route segments are `devices/[id]` and `rooms/[roomCode]`, which are IDs, not personal data.

2. **Tech off sends only `{account_id, description}`.**
   - `contract.ts:104` returns before any optional field is set.
   - `buildDescription` adds the "Technical details" block only when `tech` is non-null (`contract.ts:79`).
   - `report-state.ts:73` passes `null` when `includeTech` is false.
   - Covered by `contract.test.ts:47` and `report-state.test.ts:82`.
   - The ticket's acceptance criterion is met.

3. **No credentials in the request.**
   - `reportClient.ts:48-55` and `:72-79` send only `credentials: "include"` (the Identity cookie), `X-MM-App` and `Content-Type`.
   - There is no bearer or `Authorization` header (tests at `reportClient.test.ts:22` and `:77`).
   - Nothing calls `console.*` and nothing new is written to storage.
   - `org_id` is not sent, as Ming decided (A1).

4. **Optional fields that break the API rules are dropped, not sent.**
   - `user_agent` is cut to 512 code points and dropped if it has control characters (`contract.ts:120-124`).
   - `app_version` must be printable ASCII, 1–64 characters (`:119`).
   - `error_code` must match `^[a-z0-9_]{1,64}$` (`tech-details.ts:37`).
   - So a header-like or injected string cannot reach the description through these fields.

5. **`account_id` in the attachment query string** (`contract.ts:12`) — accepted.
   - It is the reporter's own account UUID and the API contract requires it (documented at `docs/requests/org-admin-api-bug-reports.md:15`).
   - It will show up in org-admin-api and proxy access logs. It is an identifier, not a secret, and the create body already sends it.
   - It is URL-encoded.

6. **The preview matches what is sent, with one small gap.**
   - The preview shows `page_path` without the origin (`ReportDialog.tsx:346-355`), while `page_url` adds simap's own origin.
   - The origin is simap's public host, so this does not matter for privacy.

### Follow-ups (out of scope)
- **`account_id` is client-editable.** It comes from `localStorage` (`mm_account_id`, read via `rt.store.accountId()`). Whether a report or upload is attributed correctly depends on org-admin-api checking that `account_id` belongs to the cookie session. That check is on the org-admin-api side; it is worth confirming in `auth_router.py` / `service.py` during Ming's real-API check.
- **"Include technical details" is on by default** (`report-state.ts:45`). This was already the case before this change and the preview shows what is sent, but a privacy-by-default posture would turn it off. That is a product decision for Ming.
