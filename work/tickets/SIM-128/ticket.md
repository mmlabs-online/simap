# SIM-128: Bulk device actions API: assign, take back, delete, export selected

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-127 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/271 |

## Goal
An Admin runs one action (assign, take back, delete, export) on many selected devices through the API; devices the
action cannot apply to are skipped with a reason and the rest apply.

## Scope reference
- `docs/spec-v1.md` DEV-14 (D130); DEV-01, DEV-07, DEV-09, D31; DSH-02 export (D27); NTF-01; R6, R7, SYS-03.
- Split of the bulk-actions request (Ming 2026-12-03): API here, Devices page UI in SIM-128.1.

## Scope
- Bulk assign: org-inventory devices to one active member with one optional note and expiry (DEV-07 rules per device).
- Bulk take back: owned devices to the org inventory as the DEV-09 Admin return.
- Bulk delete: DEV-01 / D31 delete rules per device.
- Export selected: the DSH-02 device CSV limited to the given ids.
- Response per action lists done and skipped devices (id, reason).
- One NTF-01 notification per receiving member per bulk assign, reusing the SIM-127 assign notification path.

## Out of scope
- The Devices page selection, action bar and dialogs (SIM-128.1).
- Bulk transfer, bulk placement, bulk edit of fields; any Manager or User access.

## Acceptance criteria
- [ ] Only an Admin (incl. D86) runs a bulk action; a Manager or User gets 422 `not_allowed` before any write (R7).
- [ ] More than 1,000 ids, an empty list or a malformed body → 422 with nothing written.
- [ ] Each action applies the single-device rules to every selected device; a device that fails them (wrong state,
  pending handoff, placed for delete, unknown or other-org id) is skipped with a reason, every other device is written,
  and the response lists done and skipped ids.
- [ ] Every written device gets the same audit row(s) as the single action (SYS-03); every query is org-scoped (R6).
- [ ] A bulk assign sends the receiving member one notification ("N devices assigned to you"), none when the Admin
  assigns to themselves.
- [ ] Export selected returns the DSH-02 device CSV (UTF-8 BOM, CRLF, same columns) with only the selected org devices.

## Technical notes
- Files: new route handlers under `src/app/api/devices/bulk/**` (or one `POST /api/devices/bulk` with an `action`
  field — planner decides with the api consultant), device services in `src/server/**`, body validator in
  `src/lib/validate/`, export filter in the export service.
- Risks / open questions: per-device transactions vs one transaction with savepoints; lock order for many devices
  (sort ids); whether take back of a device with a pending handoff cancels it or skips it (follow the single take-back).

## Test plan
- Unit: body validator; skip reasons per action; Admin gate; notification grouping.
- DB (`pnpm test:db`): mixed valid/invalid selection writes only valid devices with audit rows; other-org ids skipped.
- Manual: run each action with curl on a dev org.

## Notes / answers from Ming
- 2026-12-03: actions Assign, Take back, Delete, Export selected; Admin only; skip invalid devices; P2.

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 5, about 368k subagent tokens (api-platform-engineer×1 64k, planner×1 83k, implementer×1 98k, reviewer×1 76k, security-ai-generated-code-auditor×1 46k; default models).
- Done: four Admin-only bulk routes (assign, take-back, delete, export), shared single-device cores, validator, pure driver, tests. Review PASS on attempt 1; security review has no 🔴.
- In progress / next: Ming reviews and merges PR #271; then SIM-128.1 (UI).
- Gotchas: the session branch is `claude/adoring-rubin-5rygcz`, not `ticket/SIM-128`. The board on `main` was not updated (this session cannot push `main`). The local Postgres for `test:db` crashed at teardown (sandbox permission on pg_control); CI runs `test:db`.
