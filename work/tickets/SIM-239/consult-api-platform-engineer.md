# Consult — api-platform-engineer (SIM-239, 2026-12-17)

**Findings**
- `src/app/api/invitations/route.ts:12-25`: `withAuth(tier manager)` runs first. Order is readJson, then validateInvitationRecord (400), then `canInviteRole` (422 `role_not_allowed`, line 20), then `recordInvitation`. Every refusal comes before the write, so R7 holds today.
- `src/lib/validate/invitation.ts:6` has `KEYS = ["email","role","identityInvitationId","expiresAt"]`, and extra keys are refused (lines 33-34). A `batch` key from the client is therefore rejected with 400 today. The `InvitationRecordValue` type (lines 20-25) has no batch field. `isCanonicalUuid` is already imported (line 4) and used for `identityInvitationId`.
- `src/server/invitations/record.ts:42-48` writes the audit row in the same transaction with `meta: { role: v.role }`. The insert is an upsert `on conflict (org_id, lower(email)) where status='pending' do update` (lines 31-37). A duplicate pending record is already tolerated: it replaces role, inviter and expiry, and the doc comment (lines 10-13) says a repeat call is harmless. An audit row is written on every call, including repeats.
- `src/server/audit/write.ts:6` says meta holds "codes, field names and counts only; no secrets". A random batch UUID fits that.
- Spec AUT-07 (`docs/spec-v1.md:272-291`) and OQ-309 (line 5069) say: one `invitation.create` row per invitation, meta `{role, batch}`, a random batch id from the browser, no summary row. OQ-308 puts the skip of existing members and pending invitations in the preview, in the browser. It does not put that skip in the API ("the single form still re-sends one").
- Rate limits: the only server-side limiter I found is the AI one (`src/server/ai/limits.ts:8-37`), which uses a per-org table, a lock and `Retry-After`. Nothing limits `/api/invitations`. The spec's pacing (500 ms, 200 per batch) is browser-side and the Identity 429 is handled there.
- Tests: `src/app/api/invitations/route.test.ts` mocks `recordInvitation` and asserts the args at lines 115-123. It has no batch case. `src/lib/validate/invitation.test.ts` exists. I did not read it.

**Recommendations**
1. Batch id format. Make it a client-generated UUID v4 (`crypto.randomUUID()`), one per batch, sent as an optional `batch` key on each record call. Validate it with the existing `isCanonicalUuid` (the same helper `identityInvitationId` uses). If it is present and not a canonical UUID, return 400 `invalid_request` with field `batch`. If it is absent, keep the current behavior. Add `"batch"` to `KEYS` (invitation.ts:6) and add `batch?: string` to `InvitationRecordValue`. Do not accept `null` or an empty string. Treat the id as a correlation label only. Never use it for authorization or for lookups.
2. Audit. In `record.ts:47` use `meta: v.batch === undefined ? { role: v.role } : { role: v.role, batch: v.batch }`. Single-form rows stay unchanged. The batch id is not stored on the `invitations` table, so there is no schema change and no migration (R2 does not apply). If a batch-level query is wanted later, `audit_log.meta->>'batch'` serves it.
3. Duplicates. Tolerate them at the API and keep the upsert. Refusing a pending duplicate with 409 would break the single form's re-send (OQ-308) and would break retries after a "Sent, not recorded" result. The preview in the browser handles the skip. One audit row per call is acceptable. A retry with the same batch id gives two rows with the same entity id. If you want one row, that needs a new decision. I don't recommend it.
4. Role cap. Keep `canInviteRole` unchanged (route.ts:20). "User only" for bulk is a UI rule (OQ-305). The server must not infer bulk mode from `batch`. A manager sending `batch` with `simap:manager` still gets 422. Do not give `batch` any effect on permissions.
5. Rate limits. Do not add a server-side limiter in this ticket (R4). Auth is already required, the tier is manager, and the browser pacing plus Identity's own limit bound the volume. Put a per-org limiter in follow-ups if abuse matters, and reuse the `AiLimit` pattern. Any limiter would have to return 429 before any write. 429 is not one of the R7 auth codes, but it must still come before side effects.
6. R6 and R7. The batch id is not org data and is never queried. The insert and the audit row stay scoped by `ctx.scope`. The new check sits in the validator, so it runs before the write (R7). Do not add any late 4xx after `recordInvitation`.
7. Tests.
   - Validator: valid UUID passes and is returned. Absent is ok. A non-UUID, an uppercase or non-canonical UUID, a number, `null` and an empty string each give `{ok:false, field:"batch"}`. Unknown keys still fail.
   - Route: valid `batch` gives 201 and `recordInvitation` receives `batch`. Invalid `batch` gives 400 and the service is not called. Manager plus `simap:manager` plus `batch` still gives 422 and the service is not called.
   - Record, DB test if one exists for `record.ts` (otherwise a unit test with a stub `withTx`): the audit meta is `{role, batch}` when batch is present and `{role}` when absent. A repeat call with the same email gives a single pending row and a second audit row.

**Risks**
- The validator rejects the unknown `batch` key today, so the UI must not ship before the validator and route change.
- A client can supply any UUID, including one reused across batches or by someone else. The audit meta is therefore a hint, not proof of grouping. That is acceptable under OQ-309.
- Retries write duplicate audit rows for the same invitation, which can inflate batch counts.

**Open questions**
- Should a retry with the same batch id and email write a second audit row? My default is yes.
- Should the server enforce the "user only for bulk" rule, which would need an explicit bulk flag? My default is no (OQ-305 is a UI rule, and the role cap is already enforced).
