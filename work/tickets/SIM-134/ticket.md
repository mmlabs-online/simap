# SIM-134: Bulk device actions API for the holder: return, transfer, place / move / unplace

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-128 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-05 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/296 |

## Goal
A member who holds many devices can act on several at once instead of one by one: return them to the org inventory,
transfer them to one member, or place / move / remove them at a seat they occupy.

## Scope reference
- `docs/spec-v1.md` POR-03 My devices (per-device owner actions DEV-03 to DEV-05, DEV-08, DEV-09) and DEV-14 (bulk
  actions on the Devices list, Admin only; D130). This ticket extends DEV-14's bulk pattern to the holder's own devices.
- Not in the spec yet: Ming asked for it on 2026-12-05 and picked the actions (return, transfer, place / move; not
  extension). The plan records a new decision (next free D-number) and amends POR-03 (and DEV-14 if needed).
- Rules reused from the single actions: DEV-03 to DEV-05 placement (SIM-048: a User places only at seats they occupy),
  DEV-08 transfer with recipient confirmation (SIM-037.3), DEV-09 return with Admin confirmation (SIM-037.4).

## Scope
- New bulk route handlers for every tier (User, Manager, Admin), acting only on devices **the caller holds**:
  - **Return**: start a return to the org inventory for each selected device (pending until an Admin confirms, DEV-09).
  - **Transfer**: start a transfer of each selected device to one active member (each pending until the recipient
    confirms, DEV-08), with one optional note.
  - **Place / move / unplace**: put each selected device at one seat the caller occupies (with the seat role rules of
    DEV-03 to DEV-05), or back to "in my inventory".
- Same mechanics as SIM-128: at most 1,000 ids, one transaction per device written exactly as its single action,
  invalid devices skipped with a reason (not held by me, pending handoff, overdue rules, seat full, unknown id…),
  response lists done and skipped.
- Notifications as the single actions write them (recipient of a transfer, Admins for returns); the plan decides
  whether a bulk transfer gives the recipient one notification per device or one per batch, and the same for the
  Manager+ "return waiting" work item.

## Out of scope
- UI (SIM-134.1).
- Bulk extension request (Ming did not pick it).
- Changing who confirms (recipient for transfers, Admin for returns stay as today).
- Admin-side bulk on the Devices page (DEV-14, done).

## Acceptance criteria
- [ ] A member can bulk-return, bulk-transfer and bulk-place / move / unplace only devices they currently hold; any
  other selected device is skipped with a reason (it is never touched, and its existence in another member's hands is
  not revealed beyond what the single action already reveals — SIM-051).
- [ ] Each done device ends in exactly the state its single-device action leaves (pending return, pending transfer,
  placement), with the same audit row per device (SYS-03).
- [ ] Transfer to an inactive member, to oneself, or a place at a seat the caller does not occupy is refused as the
  single action refuses it (whole request 422 for a bad target, per-device skip for per-device reasons).
- [ ] Every query is org-scoped (R6); 401/403 only from the auth wrapper, domain refusals 409/422 (R7).
- [ ] At most 1,000 ids per request; body size capped as SIM-128.
- [ ] Unit and DB tests cover done/skipped for each action, a mixed selection, and a device held by someone else.

## Technical notes
- Files: `src/server/devices/bulk.ts` (new holder actions reusing the locked single-action cores in `handoffs.ts` and
  `devices.ts`), `src/lib/devices/bulk.ts`, `src/lib/validate/device-bulk.ts`, new routes under
  `src/app/api/me/devices/bulk/**` or `src/app/api/devices/bulk/**` (plan decides), `docs/spec-v1.md`,
  `work/decisions.md`.
- Risks / open questions: notification count per bulk transfer/return (one per device vs one per batch); whether
  overdue devices may still be transferred (follow the single action).

## Test plan
- Unit: validators, step mapping, report shape.
- DB: each action on held devices, skips for others, pending handoff skip, seat rules, rollback per device.

## Notes / answers from Ming
- 2026-12-05 Ming: "tôi muốn có bulk action trong page quản lí device của my portal"; actions picked: Trả về kho,
  Chuyển giao, Đặt / chuyển chỗ.

- Plan approved (2026-12-06, run-batch SIM-134 SIM-134.1, Ming: "run batch 2 ticket vừa tạo với auto approve"; chose "Chạy nối tiếp").
- Merge approved (2026-12-06, same batch; Medium only, CI green, Verdict PASS).

## Handoff

### 2026-12-06 — claude — DONE
- Agent calls: 5 (api-platform-engineer×1 54k, planner×1 73k, implementer×1 83k, reviewer×1 58k, security-ai-generated-code-auditor×1 56k; total ~324k)
- Done: holder bulk return / transfer / placement API with extracted single-action cores; D145 + spec; all checks green incl. test:db; PR #296 (tier medium, merge pre-approved in batch).
- In progress / next: CI on PR #296, then merge under the batch merge rule; SIM-134.1 (UI) next.
- Gotchas: notifications per device (batched kind needs a migration); `src/ui/devices/bulk-api.ts` guard must accept the new actions in SIM-134.1.
- 2026-12-06 — claude — MERGED by agent (batch merge rule: PASS, CI green, tier medium, merge pre-approved); checks green on main bd4733c.
