# Security review — GAME-056

## Attempt 1

**Security review of GAME-056: no 🔴 blockers, no 🟡 should-fix, one 💭 nit.**

Static, read-only review. I ran no commands or tests; the check results in `impl-log.md` were not re-verified.

### Findings
- 💭 `db/migrations/README.md:506`: "Previous image (R2): safe, with no `PET_IDS` filter" reads as unconditional, but the next clause says an image without the GAME-055 frames sells the pets without a picture. A member could pay 500 cookies for a pet they cannot see yet. The purchase is kept, and this is the exposure listed as plan DM-5, so it is not a security defect. Fix: use the GAME-053 wording, "It is safe when the running image has the GAME-055 frames; otherwise the six pets are listed and sold without a picture."

### Checked, no issue
- **Org isolation (R6):** the backfill takes `org_id` from each `character_option_catalogs` row (`20261223100000_wardrobe_pets_six.sql:42-52`), and the function writes only `p_org`. No org data is copied between orgs. List, PATCH, reorder and unlock filter on `org_id = $1` (`src/server/wardrobe/wardrobe.ts:50,62`, `src/server/wardrobe/edit.ts:27,41,73,89`, `src/server/points/unlock.ts:99`). The GAME-056 R6 test covers list, PATCH and reorder (`pets.db.test.ts:649`); the general R6 test covers unlock (`:676`).
- **Function privileges and search_path:** same signature, `returns void`, `language plpgsql` as `20261222100000`. Still security invoker, with no `security definer`, no `set search_path`, no grant or revoke and no dynamic SQL. `create or replace` keeps the owner and existing grants. The 13 earlier rows are identical; only six rows were added.
- **Admin edits:** both insert paths use `on conflict do nothing`, backed by the unique index `(org_id, builtin_key)` (`20261204200000_wardrobe_items.sql:40`). The migration has no `update` or `delete` on `wardrobe_items`. Renames, hides, prices and order stay; the edited `bell_cat` case covers this (`pets.db.test.ts:615`, schema-check 46f).
- **Price and purchase integrity:** the price of 500 is within the 1..10000 check. Unlock reads the price from the database under `for share`, compares it with `expectedPrice`, and serialises the member's purchases with a row lock. The migration does not touch existing unlocks or ledger rows.
- **Locks:** `set local lock_timeout = '5s'` is kept. There is no table DDL, only row inserts and a marker update on unmarked orgs. A lock wait over 5 s aborts the migration transaction.
- **Secrets and input:** no secrets, environment values, personal data or untrusted input in the reviewed files. Test data uses `@simap.example` addresses.

### Follow-ups (out of scope)
- None new. The plan already accepts two inherited cases: an org created while the migration runs can miss the six pets, and the seed ignores the 100-items-per-slot cap.
