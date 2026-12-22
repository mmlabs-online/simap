## Attempt 1 — 2026-12-22

Branch `claude/epic-newton-sebipk`. Not committed, not pushed (caller's instruction).

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261222100000_wardrobe_pets_girls_suit.sql` (new) | Seeds and backfills the three pets (AC 2, 3, 5). |
| `db/migrations/README.md` | Migration entry, previous-image condition (R2). |
| `src/lib/sprites/wardrobe.ts` | `PET_IDS` gains the three keys. |
| `src/lib/sprites/wardrobe.test.ts` | Expected id list. |
| `src/lib/wardrobe/seed.ts` | `PET_NAMES` and comments (seed parity). |
| `src/lib/wardrobe/seed.test.ts` | 13 names, sort 0..12. |
| `scripts/sprites/pets.test.ts` | Lib and script `PET_IDS` equality restored. |
| `scripts/schema-check.mjs` | Stage 16, 13 pets in 46 to 46d, new 46e. |
| `src/server/wardrobe/pets.db.test.ts` | Harness, titles, five GAME-053 cases. |
| `src/server/wardrobe/wardrobe.db.test.ts` | Counts 13 pets, 20 items. |
| `src/server/character-options/character-options-edit.db.test.ts` | Count 13 pets. |
| `docs/spec-v1.md` | VIS-08 *Starter set* and OQ-256. |
| `work/ming-todo.md` | M-G53R added; one conditional sentence on M-G51 (13 pets if both ship in one release). |

### Tests added / changed
- `pets.db.test.ts › GAME-053 backfill …`, `› GAME-053 re-running …`, `› GAME-053 an org with an Admin-edited dress_girl …`, `› GAME-053 an unmarked org …`, `› GAME-053 R6 backfill …`
- `scripts/schema-check.mjs`: "1 later run applies wardrobe_pets_girls_suit" and the 46e checks.
- Count and name updates in `wardrobe.test.ts`, `seed.test.ts`, `pets.test.ts`, `pets.db.test.ts`, `wardrobe.db.test.ts`, `character-options-edit.db.test.ts`.

### Checks (actual output summary)
`DATABASE_URL=postgres://simap@127.0.0.1:5432/simap` (local throwaway Postgres 16).
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2742 files)
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "2604 files, no violations"
- `pnpm test`: exit 0, 1028 files passed, 1 skipped; 11077 tests passed, 7 skipped
- `pnpm build`: exit 0
- `pnpm migrate`: exit 0, "applied 20261222100000_wardrobe_pets_girls_suit"
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok"
- `pnpm schema:check`: exit 0, 738 pass lines, no fail, "schema check ok"
- `pnpm test:db` (whole suite, once): exit 0, 96 files, 1653 tests passed

### Out-of-plan files
None. (`work/ming-todo.md` is the plan's *Ming verification after merge*, done here on the caller's instruction.)

### Deviations from the plan
- M-G53 is already the ticked plan approval, so the release item is M-G53R.
- The "previous image" wording in the SQL header and README says: safe when the running image has the GAME-052 and GAME-054 frames (tag `v0.6.5` holds all three), otherwise listed and sold without a picture.
- The GAME-053 backfill db test uses `runLatest()` (newest file only), and checks the sort 10 tie with an uploaded pet by name.

### Follow-ups (noticed, not done)
- `work/backlog.md` rows for GAME-052, GAME-053 and GAME-054 are still to be added on `main` (from the ticket handoff).

### Scope self-check
- Could the diff be smaller? No. It is the plan's file list plus `work/ming-todo.md`.
- Diff size: +287 / -52 lines in 12 tracked files, plus the new 56-line migration.
