# Security review — GAME-037

## Attempt 1

**Verdict: no 🔴 blockers and no 🟡 should-fix findings.** Every point in the focus list checks out.

Limitation: the auditor had no shell, so it could not run `git diff` or any checks. It reviewed the working-tree files against the plan and the earlier migrations (`20261204180000`, `20261204200000`, `20261211100000`). R5 (green checks) is confirmed by the reviewer's check run.

### Findings

**🟢 1. Org scoping (R6) of the seed and backfill is correct.** `db/migrations/20261216120000_wardrobe_pets.sql:20-34,58-68`
- `wardrobe_pets_seed` writes only to `p_org`: the marker update is `where org_id = p_org` and all 4 inserted rows carry `p_org`.
- The backfill uses the same org union as GAME-017 and calls the function once per org, so no row crosses orgs.
- The server callers pass the org from the verified token scope as `$1` through `orgQuery`: `src/server/character-options/character-options.ts:72-82` (`seedIfMissing`, with the new `pets_seeded_at` condition) and `src/server/character-options/edit.ts:58-63` (`lockOptionCatalog`).
- The trigger path uses `new.org_id` (`members_seed_wardrobe_items`, unchanged).

**🟢 2. Pet rows in edit, reorder, unlock and sheet are org-scoped.**
- Edit (`src/server/wardrobe/edit.ts:27,41`): select and update use `where org_id = $1 and id = $2`. Another org's pet id gives 404.
- Reorder (`edit.ts:70-91`): the id set is read with `org_id = $1 and slot = $2`, and `sameSet` refuses foreign ids with 422 `invalid_order` before any write. The update also re-checks `w.org_id = $1`.
- Unlock (`src/server/points/unlock.ts:99`): `org_id = $1 and id = $2`.
- Sheet (`src/server/wardrobe/sheet.ts:216,264`): scoped the same way.
- R6 DB test at `src/server/wardrobe/pets.db.test.ts:204`.
- A pet cannot enter a worn look by accident: `rowOf` matches only explicit slots (`src/lib/character-look/refs.ts:70-74`), so a pet id sent as `top`, `headwear` or `face` is refused.

**🟢 3. No SECURITY DEFINER or search_path risk.** `wardrobe_pets_seed` and the replaced `wardrobe_items_seed` are plain SECURITY INVOKER plpgsql. They run with the `simap` role's own rights, so the missing `set search_path` opens no privilege path. Matches `character_options_seed` and the GAME-017 functions. They keep PostgreSQL's default PUBLIC EXECUTE grant, which only matters if other roles connect to the `simap` database.

**🟢 4. The trigger path cannot raise on a member insert.**
- The pet rows meet every check on `wardrobe_items`: `slot_check` (`pet` in the widened list); key regex (all 4 keys pass); `name_check` (1-40 chars); `source_check` (`builtin_key` only); `slot_hair_mode_check` (not headwear, `hair_mode` null); `recolour_check` (false); `price_check` (500 within 1..10000, `20261211100000_wardrobe_shop.sql:11-12`).
- `on conflict do nothing` (no target) also covers the partial unique index `wardrobe_items_org_builtin_key`, so a reset marker cannot cause a duplicate-key error.
- Lock order unchanged: catalog row first (`character_options_seed`, then the marker updates), then `wardrobe_items`. The second `character_options_seed` call inside `wardrobe_pets_seed` is a no-op insert on conflict.
- The 7 clothing rows in the replaced `wardrobe_items_seed` (`:43-51`) are identical to `20261204200000_wardrobe_items.sql:51-59`.

**🟢 5. Upload and sheet refusals come before any side effect (R7).**
- POST `src/app/api/wardrobe-items/route.ts:31-32`: `slot=pet` is refused with 422 `invalid_option` at `src/lib/validate/wardrobe-upload.ts:35`, inside `withAuth`, before the licence check, the body read, `getPool` and Drive.
- PUT sheet (`sheet.ts:234-237`): a pet is refused with 422 `not_allowed` right after one org-scoped read (no write) and before the Drive upload. `builtin_key !== null` already catches it; `isUploadSlot` is a second guard.
- No 401/403 is added outside the auth wrapper.

**🟢 6. The widened `builtin_key` regex is safe.** `db/migrations/20261216120000_wardrobe_pets.sql:13-15`
- `^[a-z0-9]+([-_][a-z0-9]+)*$` is fully anchored and lowercase; no `.`, `/` or leading, trailing or doubled separators, so no path or atlas-name injection.
- `builtin_key` is never taken from request input: the upload insert hard-codes `null` (`sheet.ts:141`). Only migrations write it.
- Widening only, so existing rows stay valid.

**💭 7. Note (type only, not a security issue).** `src/server/wardrobe/sheet.ts:205-206`: `ReplaceCur.slot` is typed `UploadSlot`, but the row can hold `pet`. Typing it `WardrobeSlot` would let the compiler see the `isUploadSlot` narrowing at `:237`. Optional.

### Follow-ups (out of scope)
- DM-4 (accepted in the plan): between this release and GAME-039, a member can spend 500 cookies on a pet through a hand-made `POST /api/wardrobe-items/<id>/unlock` and not be able to wear it. A points/UX gap, not an access-control hole; keep the release-notes line.
- If simap ever adds more database roles, revoke PUBLIC EXECUTE on the seed functions (`wardrobe_pets_seed`, `wardrobe_items_seed`, `character_options_seed`) in a later migration. Not needed with the single `simap` role.
