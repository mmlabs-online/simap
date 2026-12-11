## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261211130000_org_ai_settings.sql | New `org_ai_settings` table (spec §4); sorts after 20261211120000 |
| db/migrations/README.md | Schema entry |
| db/ai-keyring.js, db/ai-keyring.test.ts | Shared AES-256-GCM keyring core and tests (incl. migration drift guard) |
| db/ai-keys-rotate.js, db/ai-keys-rotate.test.ts | `pnpm ai-keys:rotate` and fake-client tests |
| src/server/ai/keyring.ts, keyring.test.ts | server-only lazy env wrapper |
| src/server/ai/settings.ts, settings.test.ts, settings.db.test.ts | get/read/save/remove (all SQL via orgQuery), unit and DB tests |
| src/app/api/org/ai-settings/route.ts, route.test.ts | GET/PUT/DELETE, admin only, no-store |
| src/lib/ai-settings.ts, .test.ts | Shared types, curated models, view reader |
| src/lib/validate/ai-settings.ts, .test.ts | PUT validator |
| src/lib/api/error.ts, src/ui/copy/api.ts | Four new error codes and messages |
| src/ui/copy/ai-settings.ts | Page copy (D36) |
| src/ui/ai-settings/{ai-settings-api,ai-settings-state,AiSettingsView,AiSettingsPage}.ts(x) and tests (api, state, view) | Settings → AI page |
| src/ui/index.ts, src/app/(app)/configurations/ai/page.tsx | Export and route page |
| src/lib/nav.ts, icons.ts, src/ui/copy/shell.ts, copy/configurations.ts | AI Configurations child, `smart_toy` icon, labels |
| src/lib/nav.test.ts, src/ui/NavGroup.test.tsx, AppShellView.test.tsx, configurations/ConfigurationsView.test.tsx | Expected lists gain `ai` |
| scripts/schema-check.mjs | "1 later run applies org_ai_settings" and section 40 |
| .env.example | `SIMAP_AI_KEYRING=` (name only) with format comment |
| package.json, CLAUDE.md | `ai-keys:rotate` script and Commands entry |

### Tests added / changed
- All tests listed in the plan were written (db/ai-keyring, db/ai-keys-rotate, server keyring/settings/settings.db, route, lib, validator, UI api/state/view, nav and shell tests, schema-check section 40).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: ok. check:layers: 2161 files, no violations.
- test: 848 files passed, 1 skipped; 8656 tests passed, 7 skipped.
- build: ok.
- migrate:smoke: migrate smoke ok. migrate: applied 20261211130000_org_ai_settings. schema:check: schema check ok.
- test:db: 69 files, 1123 tests passed (local DATABASE_URL). One earlier run had a failure in the unrelated `src/server/layout/layout.db.test.ts` (seat.set_change audit row); it passed on rerun (looks flaky, not touched).

### Out-of-plan files
None.

### Deviations / notes
- Local Postgres was not running at start; I started the local cluster (`pg_ctlcluster 16 main start`). Only the local DB was used.
- `.env.example` could not be read in this environment (read denied); I appended the plan's block with `cat >>`. Not verified by reading back.
- `src/server/ai/keyring.ts` casts the JS types to named TS types; no `@ts-expect-error` needed (JSDoc types resolve).
- Remove-key confirm uses `EntityFormDialog` rendered inside the view.
- UI Settings: status shows "API key needs re-entry (Off)" for the re-entry state.

### Follow-ups (noticed, not done)
- Ship `db/ai-keyring.js` and `db/ai-keys-rotate.js` in the image (plan A4; Dockerfile is a High path).

### Scope self-check
- Could the diff be smaller? No; follows the plan's file list.

## Attempt 2 — review fixes
Reason: review.md issues 1-3 and nits (review-security.md findings 1-2, note 3). These go slightly beyond the plan's literal wording (the plan named the rotation skip and `autoComplete="off"`).

### Files touched
- `scripts/schema-check.mjs` (section 40): removed the names-only `||` fallback; columns compared as sorted `name -> type:nullable` entries, independent of row order.
- `db/ai-keys-rotate.js`: every row is trial-decrypted first; a row on the current id counts as `current` only if `decryptKey` succeeds, else `failed` + `cannot decrypt org <id>`. `begin` moved inside the try, so a dropped connection counts the row as failed and the counts still print.
- `db/ai-keys-rotate.test.ts`: cases for same id with a different key (failed 1) and a dropped connection at `begin` (counts still logged).
- `src/ui/ai-settings/AiSettingsView.tsx` + test: key input uses `name="ai-provider-secret"`, `autoComplete="new-password"`, `data-1p-ignore`, `data-lpignore="true"`; test asserts the literals (nit fixed).
- `db/ai-keyring.js`: `{ authTagLength: 16 }` on `createCipheriv` and `createDecipheriv`.

### Checks (DATABASE_URL local)
- format:check, typecheck, check:layers, build: exit 0.
- `pnpm test`: Tests 8658 passed | 7 skipped (8665).
- `pnpm migrate:smoke`: "migrate smoke ok". `pnpm schema:check`: "schema check ok". `pnpm test:db`: Test Files 69 passed, Tests 1123 passed.

### Out-of-plan files
None. Follow-ups: unchanged.

## Merge with main (orchestrator, 2026-12-11)
- SIM-202 (#439) merged `20261211150000_chat_images.sql` and `20261211150100_chat_images_validate.sql`, and took schema-check section 40. The migrator refuses a migration older than the newest applied one (`db/migrator.js:75`), so this ticket's migration is renamed to `20261211160000_org_ai_settings.sql`. Its schema-check section is now **41**, and its "later run" check reads `laterOnly`. The README and `db/ai-keyring.test.ts` references are updated.
- Re-run after the merge: format:check, typecheck, check:layers, test (8708 passed), build, migrate:smoke, schema:check (section 41 passes) and test:db (1129 passed) are all green.
