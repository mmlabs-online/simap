## Attempt 1 — 2026-12-05
Verdict: PASS

Scope reviewed: slice 1 only (decoder, query validator, sheet checks, `POST /api/wardrobe-items`, `GET /api/wardrobe-items/[id]/sheet`). Ming approved the plan with all defaults (D-A: licence stored as an audit row, no migration). AC4 (replace) is GAME-022.1 and was not reviewed here.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 1505 files, no violations"
- `pnpm test`: exit 0, "Test Files 592 passed | 1 skipped (593)", "Tests 5930 passed | 7 skipped (5937)" (the known contact-sheet flake did not occur)
- `pnpm build`: exit 0
- `pnpm test:db`: run against a throwaway superuser role and DB on the host Postgres 16, both dropped afterwards. Exit 0, "Test Files 43 passed (43)", "Tests 661 passed (661)". `src/server/wardrobe/sheet.db.test.ts` is included through the `src/**/*.db.test.ts` glob.
- `pnpm schema:check` / `migrate:smoke`: not needed, because no migration was added.
- These results match impl-log.md attempt 1.

### Acceptance criteria
- [x] 1. Refusals are 422 and happen before any side effect. Evidence:
  - `src/app/api/wardrobe-items/route.ts:31-49`: the query is validated (licence included), then `readBytes` runs, then `checkSheetBytes`, and only after that `getPool()`.
  - `wardrobe-sheet-routes.test.ts` › "refusals are decided before getPool and the service": 13 cases (400 `invalid_request`, 422 `invalid_option`, `licence_not_confirmed`, `image_not_png` for wrong type, no type, empty body, garbage and APNG, `image_too_large`, `image_bad_size`, `missing_frame`, `background_not_transparent`, `no_index_colours`). In every case `getPool` and `createWardrobeItem` were never called.
  - `sheet.test.ts` › "cap pre-check refuses with 409 option_limit and no Drive call".
  - Every test is green.
- [x] 2. Only Admins upload; items stay in their org. Evidence:
  - Route › "requires the admin tier…": user and manager get 403, a deactivated member gets 403, no token gets 401, and nothing is called. GET allows the user tier.
  - `sheet.db.test.ts` › "create inserts … with the token org": the Drive upload uses `scope.orgId`.
  - `sheet.db.test.ts` › "headwear stores hair_mode; the item is not listed in another org".
  - `sheet.db.test.ts` › "get: another org's item and a builtin item are 404 with no Drive call; hidden uploaded is served".
  - Every query goes through `orgQuery` with `org_id = $1` (`sheet.ts:84-90, 128-140, 177-182`).
- [x] 3. Licence confirmation is stored and audited (D-A default). Evidence:
  - `sheet.db.test.ts` › "create writes one wardrobe_item.create audit row with the licence confirmation": the audit row has `actor_sub` = caller, `created_at` is a Date, and meta is `{slot, recolourable, hairMode, version: 1, bytes, licenceConfirmed: true}`.
  - The audit row is written in the same transaction as the insert (`sheet.ts:141-155`).
  - A missing or wrong licence gives 422 and the body is never read: route › "a missing licence does not read the body".
- [—] 4. Replace: moved to GAME-022.1 (approved split). Not in scope.
- [x] 5. The server decode is hardened. Evidence:
  - `decode.test.ts`: bomb (5 MB inflate), truncated inflate, short raw data, filter byte 5, palette index out of range, type 3 without PLTE and with a bad PLTE length, tRNS on type 0/2, interlace, 16-bit, bad methods, unknown colour type, IHDR size mismatch, garbage input. Every case gives `{ok:false}` with no throw.
  - `decode.ts:85` caps inflate with `maxOutputLength`, and the whole decode is wrapped in try/catch.
- [x] 6. GET serves with an ETag and `private, no-cache`. Evidence:
  - Route › "allows the user tier and answers 200 with the image headers".
  - Route › "a matching If-None-Match is 304 with the ETag and cache headers".
  - `sheet.test.ts` › "a matching If-None-Match is 304 with no Drive call…" and › "stored bytes that are not a PNG give 502".
- [x] 7. Checks green: see above.

Ming verification after merge (not verified here; the PR must carry it): with Drive configured on a real org, create a top through the API with a filled `sprites:template` sheet. Then check that the org's Drive folder has the file `wardrobe-<id>-<uuid>.png`, and that `GET .../sheet` returns 200, then 304 on a repeat.

### Issues
None.

### Scope
Every changed source file is in the plan's file list. The `work/` changes are workflow files: ticket.md, the consult files, plan.md, impl-log.md, the GAME-022.1 ticket created per the approved split, and M-G6 in ming-todo.md. No High path was changed. The routes only import `@/server/http/respond` and `with-auth`; they do not modify them. There is no migration, which matches D-A.

### Rules (CLAUDE.md)
No violations found.
- R1: `sheet.ts` and `decode.ts` start with `import "server-only"`. `wardrobe-upload.ts` is pure lib. check:layers is clean.
- R6: queries are org-scoped and the upload uses the token's org.
- R7: 401/403 come only from `withAuth`. The service returns only 404/409/422/502/503, and `sheet.test.ts` checks that Drive failures never give 401/403.
- R3: there is no new config.
- R5: the new logic has tests.

### Blockers from review agents
None recorded by the reviewer. The `security-ai-generated-code-auditor` trigger applies (`src/server/` changed); the orchestrator copies its 🔴 findings here if there are any.

### Nits (do not block)
- `decode.ts:85`: Node's `inflateSync` ignores bytes after the end of the zlib stream. I checked this with a probe: trailing garbage or a second stream still inflates to the exact size. Such data is accepted. It is harmless, because input is capped at 64 KB and output at the exact size. The plan's AC5 list says "trailing inflate data", and the overflow form of that is covered by the bomb test; the after-stream form has no test. GAME-022.1 could add a one-line test to pin the behaviour.
- `SheetRefusal.code` is the full `ApiErrorCode` union (`sheet.ts:24-30`). A narrower union would document the possible codes. This is already noted in impl-log.
- The unlocked cap pre-check (`sheet.ts:108`) runs before `wardrobe_items_seed`, so in an org that is not seeded yet, builtin rows are not counted. The in-transaction re-count catches this and deletes the uploaded file, so it only costs one wasted upload.

### Follow-ups (out of scope)
- GAME-022.1: replace (`PUT [id]/sheet`, AC4).
- GAME-023: sheet-specific copy for `image_too_large` (the global copy says 100 KB) and `option_limit` (it says "colours"), as the plan assumes.
- A reconcile job for logged `wardrobe_drive_orphan` files (plan assumption).
