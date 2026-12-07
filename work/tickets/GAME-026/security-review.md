# Security review — GAME-026

## Attempt 1 (2026-12-07, security-ai-generated-code-auditor)

**Verdict: PASS, no blocking findings.** Read-only review of commit 5b528309; checks taken from impl-log.md l.17-21 (not re-run). Saved by the orchestrator from the auditor's report.

### Migration `db/migrations/20261207120000_map_items_chair_public.sql`
- 💭 **Expand-only (R2) holds.** No table, column, constraint or index change: it replaces the `map_items_seed(p_org uuid)` body (same signature, l.8) and inserts with `on conflict (org_id, builtin_key) do nothing` (l.98-108). No update or delete; group "seating" needs no schema change. Rollback is safe: the old image ignores keys outside its library (existing, unchanged test in `map-items.db.test.ts`).
- 💭 **Org scoping of the backfill (R6) holds.** One row per `map_item_catalogs.org_id` (l.104) with that org's `c.org_id` as target (l.99); the rename-guard subquery is scoped `m.org_id = c.org_id` (l.101). No cross-org write; a rerun adds nothing; a double name clash fails with 23505 by design (l.95-97).
- 💭 **Function safety matches the previous version.** Body = `20261206120000_map_items_more_floors.sql` l.9-93 plus one row at l.35 `(p_org, 'chair.public', 'chair public', 'seating', 1, 1)`. No `security definer` or `search_path` in any version (grep over `db/migrations`); caller's rights as before; `p_org` only a value, no dynamic SQL. Callers unchanged (`20261125200000_map_items.sql:122`, `20261203120000_seat_sets.sql:41`).

### Server code `src/server/map-items/**`
- 💭 Only tests changed (`sql-sync.test.ts:89-106`, `map-items.db.test.ts:178-223`, `map-items-edit.db.test.ts:124-126`).
- 💭 `edit.ts:175-179` builds `lib` from the in-code library and refuses resize with 422 `item_fixed_size` (`library.ts:18,43` sets `fixedSize` for `chair.public`); scoped through `OrgScope` (`lockRow`, edit.ts:185); 422 before any write (R7).

### Can a client make `chair.public` a seat or bypass layout validation? No.
- 💭 Kind comes only from the in-code registry: `item-spec.ts:124-130` maps "seating" (in `FIXTURE_GROUPS`, l.57) to `fixture`; only `desk` → seat, `chair` → chair.
- 💭 Layout save accepts a seat sprite only for kind seat/chair (`src/lib/validate/layout.ts:78`).
- 💭 Seat-set chair choice: `src/lib/validate/seat-sets.ts:68-72` uses `libraryItem(key).group === role`; "seating" ≠ "chair"; `CHAIR_ITEMS` still `["chair.office"]` (library.ts:19).
- 💭 An Admin renaming the catalog row's group to "chair" (edit.ts:189) has no security effect: kind and seat-set eligibility come from the library/registry, never the DB `group_name`.
- 💭 `artOf` / `withArtFallbacks` (`art-fallback.ts`, `registry.ts:14`) are display-only; no server code reads `artOf`.

### Other
- R3: no secrets, env values or logging added. R1: no server import in changed lib/ui files.

### Follow-ups (out of scope)
1. When dedicated `chair.public` art arrives, remove `artOf` and add a check that no `artOf` key remains once its frames exist.
2. Consider a test pinning "catalog `group_name` is never read for kind or seat eligibility".
