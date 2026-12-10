## Findings

Paths below are under /home/user/simap-wt188.

**How kinds are constrained.**
- Kinds are not an enum or a lookup table. They are a `text` column with the CHECK constraint `notifications_kind_check`, and entity types have `notifications_entity_type_check` (db/migrations/20261203150000_notifications.sql:12,18-23).
- A payload check also exists: it must be a jsonb object of at most 1024 bytes (line 24-25).
- Every earlier kind change used the same pattern. The latest are 20261204090000, 20261204120000 and 20261209130000_points_notifications.sql:8-19. The pattern is `set local lock_timeout = '5s'`, then `drop constraint`, then `add constraint` with a superset list. Each file's header justifies it with the same sentence: "the previous image never writes the new kind".
- The current kind list in the constraint is the 13 older kinds plus `points_granted` and `points_reversed`. Entity types are seat, seat_request, device, device_handoff, room and points (20261209130000:10-19).

**The previous image copes with unknown kinds.** `notificationText` returns `copy.unknown` for a kind it does not know (src/ui/notifications/notifications-state.ts:63-77). `notificationHref` returns `null` through its `default` branch (same file, line 58-59). This is the R2 argument the SIM-146 migration already relies on (20261209130000:3-4).

**Entity type.** SIM-188 does not need a new one. The existing `points` type fits if the entity is the claim's ledger row. A rejected claim has no ledger row, so there are three options:
- Use `mission_claims.id` as `entity_id` with entity type `points`. That is semantically loose, but `entity_id` is a plain uuid with no FK (migration 20261203150000:6-7).
- Add a `mission_claim` entity type. That is expand-only and costs one more line in the migration, in `NOTIFICATION_ENTITY_TYPES` (src/lib/notifications/types.ts:21-28) and in schema-check.
- Use the mission id (not recommended).

**Writer.** `writeNotifications(c, scope, actorSub, events)` (src/server/notifications/write.ts:36-78) already does what SIM-188 needs:
- It joins recipients through `members` of the scope org, which satisfies R6 (line 52).
- It drops rows where `m.sub = actorSub` (line 53). That is the "decider never notified of their own action" rule. A decider cannot approve their own claim anyway (the `own_claim` skip, missions.ts:606), but a Manager can reject their own claim. The sub filter covers that case.
- It does bounded cleanup of expired rows and sends a `pg_notify` per recipient. The notify is delivered on commit and dropped on rollback.
- The SIM-146 usage is src/server/points/grants.ts:180-182, immediately after `writeAudit`. The doc comment says "call last inside the domain write's transaction (after the audit rows)" (write.ts:29).

**`decideClaims` (src/server/points/missions.ts:528-670).**
- Lock order is: grantor advisory lock (537), the mission row `for share` (547), then the claim rows `order by k.id for update of k` (565-568). The members rows are only read through a join in that same query, not locked.
- Per claim, the status update uses `where status='pending'` (623-629). On approve, `insertLedgerRow` runs (636), then `writeAudit` (651), then `report.done.push({replay:false})` (666).
- Replay (591-600) and every skip path `continue` before the update, so a notification placed after `writeAudit` and before the `done.push` at line 666 can only fire for a claim actually decided.
- `k.member_id` is the recipient. The mission title, reward and note are already in scope (`mission.title`, `mission.reward_points`, `input.note`).
- The doc comment at lines 526-527 says "No notification (OQ-142)". It becomes stale and must be updated.

**Idempotency on replay.**
- The `status = pending` conditional update is the guard. Only the winning transaction reaches the notification call. Concurrent duplicates serialize on the claim row lock and the loser takes the `k.status === target` replay branch, or `not_pending` if the row is no longer pending.
- There is no unique index on notifications, so correctness depends on placing the call only in the non-replay path. A DB test should assert exactly one row after a double decide.
- Note that the locked-row snapshot `claims` is read before the loop. A duplicate id inside `claimIds` is handled by the conditional update (the second update returns no row and is skipped as `not_pending`). Check that the route's validator dedupes the ids anyway.

**Per-claim vs batched write.** Calling `writeNotifications` once per claim runs one insert, one cleanup delete and one `pg_notify` each. That is acceptable for small batches. Cheaper: collect events in an array during the loop and call `writeNotifications` once after it (before `report.remaining = ...`, line 668), as the "call last" comment suggests. The array only contains claims that reached the `done`, `replay:false` branch. The batch size is capped by the validator, which I did not check.

**Lock and ordering implications.** The notification write takes no member, room or seat lock (write.ts:34). `notifications.member_id` has no FK on purpose (migration header, lines 4-7), so it adds no lock on `members`. The lock order stays unchanged: advisory lock, then mission, then claims, then ledger and notifications. Cleanup uses `for update skip locked` on notifications rows only. No deadlock risk was found.

**Builders and UI.**
- Add the kinds to `NOTIFICATION_KINDS` (types.ts:2-18) and builders in build.ts next to `pointsGranted` (build.ts:158-186). Also extend `NotificationPayload` (types.ts:49-60). It has `amount`, `excerpt` and `room`, but nothing for the mission title or id.
- The payload must stay at or under 1024 bytes (`pg_column_size`). A mission title plus an excerpt of the note can exceed that unless truncated. `excerpt()` in src/lib/push/payload.ts:23 caps at 80 code points. The title needs its own cap (chat uses `SENDER_MAX = 80`, build.ts:188). Worst case is about 80 code points × 4 bytes × 2 fields, which is about 700 bytes, so it fits.
- Bell copy goes in `src/ui/copy/notifications.ts` next to line 69-70. The `href` goes in notifications-state.ts:45-47 as `/portal?tab=points`. That is the link already used for points kinds, and it matches the spec.
- Web Push: I did not trace it. Check that the push pipeline reads `notificationText` or a kind map and does not need extra wiring for the new kinds.

**scripts/schema-check.mjs.**
- Section 34 (line 3723-3768) is the template. It checks that the new kinds are accepted, that the full list of previous kinds is still accepted, and that an unknown kind or entity type is refused with `23514` naming the constraint.
- Its helper `ntfIns(kind, entityType='seat', payload='{}')` is at line 1982-1991.
- The "every previous kind still accepted" list (3734-3748) does not include `points_granted` or `points_reversed`. Add a new section after the last numbered one (35 missions starts at 3775, and there may be later sections). It should check:
  - both new kinds accepted;
  - all previous kinds including the points ones still accepted (and every previous entity type, including `points`);
  - an unknown kind refused with `notifications_kind_check`;
  - if a new entity type is added, a bad entity type refused with `notifications_entity_type_check`.
- Section 34's "unknown kind refused" test uses the string `points_granted_other`, which stays valid. Sections 23/24 use `device_import_other` and `chat_mention_other`, also fine.

## Recommendations

1. Migration `db/migrations/<ts>_mission_claim_notifications.sql`, modelled on 20261209130000: `set local lock_timeout='5s'`, drop and re-add `notifications_kind_check` with all 15 existing kinds plus `mission_claim_approved` and `mission_claim_rejected` (names are suggestions). Add the entity type only if the plan picks `mission_claim`, and then also add the `check (entity_type in (...))` swap. Write a header comment that states the expand-only reasoning in the same form as the earlier files (superset, previous image never writes the new kinds, unknown kind renders as text-only). Do not edit any applied migration.
2. Recommended entity: type `points` carrying `mission_claims.id` for both kinds. If the plan wants a precise type, `mission_claim` is a small extra constraint swap. Decide in the plan and keep types.ts, the migration and schema-check consistent. The `points` link target is the same either way.
3. In `decideClaims`: build one event per claim in the `replay:false` done branch, after `writeAudit` (line 665), pushing `missionClaimDecided(k.member_id, claimId, ...)` into an array. After the loop, call `await writeNotifications(c, scope, ctx.sub, events)` once. This is already inside `withTx` and after the `settings.enabled` check (539), so nothing is written while points are off. Update the doc comment (526-527).
4. Payload: `{ mission: <title, capped>, amount?: reward_points on approve, excerpt?: excerpt(note) }`. Add the fields to `NotificationPayload`. Cap the title the way chat caps `sender`.
5. `test:db` cases:
   - approve and reject write exactly one row each, to the claimant;
   - a replay writes none (the count is unchanged);
   - each skip reason writes none;
   - a Manager rejecting their own claim writes none (actor filter);
   - points off writes none;
   - another org's member gets nothing (R6);
   - rollback on a thrown error leaves no notification.
   Unit tests cover the builders, bell text and href. Update the existing `notifications-state.test.ts` pattern at lines 285-295.
6. Do not make the decision note mandatory in the payload. An optional excerpt, only when `note` is non-null, matches the ticket default.

## Risks

- The 1024-byte payload check fails the whole transaction (and rolls back the decision) if the title or note excerpt is not capped. Cap both and unit-test with 4-byte characters.
- If the notification call is placed before the status update or inside the replay branch, a double-decide would produce duplicate rows. The tests above guard against that.
- `writeNotifications` swallows self-notifications silently. For a claim whose member row shares the decider's `sub`, the only approve path is already skipped as `own_claim`. Reject has no such skip, so a self-reject writes nothing. That matches the ticket.
- The rollout order is safe. The previous image does not write the new kinds. After the new image deploys and the notifications exist, a rollback to the old image shows them as a text-only row with no link (the `unknown` copy). That is acceptable and the same as SIM-146.
- Schema-check numbering: another ticket may have added a section after 35. Re-check the file tail before choosing a section number.

## Open questions

- The entity choice: `points` with the claim id, or a new `mission_claim` entity type?
- Should the note excerpt be in the bell by default (ticket says yes)? It is also pushed as a Web Push body if the push pipeline reuses the bell text, so a Manager's note becomes visible on a lock screen. I have not traced the push path.
- Is per-claim or one-batch `writeNotifications` preferred? I recommend one call after the loop.
- Does the spec at `docs/spec-v1.md` (~line 1271) give the exact bell wording? I did not read it, so the copy is unconfirmed.
