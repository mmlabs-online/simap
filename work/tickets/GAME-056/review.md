## Attempt 1 — 2026-12-23
Verdict: PASS

Merge condition: PR #566 (GAME-055) was still open at review time. Do not merge this ticket before it.

### Checks (run by reviewer)
Local throwaway Postgres 16. Results match `impl-log.md`.
- `pnpm format:check` — exit 0, 2743 files
- `pnpm check:layers` — exit 0, 2604 files, no violations
- `pnpm typecheck` — exit 0
- `pnpm build` — exit 0
- `pnpm vitest run --shard=1/2` and `2/2` — exit 0; 5736 + 5369 = 11105 passed, 7 skipped (the known `verify.test.ts` flake did not occur)
- `pnpm schema:check` — exit 0, 744 pass lines, no failure
- `pnpm migrate:smoke` — exit 0
- `pnpm test:db` — exit 0, 96 files, 1658 passed
- By hand, on a scratch database (created and dropped): all earlier migrations, five prepared orgs, then the new file twice.

  | Org | Pets before → after |
  |---|---|
  | Plain, marked | 13 → 19 |
  | Admin-edited shiba, existing `bell_cat` and `magician`, an upload also named "Dino" | 16 → 20 (only the four missing keys) |
  | Unmarked, no pets | 0 → 19 |
  | Unmarked, only corgi | 1 → 19 |
  | No members, only a group | 0 → 19 |
  | Created after the migration | 19, sort 0..18, 500, visible, not recolourable |

  No earlier row changed or was deleted, no set marker changed, no marker is left null, and the second run changed no row.

### Acceptance criteria
- [ ] Runs only after GAME-055 is merged — PENDING, a merge-order step and not a code issue: #566 is open. The commit sits on top of GAME-055, so this branch cannot reach `main` without the art. The other half of the plan's evidence is met: `scripts/sprites/pets.test.ts:107` checks that script and lib `PET_IDS` are equal, and passes.
- [x] One of each pet per org, visible, not recolourable, 500 — evidence: `schema:check` 46 and 46f; `pets.db.test.ts` new-org, GAME-056 backfill and unmarked cases; manual run
- [x] Re-run or existing key adds nothing and keeps Admin edits — evidence: GAME-056 re-run and edited `bell_cat` cases; 46f `critterEditOrg`; manual run
- [x] R6 — evidence: GAME-056 R6 case (list has none of A's ids, PATCH 404, reorder 422)
- [x] R2, forward-only, previous image works — evidence: one new SQL file and no applied file changed; the 13 old seed rows are identical to `20261222100000`; `schema:check` 46 previous-image insert. The missing picture on an image without GAME-055 is accepted in DM-5.

### Earlier tests
Not weakened. In 46 to 46e the six new keys are only excluded from the snapshot comparisons, counts went from 13 to 19, and no check was removed. The GAME-053 cases run their own file through `run053`; their assertions are the same, and the tail check skips exactly the six newer pets.

### Scope
All changed files are in the plan. The only High path is `db/migrations/**`, named in the plan. The SQL statements are the plan's.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None. `security-review.md`: PASS, 0 blockers, one wording nit (fixed).

### Nits (do not block)
- `scripts/schema-check.mjs:7271`, `:7277`, `:7287`, `:7306`: the labels still say "13 pets"; the checks compare with `wantPets` (19). The plan asked for 19 in the labels.
- `src/server/wardrobe/pets.db.test.ts:531` (GAME-053 unmarked org): `run053` also runs the newest file, whose own union would seed the org if the GAME-053 union were broken, so this case no longer isolates it. Low value to fix: that file is applied and must not change, and the GAME-056 case covers the current union.

### Ming verification after merge
- M-G56R in `work/ming-todo.md`: backup before the release; afterwards the six pets show after Suit boy at 500 with pictures; buy, equip and see one on the map.

### Follow-ups (out of scope)
- SIM-255 and SIM-260 also add migrations: whichever merges later re-checks its timestamp and schema-check stage.
