**SIM-232 consult: DB, ledger, audit and notification writes for the bulk grant**

**Findings**
- `grantPoints` in `src/server/points/grants.ts` is per-member. It takes `lockGrantor`, reads settings, then does `members ... for key share`. After that it runs `findLedgerRowByKey`, `insertLedgerRow` (`on conflict do nothing`), `writeAudit` and `writeNotifications` as separate statements. Looping that over 1,000 members costs about 5,000 round trips and rows locked one by one.
- The pool sets `statement_timeout` to 5000 ms per statement (`src/server/db/pool.ts:18`). It is per statement, not per transaction, so many small statements won't trip it. A few set-based statements over 1,000 rows should each finish well under 5 s, but the ledger insert has a row trigger (`points_ledger_before_insert_trg`) and several indexes.
- The idempotency key is `unique (org_id, member_id, source, ref)` (`points_ledger_org_member_source_ref_key`, D168). `points_ledger_org_reverses_key` is a second unique index, and the bare `on conflict do nothing` in `insertLedgerRow` swallows both. Grants have `reverses` null, so only the main key can conflict here.
- `writeNotifications` is already set-based (unnest, join `members`). It drops rows whose recipient has the actor's sub, then runs a bounded cleanup delete and one `pg_notify` per recipient. `writeAudit` is single-row only.
- The notification event `pointsGranted` carries only `{amount}`. D217 wording needs the reason in the payload, which depends on what SIM-231 changed. Check SIM-231's output before reusing it.
- `findLedgerRowByKey` and `insertLedgerRow` are single-member helpers. A set-based version needs new helpers.

**Recommendations**
1. Extract `grantOneLocked` as the ticket says. Share the checks (points on, cap, self, status) and the notification and audit builders. Do not call it in a loop for the bulk path.
2. Bulk path, one `withTx`, in this order:
   - `lockGrantor` first (same advisory lock as single grants and missions).
   - Read settings. If points are off, return 409 `points_off`. If the amount exceeds the Admin cap, return 422 `grant_limit` before any write.
   - Resolve targets with one query: `select id, sub, status, left_org_at, removal_requested_at from members where org_id=$1 and id = any($2::uuid[]) order by id for key share`.
     - Ordering by id keeps lock order stable against other writers.
     - For `all: true`, filter on `status='active' and left_org_at is null and removal_requested_at is null and sub <> caller`.
     - For selected ids, classify in JS: missing is `not_found`, same sub is `self_grant`, not active is `inactive`.
     - Dedupe the id list. Check that an `all` request ignores any ids sent with it, or reject the combination in the validator.
   - Replay: `select member_id, actor from points_ledger where org_id=$1 and source='grant' and ref=$2 and member_id = any($3)`.
     - A row with `actor = caller` counts as granted and is excluded from the inserts.
     - A row with another actor is skipped as `not_allowed`. Note the single grant returns 409 for this, but the bulk response lists it as a skip, per the ticket.
   - One `insert ... select unnest($ids) ... on conflict (org_id, member_id, source, ref) do nothing returning id, member_id`.
     - Name the conflict target explicitly. This is safer than the bare `do nothing`.
     - Rows that conflict because of a concurrent request with the same id will not be in `returning`. Re-run the replay lookup for those members and report them as granted if the actor matches.
   - One audit insert with unnest over the returned `(id, member_id)`. Use a new `writeAuditMany`, or an inline `insert ... select` in the same style (`orgQuery` org guard). Action `points.grant`, entity `points_ledger`. Meta is `{memberId, amount, bulkRequestId}`. One row per recipient (Ming).
   - One `writeNotifications(c, scope, ctx.sub, events)` call, last, with events built only from newly inserted rows.
     - Replayed members get no duplicate notification.
     - An Admin with no member row (D86) still notifies everyone.
3. Concurrency and timeouts:
   - The advisory lock only serializes that Admin's own grants and missions. Two Admins bulk-granting at once only conflict if they target the same member row. Both use `for key share`, which is compatible, and the ledger inserts take no member row locks.
   - Chunk the unnest statements at 500 rows or fewer, still inside the one transaction, if timing is a worry.
   - Do not raise the global `statement_timeout`. If needed use `set local statement_timeout = '15s'` inside the transaction, and only after measuring.
   - The `all` set has no stated upper bound. Either cap it at 1,000 or let it run in chunks. Settle which in the plan.
4. Results and R7: build the response `{granted, skipped:[{id,code}]}` after the writes. The role check, points-off check and cap check all happen before the first write. Return 422 `not_allowed` for Manager/User and 409 `points_off`. Never 401/403 after a write.
5. Tests:
   - `pnpm test:db`: one-transaction write.
     - 3 recipients give 3 ledger rows, 3 audit rows and 3 notifications.
     - A forced failure (for example an invalid audit insert) rolls back all three tables.
   - `pnpm test:db`: recipient filter. `all` excludes the caller, a deactivated member, a member who left, a member with removal pending, a pending invitation and another org's members.
   - `pnpm test:db`: re-send. The same requestId gives zero new rows in all three tables and reports everyone as granted. A partial replay (some members already granted) writes only the new ones. A row with another actor gives `not_allowed`.
   - `pnpm test:db`: the 1,000-member size runs inside the timeout.
   - Unit tests for the validator (1–1,000 ids, `all` exclusive of ids, UUID format, reason 1–200 NFC) and for the cap and skip classification.

**Risks**
- A bare `on conflict do nothing` hides a concurrent-duplicate. Use the explicit target and a follow-up lookup.
- `writeNotifications` drops rows where `m.sub = actor`. That is harmless for self, which is excluded anyway.
- Notification cleanup `delete ... limit` and `pg_notify` per recipient run for up to 1,000 recipients. Signals are sent on commit.
- The `points_ledger` insert trigger and a possible running-total or earn-month computation could slow a 1,000-row insert. Measure it in the DB test.
- A `grant` row with a large `reason` repeated 1,000 times is fine, but the audit and notification payloads should not echo the reason unless D217 requires it.

**Open questions**
1. Should `all` have a cap (for example the 1,000 limit) or run chunked? The spec says the limit applies to ticked members only.
2. Is `bulkRequestId` the same value as the ledger `ref`? Yes by the ticket, so the audit meta can use `requestId` directly.
3. What does SIM-231 put in the notification payload (reason, system label)? The bulk path must use the same builder.
4. For a replayed request where the caller is not the original actor, should the bulk response return 409 for the whole request or skip per member? The ticket says skip as `not_allowed`.
