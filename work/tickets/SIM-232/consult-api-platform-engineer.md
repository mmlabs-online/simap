**Consult for SIM-232 (bulk cookie grant API, PTS-15).** I read the ticket, SIM-231, spec PTS-15 (lines 3196-3240), `src/server/points/grants.ts`, `notifications/write.ts`, `points/ledger.ts` and `audit/write.ts`. I did not read `missions.ts`, `devices/bulk.ts`, the route wrappers, the validators or the D217 text in `work/decisions.md`. Nothing was edited.

## Findings
- `grantPoints` (grants.ts:115-196) does everything per member inside one `withTx`: `lockGrantor`, `readPointsSettings`, a member lookup (`for key share`), a self check, a replay lookup, an assignable check, `checkGrantLimit`, `insertLedgerRow`, `writeAudit` and `writeNotifications`. It only handles one member at a time, so `grantOneLocked` has to be extracted from it as the ticket says.
- Single-grant behaviour that differs from the bulk wording:
  - A non-assignable member returns 422 `member_not_assignable`. Bulk must map this to the skip reason `inactive`.
  - An unknown member returns `POINTS_NOT_FOUND`. Bulk maps this to `not_found`.
  - A replay by another actor returns **409** `not_allowed` in the single grant. The ticket's AC says Manager/User get **422** `not_allowed`. Confirm against the existing route auth code and the spec before coding. A role refusal and a domain refusal are different cases.
- `insertLedgerRow` uses `on conflict do nothing` with no target. After `inserted: false` the caller must look the key up with `findLedgerRowByKey`. It is per member (one query each), so a naive loop over 1,000 members costs about 5-7 queries per member. That is slow and risks the statement timeout.
- `writeNotifications` is already set-based (`unnest` arrays). One call with many events does one insert and one `pg_notify` per distinct recipient, and it drops rows where the recipient's `sub` equals the actor. That is harmless here, because the grantor is excluded anyway.
- `writeAudit` writes one row per call. Ming decided on one audit row per recipient, so bulk needs a set-based variant (insert from `unnest`), or about 1,000 sequential inserts.
- SIM-231 changes the `pointsGranted` payload to include the reason, and the signature at grants.ts:190 is `pointsGranted(memberId, ledgerId, amount)`. SIM-232 must pass the reason through the same builder. Do not build a second payload shape. SIM-231 is still in PLANNING, so the final signature is unknown. The SIM-232 plan should reference the builder rather than assume the signature.
- The mandated "From the system" wording is a recipient-side concern in SIM-231, so SIM-232 stores the real actor in the ledger and audit and needs no wording logic.

## Recommendations
1. **Refusal order (AC1, AC2, R7).** Run these checks before any write, in this order:
   1. Auth wrapper: Admin, including the D86 super-admin.
   2. Points enabled, else 409 `points_off`.
   3. Validator: amount is a positive whole number, reason is 1-200 NFC code points, `requestId` is a UUID, and `memberIds` has 1-1,000 entries (deduped) or `all: true`. The two are mutually exclusive, so reject both or neither with 422.
   4. Per-grant cap, else 422 `grant_limit`, nothing written.
2. **Recipient set.** Resolve it in one query scoped to `org_id`:
   - For `memberIds`, select `members` where `id = any($ids)`. Classify each missing id as `not_found`, the caller's `sub` as `self_grant`, and non-active, left, or removal-pending members as `inactive`.
   - For `all`, select active members with `sub <> caller`. Self is omitted silently and not reported.
   - Pending invitations must not be in `members` with an active status. Verify how invitations are modelled and add a test for it.
   - A duplicate id in `memberIds` should be deduped, not reported twice.
3. **Idempotency (AC5).**
   - Take `lockGrantor` once.
   - Prefetch existing `grant` rows for `(org, ref = requestId, member = any(ids))` in one query.
   - Members with an existing row by the same actor are reported as granted and written nothing new. A different actor gives a `not_allowed` skip.
   - Insert the rest in one `insert ... select from unnest ... on conflict do nothing returning`. Any row that conflicts after the prefetch (a race) is re-looked-up. Keep the invariant that 0 rows is never read as a replay.
   - Write audit and notifications only for rows actually inserted.
4. **Extract the shared logic.** Make `grantOneLocked` the pure per-member decision (classify and build the row). Have the single path call it. Put the bulk writer in `grants.ts` or a new `src/server/points/bulk-grants.ts`, with the set-based insert for ledger, audit and notifications. If the extraction touches the single-grant behaviour, keep the existing grant tests green and unchanged.
5. **Audit.** Use action `points.grant` (the same as the single path, so the audit views stay consistent) with meta `{memberId, amount, bulkRequestId}`. Meta stays codes and counts only. Do not put the reason in it, per the SYS-03 comment.
6. **Response.** `{granted: n, skipped: [{id, code}]}` where `code` is one of `self_grant`, `inactive`, `not_found`, `not_allowed`. Use the same shape as the mission bulk decide response. A re-send returns the same granted count.
7. **Tests (R5).**
   - Unit: validator edge cases (1,000 vs 1,001, both or neither selector, duplicates, non-integer amount), the skip classification, and the cap check.
   - DB: one transaction, with a forced failure on the notification step rolling back the ledger and audit rows; `all` excludes the caller, other-org members, deactivated members, removed members and pending invitations; a re-send writes zero new rows; a concurrent double submit; a Manager, a User and points-off refusal.
8. **Order of work.** Rebase on SIM-231 after it merges before touching the notification payload. The grant celebration line also depends on the payload carrying the reason, so check that `grant_limit` and the reason survive the celebration path.
9. **Contract.** Add the endpoint to any API docs or route index the repo keeps. Name the new route `POST /api/points/grants/bulk`.

## Risks
- **Statement timeout and lock hold.** A 1,000-member transaction holds the grantor advisory lock for its whole duration. With per-member queries this could be several seconds. Set-based inserts cut that to about 6 queries total. Measure with a 1,000-member DB test.
- **Notification fan-out.** `writeNotifications` also runs a bounded cleanup delete and a per-recipient `pg_notify`. 1,000 notifies in one transaction is acceptable but worth a note in the plan. Large `all` batches on big orgs are the worst case.
- **Idempotency race.** Two concurrent requests with the same `requestId` are serialised by the grantor lock, so the second sees the first's rows. Different Admins with the same `requestId` are not serialised by that lock, but the `(org, member, source, ref)` unique key still protects them. Their results differ (`not_allowed` skips), which is correct.
- **Cap semantics.** PTS-15 says the cap is "checked per recipient, which with one amount means the whole request". If the Admin cap setting can change between selection and submit, the server value at submit time is authoritative. Admin grants have no weekly budget, so nothing else applies.
- **Reason leakage.** SIM-231 stores the reason in the notification payload. Make sure the bulk path reuses the validator and NFC normalisation of the single path so the payloads are identical.
- **Migration.** None expected. If a missing index on the `(org, source, ref)` lookup forces one, SIM-232 becomes High (plan approval needed). Check the existing unique index covers `ref = any` lookups before planning.
- **Self-grant leak.** An `all` request must never include the caller, even if the caller's member row is found by a different `sub` casing or by a D86 super-admin who has no member row. A super-admin without a member row means `sub <> caller` excludes nobody, which is correct. Test it.

## Open questions
1. Role refusal status: the ticket says 422 `not_allowed`, but the single grant's replay-by-other-actor path returns 409 `not_allowed`. Which does the existing route auth use for a Manager calling an Admin-only endpoint? Follow that convention and note it in the plan.
2. With `all: true`, if the whole recipient set is empty (a one-member org), should it return 200 with `granted: 0`, or 422? The default I would propose is 200 with `granted: 0` and no skipped members.
3. The ticket says the audit meta "carries the bulk request id". Is the request id also stored as the ledger `ref` (yes per notes), and does the audit row for a re-send count as new (no, since nothing is written)? This is confirmed by the design above, but state it in the plan.
4. For `memberIds` mixed with replays by the same actor (some already granted, some new), is partial grant plus partial replay acceptable? I assume yes, since each member is keyed independently, and the response counts both as granted.
5. Will SIM-231 land `pointsGranted(memberId, ledgerId, amount, reason)`? Confirm the final signature before the SIM-232 plan is written.
