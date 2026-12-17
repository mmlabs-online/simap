# Security review — SIM-239

## Attempt 1

Verdict (security): no 🔴, no 🟡. Read-only review of the files listed in impl-log.md.

🟢 notes:
1. `batch` id is informational only (`src/lib/validate/invitation.ts:55-58`): canonical UUID required, null/""/uppercase refused 400 before any write (R7); unknown keys still refused (:35-36). Any Manager+ caller can send any UUID, so audit grouping can be forged; no authorization or lookup depends on it (OQ-309). If Audit ever reads `batch`, label it browser-supplied.
2. No addresses in the audit record (`src/server/invitations/record.ts:47`): meta `{role}` or `{role, batch}`; R6 scoping via `orgQuery` and scope org (:31-33).
3. Role cap and R7 hold (`src/app/api/invitations/route.ts:16-21`): every refusal (`invalid_request` 400, `role_not_allowed` 422) precedes `recordInvitation`; auth codes only from `withAuth` `{tier:"manager"}`. Browser always sends `BULK_ROLE = "simap:user"` (`src/lib/invitations/roles.ts:19`, `bulk-send.ts:129`, `src/ui/invitations/useBulkInvite.ts:113`); server still checks with `canInviteRole`.
4. `origin_not_allowed` accepted only on invite (`src/lib/identity/errors.ts:45`, `src/ui/auth/identityClient.ts:290`); `SERVER_AUTH_ERROR_CODES` unchanged; `toAuthError` never echoes server text; external signal combined with 15 s timeout via `AbortSignal.any` (:287-289), not in body (:285); response checks unchanged (:293-300).
5. Large `Retry-After` can stall the batch (`errors.ts:47` caps at 86,400 s; `bulk-send.ts:110-112`). Availability/UX only; Stop or closing the tab aborts the sleep (`useBulkInvite.ts:32-43`). Optional follow-up: cap the bulk wait (e.g. 300 s) then mark *Rate limited*.
6. No address logging, no client-exposed secrets: no `console.`, `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`, `process.env`, `NEXT_PUBLIC` in the new lib/ui/copy files. Addresses only in React state, escaped text (`BulkInviteDialog.tsx:204,245`); clipboard only on Copy (`useBulkInvite.ts:170-179`); batch id from `crypto.randomUUID()` (:151).
7. Parser and member list bounded and fail closed: linear regexes, 60,000-char and 1,000-token caps (`parse-addresses.ts:19-20,37-43`); `collectKnown` fails closed on page error, pending error or >100 pages (`bulk-preview.ts:28-51`).
8. Accepted residual risk: Stop during an in-flight Identity call marks the row *Not sent* even if sent; Retry re-sends, Identity supersedes, second audit row (plan decision 4).

Follow-ups (out of scope):
- Cap the bulk `Retry-After` wait (note 5).
- Label `batch` as client-supplied if an Audit batch view is added (note 1).
- Confirm `pnpm test:db` (`record.db.test.ts`) green before PASS (R5).
