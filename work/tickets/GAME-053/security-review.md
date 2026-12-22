# Security review — GAME-053

## Attempt 1

Reviewer: security-ai-generated-code-auditor (read-only). I had no shell, so I ran no checks and no `git diff`. I compared the files by reading them; check results are only those claimed in `impl-log.md`.

**Verdict: PASS.** 0 🔴, 0 🟡, 2 💭.

### Checks
- **Org isolation (R6): OK.**
  - The seed function filters the marker update by `org_id = p_org` and inserts only `p_org` (`db/migrations/20261222100000_wardrobe_pets_girls_suit.sql:14-31`).
  - The backfill takes `org_id` from each org's own catalog row (`:36-43`). The cross join is only with three constant rows.
  - The server queries on `wardrobe_items` and `wardrobe_unlocks` that I read (`src/server/wardrobe/edit.ts`, `src/server/points/unlock.ts`) go through `orgQuery` with `org_id = $1`.
  - Cross-org list, PATCH and reorder with the new pets are tested at `src/server/wardrobe/pets.db.test.ts:541-566`. Cross-org unlock is covered for a bundled pet in general at `:568-592`.
- **Function privileges and search_path: unchanged from GAME-051.**
  - The signature, language and body structure match `20261218120000_wardrobe_pets_snake_white.sql:11-31`. The ten old rows have the same values; three rows are added.
  - Both versions are `security invoker` by default, with no `set search_path`. `create or replace` keeps the owner and grants. A search of `db/migrations` finds no `security definer`, no `search_path` setting and no `GRANT` or `REVOKE` statement. No privilege is gained.
  - There is no dynamic SQL and no user input in the migration.
- **Admin edits are kept: OK.**
  - Both inserts use `on conflict do nothing`, backed by the unique index on `(org_id, builtin_key)` (`20261204200000_wardrobe_items.sql:40-41`). No existing `wardrobe_items` row is updated or deleted.
  - Tests: `pets.db.test.ts:467`, `:500`, `:509`; `scripts/schema-check.mjs:7410-7434`.
- **Price and purchase integrity: OK.**
  - The price of 500 is within the 1 to 10000 check (`20261211100000_wardrobe_shop.sql:11-12`) and matches `PET_SEED_PRICE` (`src/lib/wardrobe/seed.ts:47`).
  - The unlock reads the price from the org's own row under `for share`, checks `expectedPrice`, the balance, hidden state and ownership, and writes the debit and the unlock in one transaction (`src/server/points/unlock.ts:96-142`). This ticket does not change that code.
  - Existing prices and unlocks are not touched.
- **Locks: OK.**
  - `lock_timeout` is 5s (`:9`), and there is no table DDL. The backfill only inserts, so it takes no lock on existing item rows and does not block purchases or Admin edits of them. Only the catalog rows of unmarked orgs are updated.
- **Secrets (R3): none found** in the migration, README entry, `seed.ts`, `wardrobe.ts`, or the test and schema-check sections I read. The added fixtures use random UUIDs, `simap.example` addresses and a dummy Drive id.

### Findings
1. 💭 `db/migrations/20261222100000_wardrobe_pets_girls_suit.sql:36-56`: an org created while the migration transaction is open can miss the three pets.
   - **Risk:** its first member insert still runs the old function body and sets the marker. The backfill cannot see that uncommitted or later row, and `seedIfMissing` then skips the marked org. The org lacks the pets until a later backfill. This affects completeness only, with no data leak or wrong charge. The plan accepts it as inherited (*Assumptions*).
   - **Fix:** none needed in this ticket. If it happens, a new forward-only migration can repeat the insert at `:36-43`, which is idempotent.
2. 💭 `db/migrations/20261222100000_wardrobe_pets_girls_suit.sql:5-7` and `db/migrations/README.md:497-499`: an image without the new frames sells these pets with no picture.
   - **Risk:** a member could spend 500 cookies on a pet that is not drawn until an image with the art runs. The purchase itself is kept. The text says tag `v0.6.5` holds all three pets; I could not check that tag.
   - **Fix:** no code change. Before the release, confirm that the running image and the rollback image are `v0.6.5` or later, and that the tag contains the GAME-052 and GAME-054 frames.

### Follow-ups (out of scope)
- An org whose Admin hid every pet still gets the three new pets, visible. This is plan default DM-2 and the same behaviour as GAME-051.
- The seed function body is now rewritten a fourth time. The per-key backfill helper suggested in the GAME-051 security review would reduce the copy risk.
