## Attempt 1 — 2026-12-04
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D136). 24 files, all in the plan's file list.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1366 files, no violations".
- `pnpm test` — exit 0; Test Files 540 passed | 1 skipped (541); Tests 5377 passed | 7 skipped. Targeted re-run of
  `routes-guarded.test.ts`, the route test, the validator, tones, pg-error and `src/ui/copy` tests: 8 files, 36 tests passed.
- `pnpm build` — exit 0; the 6 new routes are listed as dynamic (`ƒ /api/character-options/**`).
- `pnpm migrate` + `pnpm test:db` — local Postgres 16 (`pg_ctlcluster 16 main start`), a temporary reviewer
  superuser role and database (dropped afterwards, cluster stopped). Migrate applied every migration through
  `20261204180000_character_options`. test:db: Test Files 34 passed (34); Tests 534 passed (534). Re-ran it 3 more
  times: green each time, so the concurrency test did not flake.
- These results match impl-log, except for one test count (see Nits).

### Acceptance criteria
- [x] Non-Admin writes are refused by the auth wrapper (403) before any side effect — evidence: all 5 write exports are
  `withAuth(..., { tier: "admin" })` (colours/route.ts:23, colours/[id]/route.ts:26, colours/order/route.ts:23,
  hair-styles/[id]/route.ts:26, hair-styles/order/route.ts:23). Route test "every write as simap:user and
  simap:manager -> 403 forbidden; nothing called" and "no token -> 401; deactivated member -> 403" assert that no
  service function and no `getPool` call ran. `routes-guarded.test.ts` passes. Handlers return only 400/404/409/422/503.
- [x] Validation refusals are 409/422 — evidence: validator unit tests (400 for shape per A2, 422 `invalid_option` /
  `invalid_order`); route tests "validator field refusals -> 422" and "service refusals map to their status and
  code"; DB tests for `option_name_taken`, `option_limit`, `last_option`, `invalid_order`.
- [x] Another org's option id is never readable or writable — evidence: every SQL string in edit.ts and
  character-options.ts goes through `orgQuery` with `org_id = $1`. The PATCH lookups are `where org_id = $1 and id = $2
  for update` (edit.ts:151, :205), and the updates repeat `org_id = $1` (edit.ts:175, :228). The reorder updates
  scope by `c.org_id = $1` / `s.org_id = $1` (edit.ts:283, :323) after `sameSet` against the org's own ids. DB test
  "org isolation": B's ids give 404 in PATCH, and 422 in a reorder both alone and when swapped into A's full list. B's
  rowState (name, hidden, sort, updated_at) is unchanged, there are no audit rows in A or B, and A's list holds no B id.
- [x] Audit rows are written for each change — evidence: `writeAudit` sits inside the tx for create, update and
  reorder (edit.ts:129, :178, :231, :286, :326) with the meta shapes from the plan. DB tests check one row per
  create, rename, hide, show and reorder. A no-op hide, a no-op reorder, `option_name_taken`, `last_option` (colours
  and styles) and the org-isolation refusals each write none.
- [x] (Plan AC 5) Unit tests for validators and tone derivation — `src/lib/validate/character-options.test.ts` (5) and
  `src/lib/character-options/tones.test.ts` (3) pass.
- [x] (Plan AC 6) `last_option` holds under concurrency — DB test "last_option under concurrency". A holder
  connection takes the marker row `for update`. Two `updateColour` calls on two other pool connections then wait:
  the `pg_stat_activity` poll sees 2 or more `wait_event_type = 'Lock'` backends before the holder commits. Result:
  one ok, one 409 `last_option`, one visible row, one audit row. Without the marker lock, both txs would lock only
  their own row, see the other row as visible under READ COMMITTED and both hide, so the test can tell the
  difference. The seed safety net (`insert ... on conflict do nothing`) does not block on a lock-only xmax, so both
  backends do wait on the marker `for update`.
- [x] (Plan AC 7) Manual API run — not done. impl-log says why (no Admin dev token, no dev server). The plan allows
  this fallback, so AC 1 and 2 rest on the route and DB tests.

Ming verification after merge: none (plan: `feature/change-game-ui` is not deployed).

### Focus points checked
- **R7**: every write route is wrapped with tier admin. Before the wrapper there is only the module export; the
  handler body starts with the uuid check (404) and `getPool`. No handler returns 401/403, and none writes before
  `withAuth` has run.
- **R6**: `scope` comes only from `ctx.scope`, and no request key names an org (`orgId` is refused with 400 by
  `onlyKeys`). Inserts take `org_id` from `$1`.
- **Lock**: `inTx` (edit.ts:53-83) runs the seed safety net, then `select ... from character_option_catalogs where
  org_id = $1 for update`, before every write. This serialises the cap, `max(sort)+1`, `last_option`, the name
  pre-check and the reorder set check. Lock order is marker before row, the same as the note given to GAME-018.
- **Cap race**: `count(*)` of the kind (hidden included) is taken under the marker lock (edit.ts:110-116), so two POSTs
  cannot both pass at 99. DB test "the 101st colour of a kind -> 409 option_limit".
- **Name uniqueness**: the pre-check uses `device_type_key(name) = device_type_key($3)` with the own id excluded
  (edit.ts:96-97), the same expression as the unique index. 23505 on `character_colours_org_kind_name_key` maps to
  409 (pg-error.ts:18-20, unit-tested). The validator applies `text()` (NFC, whitespace collapse, trim), so " RED " and
  "red" collide. A case-only rename of a row's own name is allowed (DB test).
- **No-op PATCH**: fields are diffed against the locked row (edit.ts:156-159, :210-213). With none changed, the current
  DTO is returned with no update and no audit. DB test "repeat is a no-op".
- **Body caps**: `readJson(req, 1024)` for POST and PATCH, `readJson(req, 8192)` for the order PUTs. readJson checks
  both Content-Length and the streamed byte count. 100 uuids fit easily in 8192 bytes.
- **Hex and tones**: `normaliseHex` trims, requires `#` plus 6 hex digits in any case, and returns lowercase. The DB
  check enforces lowercase too. `colourTones` wraps `rampFor` from `@/lib/sprites/palette` and does not copy the
  formula. The test compares it with `rampFor` for every seed colour.
- **Error codes**: all 5 codes are appended to `API_ERROR_CODES` (src/lib/api/error.ts:89-93) and to `apiCopy`
  (src/ui/copy/api.ts:99-103, `satisfies Record<ApiErrorCode, string>`), with the plan's text.
- **GAME-018 note**: it is added under Technical notes with the plan's text, plus a Handoff line.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the server files start with `import "server-only"`, lib stays pure, and
`check:layers` is clean. R3: no env or secrets; audit meta holds names, hex values and ids only. R6 and R7: see above.
R4: all files are in the plan. R5: green checks, and the new logic has unit, route and DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- impl-log says the route test has 9 tests. It has 10 `it` blocks (character-options-routes.test.ts:87-218). Count
  only; the tests pass.
- The concurrency poll counts every lock-waiting backend in the database, not the two update pids. This is safe
  today because `vitest.db.config.ts` sets `fileParallelism: false`. Filtering on `query like '%character_option_catalogs%'`
  would make the test independent of that setting.
- No route test sends a body over the 1024 or 8192 byte cap. The cap lives in `readJson`, which has its own tests.
- The create duplicate test uses "Red" and "RED" but not the plan's `" red "` variant. Space-insensitivity is covered
  by the rename case (character-options-edit.db.test.ts:138) and by the validator's trimming.
- A no-op PATCH, or a PATCH that ends in 404, still runs the seed safety net and takes the marker lock. This is
  harmless (it only seeds the token org) and matches plan A7.

### Follow-ups (out of scope)
- impl-log says the implementer left a superuser role `simap_ci` in the host Postgres cluster. Remove it, or record its
  password, so the next run does not need yet another role.
- The GET route does not run the seed safety net. An org with no catalog would get empty lists until its first
  Admin write or member insert. Consider this when GAME-015 or GAME-018 adds the picker.
