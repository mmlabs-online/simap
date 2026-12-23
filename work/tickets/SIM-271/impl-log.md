## Attempt 1 — 2026-12-23

Plan slice 1 (storage, enforcement, switch API, member screen). Approved by Ming with A1 to A6 (D242). The Admin page
and notice are SIM-271.1.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261223160000_org_settings_maintenance.sql`, `db/migrations/README.md` | Storage and its release note |
| `scripts/schema-check.mjs` | Column count 5 to 6, checks for the new column and the later-run line |
| `src/server/members/gate.ts` | One query for member status and the switch; returns `maintenance` |
| `src/server/http/with-auth.ts` | `org_maintenance` refusal, `ctx.maintenance`, gate before the route tier check |
| `src/server/org-settings/org-settings.ts` | `setMaintenance` with one audit row per change |
| `src/lib/validate/maintenance.ts`, `src/app/api/org/maintenance/route.ts` | Admin GET and PUT of the switch |
| `src/lib/api/{error,fetch,dev-fetch}.ts`, `src/ui/copy/api.ts` | New code, `onMaintenance`, message |
| `src/lib/identity/{flow,dev-flow}.ts`, `maintenance-recheck.ts` | Maintenance view and one re-check at a time |
| `src/ui/auth/{runtime.ts,AuthGate.tsx,DevGate.tsx,views.tsx}`, `src/ui/copy/auth.ts` | Member screen, handler, org switch |
| `src/ui/copy/audit.ts` | Label for `org_settings.maintenance_set` |
| `unread-summary-poll.ts`, `ai-dialog.ts`, `save-errors.ts`, `NotificationsProvider.tsx`, `seat-actions.ts`, `requests-state.ts`, `transfer-device.ts`, `bulk-result.ts` | `org_maintenance` in the eight access-code lists |
| `docs/spec-v1.md`, `work/decisions.md` | SHL-08, AUT-02, SHL-05, §4, change log, D242 |
| `work/tickets/SIM-271/screenshots/*.png` | UI PR rule |

### Tests added / changed
- `with-auth.test.ts` › *maintenance matrix*, *user on an admin route*; the old "gate not called when tier check fails"
  now expects the gate to run (new check order)
- `gate.test.ts` › *switch on -> maintenance*, SQL has no `tier`; new `gate.db.test.ts` (2)
- `org-settings.db.test.ts` › *maintenance* (5)
- new `api/org/maintenance/route.test.ts`, `validate/maintenance.test.ts`, `identity/maintenance-recheck.test.ts`
- `fetch.test.ts`, `dev-fetch.test.ts`, `flow.test.ts`, `dev-flow.test.ts`, `useCrossOrgTotal.test.ts`,
  `views.test.tsx`, `DevGate.test.tsx`
- access-code lists: `unread-summary-poll`, `save-errors`, `ai-dialog`, `seat-actions`, `requests-state`,
  `requests-flow`, `transfer-device`, `incoming-transfer` tests

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: `2689 files, no violations`
- format:check: `All matched files use the correct format`
- test: first run failed 1 (`no-literals.test.ts` read `=> Promise<` in a `DevGate.tsx` ref type as UI text; the type is
  now `() => unknown`). Re-run: `Test Files 1056 passed | 1 skipped`, `Tests 11446 passed | 7 skipped`
- build: exit 0
- migrate (local throwaway PG 16): `applied 20261223160000_org_settings_maintenance`
- schema:check: `schema check ok`
- test:db: `Test Files 103 passed`, `Tests 1794 passed`

### Screenshots
`screenshots/maintenance-desktop-light.png`, `screenshots/maintenance-mobile-dark.png`: `next dev` with the dev gate,
Playwright answering `/api/me` with 403 `org_maintenance`. The dev gate has only "Try again"; "Switch organization" and
"Sign out" are covered by `views.test.tsx`.

### Deviations from the plan
- Migration version `20261223160000` (not `…150000`, which the approved SIM-269 plan takes).
- `createMaintenanceRecheck` takes `recheck: () => unknown` (see the test note above).
- Not run: the local run of acceptance criterion 6 (switch off, press "Try again") in a browser against a real token.
  "Try again" is the existing `check()`; the Identity gate has no component test, so `AuthGate.tsx` (handler, org
  switch) is verified by typecheck and code read only.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-271.1: Admin page and notice (`/api/me` sends `maintenance`).
- Suppressing notifications and Web Push during maintenance (A3), only if Ming wants it.
- `org_settings.season_set` has no label in `src/ui/copy/audit.ts` (the Audit page shows the raw code).
- Release: run `migrate` before the new image, or every request answers 503. Rolling the image back while an org is in
  maintenance opens that org to everyone (put both in the PR notes).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +1004 / -60 lines before this log (about 590 added lines are tests), above the plan's 750 estimate.

## Attempt 2 — 2026-12-23 (rework: review attempt 1, issue 1)

Merged `origin/main` (`572c2eb3`, with SIM-269) into the branch; no rebase, no behaviour change.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/README.md`, `work/decisions.md` | Conflicts: both sides kept, SIM-269 first; D242 to D243 |
| `docs/spec-v1.md` | Conflict in the change log: both rows kept, D243 above D242; D242 to D243 in SHL-05, SHL-08 |
| `db/migrations/20261223160000_org_settings_maintenance.sql` | Header comment D242 to D243 (version unchanged) |

### Decision number
This ticket's decision is **D243**. `plan.md` (not edited) and the attempt 1 notes above still say D242 for it. SIM-269's
own D242 references are unchanged.

### Tests added / changed
None.

### Checks (actual output summary, merged tree)
The local throwaway database was dropped and recreated (the migration checksum changed).
- install --frozen-lockfile: already up to date
- format:check: `All matched files use the correct format`
- typecheck: exit 0
- check:layers: `2697 files, no violations`
- test: `Test Files 1057 passed | 1 skipped`, `Tests 11459 passed | 7 skipped`
- build: exit 0
- migrate (empty database): exit 0, `…150000_points_event_hold` then `…160000_org_settings_maintenance`
- schema:check: `schema check ok`
- test:db: `Test Files 104 passed`, `Tests 1810 passed`

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The review's nits (gate without a row, long comment line in `fetch.ts`) are not changed: rework fixes the listed
  issue only.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: the merge plus the renumber lines and this section.
