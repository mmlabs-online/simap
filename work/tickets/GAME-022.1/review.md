## Attempt 1 — 2026-12-05
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1505 files, no violations"
- `pnpm test` — exit 0, "Test Files 592 passed | 1 skipped (593); Tests 5946 passed | 7 skipped" (contact-sheet flake did not occur)
- `pnpm build` — exit 0
- `pnpm test:db` (throwaway superuser role and DB on host Postgres 16, dropped afterwards) — exit 0, "Test Files 43 passed (43); Tests 667 passed (667)"; matches impl-log.

### Acceptance criteria
- [x] Replacing a sheet bumps the version and cleans the old file — evidence: `sheet.db.test.ts` › "bumps image_version, swaps the file id and deletes the old file after commit" (v 1→2→3, Drive calls `upload:file_2`, `delete:file_1`); › "keeps name, slot, hidden, sort, recolourable and hair_mode"; `sheet.test.ts` › "uploads, then runs the CAS tx, then deletes the old file", › "an old-file delete failure logs an orphan and the result is still ok"; route › "200 returns the DTO with no-store". Code: `src/server/wardrobe/sheet.ts:290`.
- [x] Refusals are 422 (or 404/409) and happen before any side effect; 401/403 only from `withAuth` — evidence: route tests › "requires the admin tier…", › "a bad uuid is 404 before the pool", › "query and body refusals never touch the pool or the service", › "a missing licence does not read the body", › "maps service refusals to status and body, with cells when given"; `sheet.test.ts` › "refuses before upload: missing 404, builtin 422 not_allowed, no file 404, sheet check 422", › "CAS loss gives 409 image_changed…", › "an item gone during the race gives 404…", › "Drive failures give 502 or 503 and open no transaction"; `sheet.db.test.ts` › cross-org 404 (no Drive call, row untouched), builtin 422 `not_allowed` (no Drive call), CAS loss 409 (raced file kept, new file deleted). Grep of the diff for `apiError(401|403` finds nothing. Route order: `src/app/api/wardrobe-items/[id]/sheet/route.ts:67-87` (uuid → query → body → header → pool → service).
- [x] Replace is audited with the licence confirmation — evidence: `sheet.db.test.ts` › "writes one wardrobe_item.sheet_replace audit row with licenceConfirmed true" (actor_sub, entity, entity_id, created_at, meta `{slot, recolourable, version: 2, bytes, licenceConfirmed: true}`).
- [x] Replace cannot change slot or `recolourable`; extra parameter is 400 (D-J) — evidence: `wardrobe-upload.test.ts` › "extra key or repeated licence is 400; missing or other licence is 422 licence_not_confirmed"; `sheet.test.ts` › "checks the sheet against the stored slot and recolourable".
- [x] Checks green (R5) — see above.

Ming verification after merge (from plan.md, not verified here): optional manual `curl -X PUT … ?licence=confirmed` against an org with Drive configured, then confirm the old file is gone from the org's Drive folder and `GET …/sheet` returns a new ETag; a full manual run waits for GAME-023.

### Deviation from the plan (lost compare-and-set)
Plan step 3d said `Abort(refuse(409, "image_changed"))`; the implementation returns `null` from the tx callback (`sheet.ts:262`), lets `inTx` commit, and maps to 409/404 afterwards (`sheet.ts:285-288`). **Accepted.** On that path the only statement that matched rows is `lockOptionCatalog` (org lock plus an idempotent seed that is a no-op for an org that already has the item); the CAS `update` matched zero rows and no audit was written, so committing is equivalent to rolling back. The 409 is a domain code, not 401/403, and the new file is discarded before returning, so R7 and the ticket's "new file discarded" hold. It is the same pattern as `setDeviceTypeImage` (`src/server/device-types/image.ts`), and the alternative needed a change to `EditRefusal` in `character-options/edit.ts`, which is outside the plan (R4).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: validator in `src/lib/validate/wardrobe-upload.ts:65` (pure), service in `src/server/wardrobe/sheet.ts` (starts with `import "server-only"`), route is the only entry; `check:layers` clean. R2: no schema change. R6: both queries go through `orgQuery` with `org_id = $1`; cross-org DB test passes. R7: 401/403 only from `withAuth`; all refusals before the upload, CAS loss after a no-op tx. R3: no new config. R4: only the seven planned files changed (plus ticket work files); no High path touched.

### Blockers from review agents
None (to be filled by the orchestrator if a triggered review agent reports one).

### Nits (do not block)
- `src/server/wardrobe/sheet.ts:285-287`: the `!res.ok` branch is unreachable (nothing in the callback throws `Abort`); harmless.
- `src/app/api/wardrobe-items/[id]/sheet/route.ts:61`: `status as 422` cast to satisfy `apiError`'s status type; a widened local type would read more honestly.

### Follow-ups (out of scope)
- Widen `EditRefusal` / `Abort` (or add a sheet-local abort) so CAS losses in wardrobe and device-type image flows can roll back explicitly instead of committing an empty tx (already noted in impl-log).
- POST `/api/wardrobe-items` drops `cells` from service refusals; it could share the PUT route's `refusal` helper (noted in impl-log).
