# Security review — SIM-120

## Attempt 1
Agent: `security-ai-generated-code-auditor` (2026-12-13)

Verdict: no blockers and no should-fix items. Nothing in the four focus areas stops this from passing.

What was checked: `deleteRoom` in `src/server/rooms/rooms.ts` (lines 270-369), `deactivateLocked` and
`requestMemberRemoval` in `src/server/members/manage.ts` (lines 363-590), and `src/server/audit/write.ts`, compared with
`plan.md` and with the existing `seat.*` writers in `seats.ts` and `disable.ts`. No checks or tests were run (no git diff,
no Bash access).

### Findings

**🟢 R6, org scoping of every new read and write**
- `src/server/rooms/rooms.ts:279-284`: the lock query now reads `select id, code from seats where org_id = $1 and room_id = $2 order by id for update`, through `orgQuery` (`$1` = scope org). Lock order and `for update` unchanged; only `code` added.
- `src/server/members/manage.ts:439-441`: the `released` select adds `s.room_id`; the join stays org-bound (`r.org_id = s.org_id`) and `where s.org_id = $1`.
- Every new row goes through `writeAudit`; `src/server/audit/write.ts:19-24` inserts `org_id` only from the scope's `$1`. Callers cannot supply or override `org_id`.
- No new cross-org query. Roles and authorization untouched.

**🟢 No PII or secrets in audit meta**
- `rooms.ts:335-341` (`seat.release`): `code`, `room`, `roomId`, `previousOccupantId` (member uuid), `reason`.
- `rooms.ts:350` (`seat.delete`): `code`, `room`, `roomId`, `reason`.
- `manage.ts:546-552` (`seat.release`): `code`, `room`, `roomId`, `previousOccupantId: id`, `reason`.
- No names, emails, subs or tokens. Member uuids already appear in existing meta (`disable.ts:138`, `manage.ts:512-515`). Fits SYS-03 and `write.ts:6`.

**🟢 Rows are written in the same transaction**
- `deleteRoom`: new loops (`rooms.ts:329-352`) inside the `inTx` callback starting at :277, after the deletes (:313-314), before `writeNotifications` (:353).
- Member deactivation: loop (`manage.ts:540-554`) on the same `TxClient c` passed from `inTx` by `deactivateMember` (:378) and `requestMemberRemoval` (:575-576).
- Rollback removes the seat rows too; `audit_log.entity_id` has no FK.

**🟢 R7, no 401/403 after a side effect**
- No new auth codes. Only domain 409s: `room_not_empty` (`rooms.ts:287`), `cannot_deactivate_self` (`manage.ts:421`), `member_not_empty` (:430), all before any write.

**🟢 Rows only for seats that are actually affected**
- `deleteRoom`: `occupied` (:290-295) read under the seat locks before clearing; non-forced path aborts if not empty, so `seat.release` only on a forced delete.
- Deactivation: `released` empty unless `decision === "release"` (:432-444); device-only seats not counted.

**💭 Note (not security, for the DSH-03 consumer)**
- `seat.release` meta shapes differ between writers: `seats.ts:587` writes `{code, demoted}`; the new rows write `{code, room, roomId, previousOccupantId, reason}`; room disable writes `seat.unassign` with `memberId: null` (`disable.ts:132-140`). The DSH-03 rebuild should key on `action` + `entity_id`.
- Rows from one transaction share `created_at` and have random uuid ids (plan Assumption 2).

### Follow-ups
- None for security.
