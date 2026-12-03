# SIM-126.2: Import devices UI: template download, upload, preview with errors and warnings, confirm

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | plan-approval |
| Depends on | SIM-126.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T14:56Z |
| PR | — |

## Goal
An Admin imports devices from the Devices page: downloads the template, uploads the filled file, reviews every error
and warning by row and column, then confirms.

## Scope reference
- `docs/spec-v1.md` DEV-13 (D128, D129); D52 (management screens use the clean UI kit), D36 (copy in
  `src/ui/copy/`), R1.

## Scope
- Admin-only "Import devices" entry on the Devices page (hidden for Manager and User).
- Template download, file picker (CSV only), dry run call, preview table of errors and warnings, confirm, result summary
  (created, assigned, in inventory).

## Out of scope
- The API (SIM-126); `.xlsx`; editing rows in the browser.

## Acceptance criteria
- [ ] Only Admins see the import entry; Manager and User do not.
- [ ] The Admin downloads the template and uploads a `.csv` file; the dry run result lists every error and warning
  with row number, column and reason, errors visually distinct from warnings.
- [ ] Confirm is disabled while any row error remains; with only warnings, the Admin can confirm.
- [ ] After confirm, a summary shows how many devices were created, assigned and placed in the org inventory, and the
  device list refreshes; a 409/422 from confirm shows its message and nothing is created.
- [ ] Copy lives in `src/ui/copy/`; the page imports no server code (`pnpm check:layers`).

## Technical notes
- Files: `src/app/(app)/devices/**` (entry/dialog or page), `src/ui/devices/` (import components), `src/ui/copy/devices.ts`.
- Error/warning text from the server is shown as plain text (no HTML), guarding against CSV injection in the preview.

## Test plan
- Unit: preview state (errors block confirm, warnings do not), tier gating of the entry.
- Manual: upload template, a file with errors, a file with only warnings; confirm and check Devices and My devices.

## Notes / answers from Ming
- 2026-12-03 claude: renumbered from the SIM-124/125 range (those IDs were taken on `main` by another session); commits before the rename say SIM-124.
- 2026-12-03 Ming: Admin imports from a downloadable template (D128); P1.

## Handoff
- 2026-12-03 — claude — BACKLOG; created from DEV-13 (D128, D129).
