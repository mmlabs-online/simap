## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0 (typegen ok, tsc clean). `pnpm check:layers`: exit 0, "1996 files, no violations".
- `pnpm test`: exit 0, 779 files passed (1 skipped), 7972 tests passed (7 skipped). This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db` (local DATABASE_URL, own throwaway DB): exit 0, 64 files and 1010 tests passed. This matches impl-log.
- `pnpm schema:check` (own throwaway DB): exit 0, "schema check ok". It includes "1 later run applies wardrobe_shop" and all 13 section 39 checks passing.
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok".
- `pnpm migrate` on a throwaway database `simap_rv175` (created, then dropped): exit 0, last line "applied 20261211100000_wardrobe_shop". `\d wardrobe_unlocks` shows the expected columns.

### Acceptance criteria
- [x] The migration is expand-only and the previous image keeps working. Evidence: `db/migrations/20261211100000_wardrobe_shop.sql` adds one nullable column with no default, a CHECK, one new table and one index. It has no drop, rename or type change. The schema:check passes "39 old-image insert without price leaves price null" and "39 price is integer, nullable, no default". The old image's inserts and selects name explicit columns (`ITEM_COLS`).
- [x] An Admin sets and clears prices within 1–10,000. A Manager or User is refused with 403 `forbidden` from the auth wrapper (AC as amended per Ming's Q16/Q17 defaults, D178). Each change is audited. Evidence: the route is unchanged at `tier: "admin"` (`src/app/api/wardrobe-items/[id]/route.ts:26`). The route tests "admin PATCH {price: 250} and {price: null}", "PATCH {price} as simap:user and simap:manager -> 403 forbidden from the wrapper; nothing called" and "admin PATCH {price: 0} -> 422, {price: "5"} -> 400" pass. The validator tests cover the bounds 1/10000/null, the 422 cases 0/-1/10001/1.5 and the 400 cases "5"/true/{}/[]. The db tests "set price … meta.price {from: null, to: 250}", "change then clear …" and "same price again: … no new audit row" pass.
- [x] Another org's item answers 404 (R6). Evidence: the db test "price on another org's item -> 404 not_found; row and audit unchanged" passes. The update stays `orgQuery`-scoped (`src/server/wardrobe/edit.ts:23-43`).
- [x] `schema:check` passes. Evidence: my run above.
- [x] (scope) Existing unlocks are unaffected. Evidence: the db test "a price change leaves an existing unlock row untouched" passes.
- [x] (scope) DTOs carry the price. Evidence: `src/server/wardrobe/wardrobe.ts` `ITEM_COLS` and `itemToDto`. The list test `toEqual` includes `price: null`, and the set test reads 250 back from `listWardrobeItems`.
- Ming verification after merge: none (plan).

### Scope
- Every changed file is in the plan's list. `src/lib/character-look/refs.test.ts` falls under "any other DTO literal that typecheck flags".
- The migration timestamp (20261211100000) and the schema-check section number (39) differ from the plan's 20261210160000/38. This is justified: SIM-171 (`20261211090000_kudos.sql`, section 38) lands first, as plan A8 anticipated.
- The section 33 change (`truncate points_ledger, wardrobe_unlocks`) is a declared out-of-plan edit inside a planned file. It is needed because the new FK makes a bare truncate fail with 0A000 before the append-only trigger. The check still asserts 55000 `points_ledger_append_only`.
- The High path `db/migrations/**` is named in the plan, and the plan was approved (batch 2026-12-10-2).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: lib stays pure, and the route is the only server entry (check:layers is green).
- R2: one forward-only, expand-only migration.
- R6: composite FKs keep unlock rows within one org, as the schema-check cross-org 23503 cases show. All queries are scoped.
- R7: refusal comes from the wrapper only, before any side effect.
- PTS-10: the audit meta holds only amounts (`{from, to}`).
- Spec:2120: colours and hair styles reject `price`, per the character-options test.

### Blockers from review agents
None. `security-review.md` attempt 1 reports no blockers.

### Nits (do not block)
- `src/server/wardrobe/edit.ts:15`: the doc comment is now a single long line. Wrapping it like the neighbouring comments would be tidier.

### Follow-ups (out of scope)
- When SIM-171 is merged, check that its kudos schema-check edits do not also touch the section 33 `truncate points_ledger` line. If kudos references `points_ledger`, both tickets edit that statement, and the rebase must keep both table names.
- Any future org purge or tool that truncates or deletes `points_ledger`, `members` or `wardrobe_items` must delete `wardrobe_unlocks` first. The migration header notes this.
- D178 may collide with a decision number from another ticket in the batch. Renumber it on merge if needed.
