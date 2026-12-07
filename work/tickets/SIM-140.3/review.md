# Review — SIM-140.3

## Attempt 1 — 2026-12-07
Verdict: REWORK

### Checks (run by reviewer)
Local Postgres 16, `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap` passed as an env var (no .env file).
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1716 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1612 files, no violations"
- `CI=true pnpm test` — exit 0; "Test Files 636 passed | 1 skipped (637)", "Tests 6567 passed | 7 skipped (6574)"
- `pnpm build` — exit 0
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok"
- `pnpm migrate` — exit 0, "up to date" (20261207120000_map_items_custom already applied)
- `pnpm schema:check` — exit 0, "schema check ok"; section 29 (20 passes: columns exist, library rows
  `origin = 'library'` with null custom columns, `custom_seq` 0, old-shape 6-column insert and old-image update
  succeed, every refusal with 23514 and its constraint name, `map_items_seed` leaves a custom row untouched) and the
  fixed "11 SIM-042 backfill leaves existing rows unchanged" pass.
- `pnpm test:db` — exit 0; "Test Files 46 passed (46)", "Tests 705 passed (705)" (includes
  `src/server/layout/custom-items.db.test.ts`, cases C1-C6, C8-C12).
- Goldens: `git diff --stat origin/main...HEAD -- '**/__snapshots__/**'` empty.
- Reviewer results match impl-log.md.

### Acceptance criteria
- [ ] 1 DB tests: list, save, read, walk, draw, R6 — PARTIAL. Evidence for the behaviours named in the criterion text:
  C1 list (`custom-items.db.test.ts:177`), C2 save/read through the route pre-check (`:214`), C5 walk with blocks
  honoured (`:268`), C6 draw (`:285`), C8 R6 (`:311`), C10 image GET (`:374`), all green. But the plan's verification
  for this criterion is "cases C1-C12 in *Tests to write*" (`plan.md:54`), and C7 (`plan.md:173`) is missing — see
  Issue 1.
- [x] 2 Previous image keeps working (expand-only) — evidence: `pnpm schema:check` section 29 and fixed section 11
  green (above). Migration read: `db/migrations/20261207120000_map_items_custom.sql` only `add column` (nullable, or
  `not null default` constant) and `add constraint … check`, `set local lock_timeout`, column comments; no
  drop/rename/retype; `map_items_seed` not redefined. Every check is null-safe (`kind is not null and kind in …`,
  `is false`, `is distinct from`). README entry `db/migrations/README.md:188-197`.
- [x] 3 Catalog list returns 77 library + 200 custom rows — evidence: `custom-items.db.test.ts:392` C11
  (`LIBRARY_ITEMS.length + customMax` = `select count(*)`, all 200 keys present) green;
  `src/lib/map-items/library.test.ts` L2 green; `MAP_ITEM_LIMITS.list = 400`, `customMax = 200`
  (`src/lib/map-items/types.ts:11-14`).
- [x] 4 All checks pass, incl. `pnpm test:db` — evidence: all checks above green locally.

Ming verification after merge: none for this PR; after the release is deployed Ming does M-147 (record date and image
tag in `work/tickets/SIM-140.4/ticket.md`) before SIM-140.4 runs.

### Issues
#### Issue 1 — 🔴 blocker — missing planned test (C7, editor round trip, architect R-I)
- **Where**: `src/server/layout/custom-items.db.test.ts` (no C7 case); `plan.md:54` (AC 1 verification: "cases C1-C12"),
  `plan.md:173` (C7); `impl-log.md:47` (deviation "not written … Left as a follow-up").
- **Expected**: the Ming-approved plan lists C7 as part of AC 1's evidence. It is the only test of the ticket's stated
  goal ("so a rollback or an older editor never meets unknown rows"): this release's editor becomes the "older editor"
  that SIM-140.4 relies on, and layout save is delete-all plus re-insert, so an editor that drops or refuses custom
  fixtures/floors loses data (R-I). C2/C5/C6 exercise the server and the draw path, not the client path
  (`editorSpecs` → `initEditor` / `withoutDeskFixtures` → `savePayload` → `validateLayoutSaveSpec` with the editor's
  specs). "The editor receives the same DTOs" is a claim without a test. The implementer gave no technical reason
  for skipping it and did not escalate it; a planned test cannot be dropped on the implementer's judgement alone
  (R4, R5).
- **Actual**: no test loads a DB-read layout with custom rows into the editor and saves it back.
- **Fix instruction**: add `it("C7 round trip (R-I): the editor re-saves custom fixtures and floors unchanged", …)` to
  `src/server/layout/custom-items.db.test.ts`. Steps: for org A, save the C2 body (fixtures `custom.1`@(1,1,0),
  `custom.2`@(5,5,90), floor zone `custom.3`); `read(o)`; `listMapItems(pool, o.scope, { includeHidden: true })` for
  the palette. Build the editor state with
  `initEditor(<MapView from the read: layout, items, unplaced, seatShapes, seatDevices, version, truncated>, palette)`
  from `@/lib/layout-editor/editor-state` (build the `MapView` the way `editor-state.test.ts:28` `view()` does). Assert
  the draft still holds both custom fixtures (none dropped by `withoutDeskFixtures`), then
  `const p = savePayload(state)`; expect `p.ok` true; pass `p.value` through `save(o, p.value)` (route pre-check +
  `saveRoomLayout`); expect ok; `read(o)` again and expect the same fixtures (sprite, x, y, rotation) and floors as the
  first read. `src/lib/layout-editor/editor-state.ts` imports only `@/lib/**` and local modules, so a server test may
  import it (server → lib, R1). Record the `pnpm test:db` run in impl-log.md.

### Rules (CLAUDE.md)
- R1: no violations (`pnpm check:layers` clean; pure mapping in `src/lib/sprites/item-spec.ts`; server imports lib;
  route imports lib + server).
- R2: new forward-only file, expand-only, README entry; no applied migration edited.
- R6: every new/changed query is `orgQuery` with `org_id = $1` (`save.ts:156-161`, `save.ts:333-338`,
  `layout.ts` unchanged query, `image.ts` `selectImage`); specs are built only from the caller's org rows; C8 pins a
  foreign key → 422 and a foreign image → 404. `created_by` is never selected (`COLS`, `SPEC_COLS`).
- R7: no new auth codes; refusals stay 404/409/422 before writes (C3 asserts `layout_version` unchanged).
- R4: only out-of-plan product-adjacent file is `src/server/layout/save.test.ts` (regex follows the new select list),
  justified in impl-log. `work/ming-todo.md` changed only by the plan-approval commit (M-148), not by the implementer.
- R5: blocked by Issue 1 (planned test missing); otherwise new logic has tests (S3-S7, L1-L2, V1-V3, RT1, SS1,
  C1-C6, C8-C12).

### Blockers from review agents
- None: security-review.md (Attempt 1) has no 🔴 and no 🟡 findings.

### Nits (do not block)
- C6 (`custom-items.db.test.ts:305`) asserts a `placeholder` op on layer `wall` but not the plan's "1×1 box at
  rotation 90" detail.
- C3 (`custom-items.db.test.ts:250-252`) does not assert `layout_version` unchanged after the seat-sprite refusal
  (route pre-check, so nothing can be written, but the loop above checks it for every other case).
- `customOf` (`src/server/map-items/map-items.ts:45-55`) repeats the kind/boolean validation of `customItemSpec`;
  harmless (both fail closed) but two places to keep in sync.
- C10 uses a fresh unseeded org for the cross-org image check instead of a second seeded org (impl-log deviation);
  C8 covers the seeded case.

### Follow-ups (out of scope)
- FU2-FU4 from plan.md unchanged (client image cache across org switch; next library migration name clashes;
  SIM-140.4 allocator/limits/art-write rules).

## Attempt 2 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
Local Postgres 16, `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap` passed as an env var (no .env file).
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1716 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1612 files, no violations"
- `CI=true pnpm test` — exit 0; "Test Files 636 passed | 1 skipped (637)", "Tests 6567 passed | 7 skipped (6574)"
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0; "Test Files 46 passed (46)", "Tests 706 passed (706)" (one more than Attempt 1: C7).
- C7 alone (`custom-items.db.test.ts -t C7`): "✓ … C7 round trip (R-I): the editor re-saves custom fixtures and
  floors unchanged".
- Migration, `scripts/schema-check.mjs` and all product code unchanged since Attempt 1, so the Attempt 1
  `migrate:smoke` / `migrate` / `schema:check` results stand.
- Reviewer results match impl-log.md Attempt 2.

### Rework scope
`git diff 284aeaa5 HEAD` (since review Attempt 1): `src/server/layout/custom-items.db.test.ts` (+41: one import of
`initEditor`/`savePayload` from `@/lib/layout-editor/editor-state`, one new `it`), `impl-log.md` (Attempt 2 section),
plus orchestrator bookkeeping (`review.md` blockers-from-agents line, `ticket.md` Attempts/claim). No product code,
migration or other test changed.

### Acceptance criteria
- [x] 1 DB tests: list, save, read, walk, draw, R6 — now complete: C1-C12 all present and green. C7
  (`custom-items.db.test.ts:235`) saves the C2 body, reads it, builds `initEditor(view, palette)` from the DB read and
  the full palette, asserts both custom fixtures survive in the draft (`:262-263`, so `withoutDeskFixtures` drops
  neither), runs `savePayload`, saves through the route pre-check + `saveRoomLayout`, re-reads, and asserts the same
  fixtures (sprite, x, y, rotation) and floors (`:266-272`). Follows the Attempt 1 fix instruction.
- [x] 2 Previous image keeps working (expand-only) — unchanged since Attempt 1 (evidence there).
- [x] 3 Catalog list returns 77 library + 200 custom rows — unchanged since Attempt 1 (C11, L2 green).
- [x] 4 All checks pass, incl. `pnpm test:db` — all green above.

Ming verification after merge: none for this PR; after the release is deployed Ming does M-147 (record date and image
tag in `work/tickets/SIM-140.4/ticket.md`) before SIM-140.4 runs.

### Issues
- Attempt 1 Issue 1 (missing C7): fixed.
- None new.

### Rules (CLAUDE.md)
- R1: the server test imports `@/lib/layout-editor/editor-state` (server → lib, allowed); `check:layers` clean.
- R4: rework touched only the test file named in the fix instruction.
- R5: checks green; C7 now covers the editor round trip.
- R2, R6, R7: unchanged since Attempt 1, no violations.

### Blockers from review agents
- None: security-review.md (Attempt 1) has no 🔴 and no 🟡 findings; the rework adds only a test.

### Nits (do not block)
- C7 does not itself assert `before.layout.floors` is non-empty before comparing; it relies on using the same body
  as C2, which asserts the floor `custom.3` reads back. A one-line `expect(before.layout.floors).toHaveLength(1)`
  would make C7 self-contained.
- Attempt 1 nits (C6 detail, C3 `layout_version` check, `customOf` duplication, C10 org choice) still apply.

### Follow-ups (out of scope)
- FU2-FU4 from plan.md unchanged.
