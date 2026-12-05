Verdict: PASS
## Attempt 1 — 2026-12-04

Reviewed `git diff origin/feature/change-game-ui...HEAD` (code commits b4194adb, 5042068f; later commits only touch
work files). DB checks used a throwaway superuser role/database `rv017` on the host Postgres 16 cluster, dropped
afterwards; no `.env*` values read.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1398 files, no violations".
- `pnpm test` — exit 1: 549 files / 5479 tests passed, 1 failed: `scripts/sprites/contact-sheet.test.ts > CLI renders
  the committed atlas into --out` (5717 ms, over the 5 s default timeout). **Pre-existing and environmental, not caused
  by this diff**: (a) the diff touches nothing under `scripts/sprites`, `public/` or `src/lib/sprites`; (b) on a
  detached worktree of `origin/feature/change-game-ui` (2de83fca) the same test fails the same way (7157 ms timeout);
  (c) with `--testTimeout=60000` it passes 8/8 on both the base and HEAD. Accepted as not a blocker for this ticket.
- `pnpm build` — exit 0; `/api/wardrobe-items`, `/api/wardrobe-items/[id]`, `/api/wardrobe-items/order` listed.
- `pnpm migrate` — exit 0, `applied 20261204200000_wardrobe_items`.
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm test:db` — exit 0, 36 files, 549 tests passed (matches impl-log).
- `pnpm schema:check` — exit 0, "schema check ok"; all seven stage-22 lines pass (pre-existing orgs incl.
  `oldRoomOrg`/`stage2Org` seeded via the marker column, previous-image member insert, no-marker org, re-seed survival,
  constraint refusals, uploaded-style row, catalogue). No failing line.

impl-log's check summary matches these runs.

### Acceptance criteria
- [x] 1 Migration forward-only, every org seeded — `db/migrations/20261204200000_wardrobe_items.sql` is the only
  migration change (added file); contains only `set local lock_timeout`, `add column` (nullable, no default), `create
  table`, `create unique index`, `create function` x2, `create trigger`, backfill `select`; no drop/rename. Timestamp
  later than newest on both remotes (impl-log). Seed values equal the plan and `BUNDLED_ITEMS`. Evidence: schema:check
  stage 22 lines 1-3; `wardrobe.db.test.ts › seeds a new org…`, `› an org seeded before this migration…`, `› an org
  with no marker…` pass.
- [x] 2 Non-Admin writes refused by the wrapper; domain refusals 409/422 — PATCH/PUT use `withAuth(…, {tier:"admin"})`,
  GET `tier:"user"`. Handlers return only 503/404/400 literals plus validator (400/422) and service (404/422) refusals.
  Evidence: `wardrobe-items-routes.test.ts › every write as simap:user and simap:manager -> 403…`, `› no token -> 401;
  deactivated member -> 403…`, `› super_admin grant…`; `routes-guarded.test.ts` (auto-discovers `route.ts`) passes.
- [x] 3 Another org's items never visible — every SQL in `src/server/wardrobe/{wardrobe,edit}.ts` goes through
  `orgQuery` with `org_id = $1`, updates repeat it; org only from `ctx.scope`. Evidence: `wardrobe-edit.db.test.ts ›
  org isolation…` (PATCH 404, reorder 422 alone and mixed, B unchanged, no audit), `› an unknown uuid and a colour id ->
  404`, `wardrobe.db.test.ts › org scope…`.
- [x] 4 `pnpm test:db` covers seed, hide and scope — both new db files pass (seed, re-seed, race, constraints, rename,
  hide/show, reorder, isolation) plus the new `character-options-edit.db.test.ts › org without a marker row…`.
- [x] 5 Unit tests for validators — `src/lib/validate/wardrobe.test.ts`, `src/lib/wardrobe/seed.test.ts`,
  `pg-error.test.ts` wardrobe case pass under `pnpm test`.
- [x] 6 Manual API as Admin and User — not run (no dev token in this environment); impl-log says so and AC 2/3 rest on
  route and DB tests, the fallback the plan allows.

Ming verification after merge: none (plan).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: new server files start with `import "server-only"`; routes are the only importers of `src/server/**`; lib files
  are pure; `check:layers` clean.
- R2: one new expand-only, forward-only migration; no applied file edited; previous image keeps working (old-column
  member insert tested in db test and schema:check stage 22).
- R6: `wardrobe_items.org_id not null`, `unique (org_id, id)`; all queries org-scoped via `orgQuery`; validators reject
  `orgId` keys (400).
- R7: 401/403 only from `withAuth`; the GET seed safety net is a side effect after the wrapper, not followed by any
  auth decision.
- R4: every changed file is in the plan's file list (plus `work/ming-todo.md` M-G3 approval bookkeeping and ticket
  work files).
- R5: checks green apart from the pre-existing contact-sheet timeout above; new logic tested.

Lock-path check: the shared `inTx` safety net now calls `wardrobe_items_seed`; on a seeded org its `update … where
wardrobe_seeded_at is null` matches no visible row, so it does not wait on another transaction's `for update`, and the
existing GAME-014 db tests (incl. `last_option` under concurrency) stay green.

### Blockers from review agents
None copied here (security-review.md attempt 1 is a separate file; the orchestrator copies any 🔴 finding).

### Nits (do not block)
- `src/lib/validate/wardrobe.ts:17-21` re-implements the plain-object / allowed-keys checks inline instead of the
  `isPlainObject` / `onlyKeys` helpers the plan named (step 3). Behaviour is equivalent and tested.
- `src/server/character-options/edit.ts:62` the updated comment line runs past the usual 120-column width of nearby
  comments (oxfmt does not wrap comments).

### Follow-ups (out of scope)
- `scripts/sprites/contact-sheet.test.ts` CLI test exceeds the 5 s default timeout on this sandbox on the base branch
  too; give it an explicit longer timeout (separate ticket or `/solo` on the track).
- Re-check migration timestamp order at the track merge into `main` (plan Hotspots).
