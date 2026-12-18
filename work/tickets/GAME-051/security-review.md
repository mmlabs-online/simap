# GAME-051 security review (commit 5893a156)

Reviewer: security-ai-generated-code-auditor (the orchestrator saved this report; the agent had no write tool and ran no checks — check results are from impl-log.md).

**Verdict: PASS.** 0 🔴, 0 🟠, 2 🟡.

## Checks
- **R6: OK.**
  - The seed function filters the marker update by `org_id = p_org` and inserts with `p_org` (`db/migrations/20261218120000_wardrobe_pets_snake_white.sql:12-27`).
  - The backfill takes `org_id` from each org's own `character_option_catalogs` row (`:32-36`).
  - Cross-org test: `src/server/wardrobe/pets.db.test.ts:435`.
- **Admin edits are kept: OK.**
  - Both inserts use `on conflict do nothing` on the unique index `(org_id, builtin_key)` (`20261204200000_wardrobe_items.sql:40-41`). There is no update and no delete.
  - Tests: `pets.db.test.ts:398`, `:407`.
- **Defaults: OK.**
  - `recolourable=false`, price 500 (within the 1–10000 check), visible, `hair_mode=null`.
  - `src/lib/wardrobe/seed.ts:30-41` matches the SQL.
- **R3: OK.** No secrets.
- **Forward-only and expand:** `lock_timeout` is set to 5s, and the migration only adds rows.

## Findings
1. 🟡 An org whose Admin hid every pet still gets the new snake, visible (`:32-36`). This is the same behaviour as GAME-045 and GAME-048 and matches the ticket. It is a product follow-up if wanted.
2. 🟡 The seed function body is rewritten a third time (compare `20261217180000_wardrobe_pets_boys.sql:10-29`). Fix: the per-key backfill helper follow-up (DM-8).
