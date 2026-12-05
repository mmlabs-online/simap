# SIM-126.1: Confirm device CSV import: transaction, audit, notification

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | api, db, security |
| Gate | plan-approval |
| Depends on | SIM-126 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/263 |

## Goal
An Admin confirms a device CSV import: every device is created (and assigned by owner email) in one transaction or
none, with audit rows and one notification per receiving member.

## Scope reference
- `docs/spec-v1.md` DEV-13 (D128, D129) *Dry run and confirm*; DEV-07; NTF-01 Devices bullet; R2, R6, R7, SYS-02, SYS-03.
- Split from SIM-126 (Ming approved 2026-12-03); design outline in `work/tickets/SIM-126/plan.md` → `## Split proposal`.

## Scope
- `POST /api/devices/import` (same body and Admin gate as the SIM-126 dry run, 422 `not_allowed` per A1) re-parses
  and re-validates inside one transaction (statement/lock timeouts, per-org advisory lock, matched members `for share`).
- Bulk insert of devices (owner and holding inline), `device.create` / `device.assign` audit rows (assign after create
  in DEV-11 order), one `device_import_assigned` notification per receiving member (none for the importer).
- Forward-only migration adding the notification kind; mirror it in notification types, DTO, copy and link to My devices.

## Out of scope
- Parser, validator, template and dry run (SIM-126); the page (SIM-126.2); manual assign notification (SIM-127).

## Acceptance criteria
- [ ] Only an Admin (incl. D86) confirms; a Manager or User gets 422 `not_allowed` before any write (A1).
- [ ] Confirm creates every device in one transaction or none; any row error at confirm time → 422 `import_invalid`
  with nothing written; a unique-constraint race → 409 after rollback.
- [ ] An `owner_email` matching an active member assigns the device as DEV-07; otherwise it lands in the org
  inventory; a member deactivated since the dry run → inventory with a warning in the 201 response.
- [ ] One `device.create` audit row per device and one `device.assign` per assigned device; DEV-11 history shows
  create before assign.
- [ ] Each receiving member other than the importer gets exactly one notification per import, linking to My devices.
- [ ] The migration is expand-only (old kinds still pass, unknown kinds rejected) and has a README rollback note.

## Technical notes
- See SIM-126 consult files and plan `## Split proposal`.

## Test plan
- DB (`pnpm test:db`): all-or-nothing, concurrent single create → 409, two imports serialize, owner vs inventory,
  deactivated member, audit counts and order, notifications per member, migration.

## Notes / answers from Ming
- Plan approved (2026-12-03): Ming "duyệt plan SIM-126.1" (incl. decisions D-1, D-3 to D-6).
- 2026-12-03 claude: renumbered from the SIM-124/125 range (those IDs were taken on `main` by another session); commits before the rename say SIM-124.
- 2026-12-03 Ming: split of SIM-126 approved ("đồng ý chia"); A1 (422 `not_allowed`) approved.

## Handoff
- 2026-12-03 — claude — BACKLOG; created from the SIM-126 split proposal.

### 2026-12-03 — claude — BLOCKED
- Agent calls: 3 (api-platform-engineer×1 29k, database-optimizer×1 40k, planner×1; default models)
- Done: consults saved; plan.md READY (confirm route, migration `20261204090000_notification_device_import.sql`, bulk insert, audit, notifications, final row values; decisions D-1, D-3 to D-6).
- In progress / next: Ming approves the plan; then IMPLEMENT.
- Gotchas: SIM-127 edits the same notification files; 55P03 → 409 `import_busy`, 57014 → 503.

### 2026-12-03 — claude — DONE
- Agent calls: 7 (api-platform-engineer×1 29k, database-optimizer×1 40k, planner×1 133k, implementer×1 95k, reviewer×1 76k, security-ai-generated-code-auditor×1 52k; default models)
- Done: confirm route, bulk insert, audit, notifications, migration, final row values; review PASS attempt 1; security 0 🔴/0 🟡; PR opened.
- In progress / next: Ming merges PR 263; then SIM-126.2 (UI, plan approval as P1) and SIM-127.
- Gotchas: SIM-127 touches the same notification files; branch could not be force-pushed, so it was restarted from main via a plain merge.

