Status: READY

# Plan — GAME-051: Seed the White snake pet for every org

## Decisions for Ming
Ming approves this plan (gate: plan-approval, High path `db/migrations`). Ming already said "Run both with defaults"
(2026-12-18), so the plan uses the defaults below. None of them blocks the plan.

| # | Decision | Default used | Why |
|---|---|---|---|
| DM-1 | Name and key | "White snake", key `snake_white` | Ticket scope. The key is the art id GAME-050 adds to the script `PET_IDS` and the atlas (`pet.snake_white.*`). |
| DM-2 | Visible on arrival | Visible (`hidden = false`). An Admin who does not want it hides it. | Ticket scope. Same as D218, D223, D224. |
| DM-3 | Price | 500 cookies, the same as the Snake | Ticket scope. D208 (`PET_SEED_PRICE`). |
| DM-4 | Recolourable | `false` | Ticket scope. All bundled pets are non-recolourable (`wardrobe_items_recolour_check` is not touched). |
| DM-5 | Order | Sort 9, after the Coat boy (sort 8). In an org where the Admin reordered pets, sort 9 may tie with an Admin value. Accept this, because the Admin can reorder. | Ticket scope. `sort` has no unique constraint. GAME-048 DM-2 used the same rule. |
| DM-6 | How the pet reaches orgs that are already marked (`pets_seeded_at` set) | Same as GAME-045 and GAME-048: a per-key `insert … select` over `character_option_catalogs where pets_seeded_at is not null`, with `on conflict do nothing`. No second marker column. | The unique index `wardrobe_items_org_builtin_key` makes it idempotent, and it never updates a row, so Admin edits stay. |
| DM-7 | Decision-log entry | When Ming approves, the orchestrator records the next free D-number (D229 today, after D228 at `work/decisions.md:235`): "White snake (key `snake_white`) joins the VIS-08 bundled pets for every org (existing and new), visible, 500 cookies, never recolourable, after the Coat boy. Same shape as the Snake (D218), white palette. Why: Ming, 2026-12-18 'vẽ thêm con bạch xà …'. Tickets GAME-050 (art) and GAME-051 (seed migration). Amends VIS-08 *Starter set* and OQ-256." The spec, migration and code comments cite that id. | Unlike GAME-048 (D223, D224), no decision records this pet yet (Grep of `work/decisions.md` for `snake_white` / `White snake` finds nothing). The planner writes only plan.md. |
| DM-8 | A generic per-key backfill helper | Not now. This is the third copy of the pattern (GAME-045, GAME-048, GAME-051), and GAME-048's review left it as a follow-up. A shared SQL helper would be a new function and a wider change (R4). It stays a follow-up. | R4. One row, kept identical to the proven pattern. |

## Scope summary
- Ticket goal: "Every org, existing and new, gets the White snake as a bundled `pet` item, so members can buy and equip it like the Snake."
- Ticket scope: "One forward-only migration that adds the pet to the bundled pet seed and backfills every existing org once … name "White snake", key `snake_white`; visible; price 500, the same as the Snake; `recolourable = false`; ordered after the Coat boy." "Lib `PET_IDS` and `PET_NAMES` (`src/lib/sprites/wardrobe.ts`) gain `snake_white`, and the script-vs-lib equality test is restored." "App-side bundled list and seed parity (`src/lib/wardrobe/seed.ts`, `seedIfMissing`), `scripts/schema-check.mjs`, `db/migrations/README.md`, spec VIS-08 *Starter set*." "Idempotent per org: never a second copy, and Admin renames, hides or prices are never overwritten."
- Spec VIS-08 *Starter set* (`docs/spec-v1.md:2749-2752`): "seeds, per org, 9 bundled pets (names: OQ-256; … Chibi boy and Coat boy added by D223, D224), visible, each priced 500 cookies (D208). Existing orgs and new orgs get the same set (as the VIS-06 seed). The Admin renames, reorders, hides, shows, reprices or clears the price …"
- OQ-256 (`docs/spec-v1.md:4910-4911`): the names and keys "in that order, visible, 500 cookies each (D208)".
- Ming, 2026-12-18: "vẽ thêm con bạch xà, y như con rắn hiện tại đang có nhưng màu trắng"; and "Run both with defaults".
- Precedent: GAME-048 (`work/tickets/GAME-048/plan.md`, review PASS on attempt 1), migration `db/migrations/20261217180000_wardrobe_pets_boys.sql`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after GAME-050 is merged. | `work/backlog.md` shows GAME-050 MERGED before this branch is cut. `scripts/sprites/pets.test.ts` checks that the lib `PET_IDS` **equals** the script `PET_IDS` (equality restored after GAME-050's temporary prefix test), and the `PET_KEYS` length test covers 10 pets × 16 + shadow = 161 keys (GAME-050 sets this number; this ticket only checks it still passes). |
| 2 | Every existing and every new org has exactly one White snake, visible, non-recolourable, at 500. | `pnpm schema:check`: section 46 checks 10 pets for every union org and the previous-image member insert. New section 46d checks the stage 15 backfill. `pnpm test:db src/server/wardrobe/pets.db.test.ts`: the new-org and previous-image member insert tests run against `SEED_PET_ITEMS` (10 rows), plus `› GAME-051 backfill …` and `› GAME-051 an unmarked org …`. |
| 3 | Re-running the seed, or an org that already has the key, adds nothing and changes no Admin edits. | `pets.db.test.ts › GAME-051 re-running …` and `› GAME-051 an org with an Admin-edited snake_white …`, and the existing idempotence test at 10 rows. Schema-check 46d: `whiteEditOrg` keeps its edited `snake_white` (one row). The global "no duplicate `(org_id, builtin_key)`" check still passes. |
| 4 | R6: no other org's rows are visible or editable. | `pets.db.test.ts › GAME-051 R6 backfill …`: after the backfill, B gets only its own row, A's edited `snake_white` survives, B's list has none of A's ids, B's PATCH of A's `snake_white` gives 404 `not_found`, and B's reorder with A's ids gives 422 `invalid_order`. |
| 5 | The migration is forward-only, and the previous image keeps working with the new row (R2). | Migration header and README entry. `pnpm migrate:smoke`. Schema-check: the previous-image member insert after the migration gives 7 clothing items and 10 pets, and the stage 15 rows survive. The only function change is a body swap of `wardrobe_pets_seed` with the same name and signature. A `diff` against `20261217180000_wardrobe_pets_boys.sql` shows the 9 old `values` rows byte-identical. See *Previous image*. |

## Ming verification after merge
- Before the release: take the pre-release DB backup (ticket *Technical notes*). The orchestrator adds this item to `work/ming-todo.md`, in the same style as M-G45R (`work/ming-todo.md:15`):
  `- [ ] M-G51 (2026-12-18, GAME-050/GAME-051 White snake) Before the next release: take the pre-release DB backup (migration <new file> seeds the White snake). After release: Characters → Items → Pets shows 10 pets with White snake after Coat boy at 500 cookies; the shop shows it; buy, equip, see it on the map.`
- After the release, in a real org: Configurations → Characters → Items → Pets shows White snake after Coat boy, at 500 cookies. The shop shows the same. Buy it, equip it, and see the white snake on the map on both the light and the dark floor. Rename or hide it, then reload.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261218120000_wardrobe_pets_snake_white.sql` | **New.** See *Data model*. The newest file in this checkout is `20261218090000_lottery_ticket_entered_order.sql` (Glob of `db/migrations/20261218*.sql`), so `20261218120000` sorts last. Re-check `main` right before committing, and rename if a later file has landed. | Scope, AC 2, 3, 5 | **High** |
| `db/migrations/README.md` | New entry directly after the GAME-048 entry (:469-478): "White snake pet (GAME-051, VIS-08, D229, OQ-256, `<file>`)". It covers the replaced function (10 rows), the per-key backfill, no marker (DM-6), sort 9, the previous image and a rollback note. Copy the GAME-048 wording. | Ticket scope, R2 | **High** |
| `src/lib/sprites/wardrobe.ts` | :59-70: append `"snake_white"` to `PET_IDS`. In the :59 doc comment, add "GAME-050/051 the White snake (D229)". | Seed parity, ticket scope | no |
| `src/lib/sprites/wardrobe.test.ts` | :73-83: the expected `PET_IDS` gains `"snake_white"`. | Existing test | no |
| `src/lib/wardrobe/seed.ts` | :30-40: `PET_NAMES` gains `snake_white: "White snake"` (required by the `Record<PET_IDS[number]>` type). Update the :29 comment (add D229) and the :45 comment (add the new migration file). | Seed parity | no |
| `src/lib/wardrobe/seed.test.ts` | :40-52: title "… OQ-256/D218/D223/D224/D229 names, sort 0..9 …"; the names list gains "White snake". | R5 | no |
| `scripts/sprites/pets.test.ts` | Restore the equality that GAME-050 turns into a prefix test. The test title becomes "… lib PET_IDS equals script PET_IDS", with `expect(PET_IDS).toEqual([...LIB_PET_IDS])`, and the temporary GAME-051 comment and prefix/`slice` assertions are dropped. Line numbers come from GAME-050's merged version (today :80-81). | Ticket scope ("the script-vs-lib equality test is restored") | no |
| `scripts/sprites/pets.mjs` | Comment only, near the `PET_IDS` declaration (today :11): put back "The lib PET_IDS in src/lib/sprites/wardrobe.ts equals this list (a test keeps them equal)." if GAME-050 changed it. | Stale comment | no |
| `scripts/schema-check.mjs` | New stage 15 after stage 14 (:617-633), plus `stage15Lines` in `laterOnly` (:635-648), plus a "1 later run applies wardrobe_pets_snake_white" check near :691-694. Section 46 (:7038-7174) goes to 10 pets. 46b (:7184-7209) and 46c (:7219-7246) filters also exclude `snake_white`. New 46d. See *Tests*. | AC 2, 3, 5 | no |
| `src/server/wardrobe/pets.db.test.ts` | Add the new file to `PET_MIGRATIONS` (:49-52), add `WHITE = ["snake_white"]`, update the hard-coded pre-state lengths in the GAME-045 and GAME-048 tests, change "9" in titles to "10", and add the GAME-051 cases. See *Tests*. | AC 2, 3, 4 | no |
| `src/server/character-options/character-options-edit.db.test.ts` | :301, :312: "9 pets" → "10 pets", `pets: 9` → `pets: 10`. | Hard-coded count (GAME-048 had to change this file as an out-of-plan fix; listed here up front) | no |
| `src/server/wardrobe/wardrobe.db.test.ts` | :145, :157 titles "9 pets" → "10 pets". :151, :152, :166 `toHaveLength(16)` → `17`. | Same reason | no |
| `docs/spec-v1.md` | VIS-08 *Starter set* :2749-2750: "10 bundled pets (… Chibi boy and Coat boy added by D223, D224; White snake added by D229)". OQ-256 :4911: after Coat boy, add `"White snake" (\`pet.snake_white\`) (D229)`. | Ticket scope | no |

**Not changed, on purpose:**
- `wardrobe_items_seed`, the members trigger and the constraints. `snake_white` passes `wardrobe_items_builtin_key_check` (lowercase segments joined by single `_`, the same shape as `cat_orange`, `chibi_boy`). Schema-check 46 already shows `cat_orange` accepted and `a__b` / `a_` refused.
- `seedIfMissing` (`src/server/character-options/character-options.ts`). The ticket names it for the parity check. It calls the same DB functions and is a no-op once both markers are set. The DB does the seeding, as in GAME-045 and GAME-048.
- `BUNDLED_ITEMS` (clothing, not pets), the routes, `unlock.ts` and the UI. Pet rows flow through by slot.
- `BusyRoomDemo` and `busy-fixture` (`src/app/dev/roommap-busy/*`). They cycle `PET_IDS`, so they pick up the white snake, and no test pins their pet keys.
- `work/decisions.md` and `work/ming-todo.md`: the orchestrator writes these (DM-7 and *Ming verification*). The planner and implementer do not.
- The art, the atlas and the script `PET_IDS` (GAME-050).

## Previous image
The previous image is `main` with GAME-050 merged. Its lib `PET_IDS` has 9 ids, and its atlas already holds `pet.snake_white.*`. GAME-048's plan checked that **no runtime path filters pets by `PET_IDS`**, and nothing since then has changed that (Grep: `PET_IDS` is imported only by `src/lib/wardrobe/seed.ts`, `src/app/dev/roommap-busy/*` and tests, and not under `src/server/**` or `src/ui/**`):
- `listWardrobeItems` (`src/server/wardrobe/wardrobe.ts`) filters only unknown slots and passes `builtin_key` through.
- Look refs (`src/lib/character-look/refs.ts`) check only "an org row of slot `pet`". `isPetDrawKey` and `petOfStored` (`src/lib/character-look/resolve.ts`) accept any `pet.<key>`.
- Drawing (`src/lib/sprites/pet.ts`) looks the frame up in the manifest. A missing frame draws nothing.

So the previous image lists, sells, equips and draws the new row with no error. Even if the migration ran before the GAME-050 art were live, the pet would only draw nothing. Deploy order does not matter.

## Data model / migration
No new table, column, index or constraint. File `db/migrations/20261218120000_wardrobe_pets_snake_white.sql`, run by the migrator as one transaction:

```sql
-- GAME-051 (VIS-08, D229, OQ-256): White snake joins the bundled pets, sort 9, visible, 500, not recolourable.
-- `create or replace` of wardrobe_pets_seed (the GAME-048 body, 9 rows byte for byte + 1), then a per-key backfill of
-- marked orgs (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates a row, so Admin renames,
-- hides, prices and orders stay), then the GAME-037 union for unmarked orgs. No second marker. Re-runnable.
-- Previous image: calls the same function, lists pet rows by slot and builtin key without a PET_IDS filter, and its
-- atlas already holds these frames (GAME-050); a missing frame draws nothing.
-- Rollback: forward-only; a later migration may hide the pet or restore the GAME-048 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
  … GAME-048 body (20261217180000_wardrobe_pets_boys.sql:10-29) unchanged; the `values` list gains, after coat_boy:
      (p_org, 'pet', 'snake_white', 'White snake', null, false, 500, 9)
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', 'snake_white', 'White snake', null, false, 500, 9
  from character_option_catalogs k
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261217180000:39-49.
select wardrobe_items_seed(o.org_id) from ( …same 8-table union… ) o;
```

- Keep the GAME-048 column alignment for the existing 9 rows so the diff shows only the added row. Aligning the new row is optional.
- The defaults give `hidden` false, `image_version` 0 and `image_drive_file_id` null.
- Locks: the function replace locks one catalog row. The backfill is about one insert per org through the existing unique index, with no DDL. `lock_timeout` aborts the file cleanly, and the migrator retries.
- Downgrade: none (R2, forward-only).

## API contract
None. `GET /api/wardrobe-items` returns one more item under `items.pet`, with the same shape.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/wardrobe/seed.test.ts › SEED_PET_ITEMS equals PET_IDS in order with OQ-256/D218/D223/D224/D229 names, sort 0..9, price 500, hairMode null, not recolourable` | parity |
| `src/lib/sprites/wardrobe.test.ts` (:73): `PET_IDS` has the 10 ids, `snake_white` last | parity |
| `scripts/sprites/pets.test.ts › PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS equals script PET_IDS` | AC 1 |
| `pets.db.test.ts` **harness**: `PET_MIGRATIONS` (:49-52) gains `"20261218120000_wardrobe_pets_snake_white.sql"` as the last entry, so every replay ends with the newest function body. Add `const WHITE = ["snake_white"];`. Add a tie-breaker to the `rows` helper's order (:28: `order by slot, sort, builtin_key`). The Admin-edit fixtures insert pets at sort 9, which now ties with `snake_white`, and the before/after deep-equal tests need a stable order. | harness |
| `pets.db.test.ts` existing titles "9" → "10" (:87, 98, 108, 125, 147, 158, 169, 338). Counts already use `N = SEED_PET_ITEMS.length`. | AC 2 |
| `pets.db.test.ts` GAME-045 backfill (:228): `expect(starters).toHaveLength(6)` → `toHaveLength(N - KEYS_045.length)` (7). The title "(6 pets …)" → "(7 pets …)". The other GAME-045 tests count by `N` and stay as they are. | regression |
| `pets.db.test.ts` GAME-048 backfill (:300): `expect(before).toHaveLength(7)` → `toHaveLength(N - BOYS.length)` (8). The title "(7 pets …)" → "(8 pets …)". `the other 7 pets` → `the other 8 pets`. | regression |
| `pets.db.test.ts › GAME-051 backfill: an org in the pre-GAME-051 state (9 pets, marker set, a renamed and hidden shiba) gets exactly snake_white at sort 9, price 500, visible, not recolourable; the other 9 pets and clothing unchanged`. Setup: `dropKeys(WHITE)`, snapshot pets and clothing, `expect(before).toHaveLength(N - 1)`, then `runMigrations()`. Assert that the non-`WHITE` rows equal the snapshot, and that the `WHITE` rows' `shape` equals `SEED_PET_ITEMS.filter(WHITE)`. | AC 2, 3 |
| `pets.db.test.ts › GAME-051 re-running the migrations adds nothing: pet rows deep-equal before and after` | AC 3 |
| `pets.db.test.ts › GAME-051 an org with an Admin-edited snake_white (renamed 'Pearl', hidden, price 50, sort 10): the migration keeps every edit; one snake_white row; 10 pets`. Setup: `dropKeys(WHITE)`, then insert the edited row. | AC 3 |
| `pets.db.test.ts › GAME-051 an unmarked org (pets deleted, marker null) gets all 10 from the migration's union and its marker set` | AC 2 |
| `pets.db.test.ts › GAME-051 R6 backfill: A's edited snake_white survives, B gets its own row, B cannot see or PATCH A's snake_white or reorder with A's ids` (same shape as :350-373). Both orgs `dropKeys(WHITE)`. A inserts the edited row. After `runMigrations()`: B has `N` pets and exactly one `snake_white` that is not A's id; A's row keeps 'Pearl'; B's PATCH of A's `snake_white` id gives 404 `not_found`; B's reorder with A's ids gives 422 `invalid_order`. | AC 4 |
| `character-options-edit.db.test.ts` :301/:312 and `wardrobe.db.test.ts` :145-166: 10 pets / 17 items | AC 2 |
| `schema-check.mjs` **stage 15** (GAME-051, files `< 20261218120000`), inserted after stage 14 (:633), with the same pattern as stage 13 (:583-615). Create `whiteOrg` via a member insert (9 pets) and rename/hide its shiba ('Rex'). Create `whiteEditOrg` via a member insert, plus a hand-inserted `snake_white` row ('Pearl', hidden, price 50, sort 10). Create `unmarkedOrg3`: pets deleted, marker null. Snapshot `whiteOrg` pets, `whiteEditOrg`'s `snake_white` and `whiteEditOrg`'s other pets (`petRows`, :475). Add `...stage15Lines` to `laterOnly` after `stage14Lines`, and add the check "1 later run applies wardrobe_pets_snake_white". | AC 3, 5 |
| `schema-check.mjs` **46** updated: `wantPets` gains `["snake_white", "White snake", 9]`, `p.length === 10`, and the labels say 10 pets (:7090, 7110, 7116, 7126, 7145). The union-loop exclude list (:7088) gains `whiteOrg` and `whiteEditOrg`. The counts at :7132 and :7151 change from 9 to 10. | AC 2, 5 |
| `schema-check.mjs` **46b / 46c** updated: `pmRows.length === 10` (:7187), `snakeOrg` length 10 (:7200). The "other rows" filters at :7191, :7204 and the `!isBoy` / coatOrg filters at :7224 and :7241 also exclude `snake_white`, because these older-stage orgs now also receive it. Label :7209 and :7246 "10 pets". | AC 2 |
| `schema-check.mjs` **46d** (new, GAME-051), after 46c: `wardrobe_pets_seed`'s body contains `snake_white`. `whiteOrg`'s non-`snake_white` rows equal the snapshot, and it has exactly one `snake_white` at sort 9, price 500, visible and not recolourable. `whiteEditOrg`'s `snake_white` equals its snapshot (one row), and its other rows equal their snapshot. `petsOk(unmarkedOrg3)` holds. Also: every org in `boyOrg`, `coatOrg`, `petMoreOrg` and `snakeOrg` has exactly one `snake_white`. The existing global no-duplicate check (:7247-7254) still covers every org. | AC 2, 3, 5 |

Commands: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm migrate:smoke`, `pnpm schema:check`, and `pnpm test:db` (local throwaway Postgres; no shared DB).

## Approach
1. Confirm that GAME-050 is MERGED on `main` and the script `PET_IDS` ends with `snake_white`. Branch `ticket/GAME-051` from `main` (D144).
2. Migration: copy the GAME-048 function body (`20261217180000:10-29`) and the union (`:38-49`) exactly. Add the one row and the single-key backfill. Pick the timestamp after re-checking `main`.
3. Lib: extend `PET_IDS` and `PET_NAMES` and update the comments. Then update `wardrobe.test.ts` and `seed.test.ts`, restore the equality in `pets.test.ts`, and fix the `pets.mjs` comment.
4. DB tests: the harness entry, the order tie-breaker, the pre-state length fixes, the title updates, the new GAME-051 cases, and the two other db test files with hard-coded counts.
5. Schema-check: stage 15, section 46 to 10, the 46b/46c filters, and the new 46d.
6. Docs: the README entry, then spec VIS-08 *Starter set* and OQ-256 (cite the D-number the orchestrator records, DM-7).
7. Run every check in *Tests*. Record the actual output in `impl-log.md`.

Rules:
- R2: forward-only. The applied GAME-048 file is untouched, and the previous image is safe (see *Previous image*).
- R6: the inserted row takes `org_id` from its own catalog row, and nothing reads across orgs at runtime. The backfill runs as the migrator over all orgs, as GAME-037, GAME-045 and GAME-048 did. The R6 db test covers it.
- R1: lib stays pure. Only the `*.db.test.ts` reads migration files with `node:fs`.
- R5: the tests above. R3, R7: not touched.

## Specialist input used
None. No `consult-*.md` exists for GAME-051. The GAME-048 consult (database-optimizer) and review apply one for one: per-key backfill, `lock_timeout`, chain replay in the db test, old-state schema-check stage, an edited-row fixture, and README/spec edits. Its review nit is applied here: the new stage goes after the last existing stage, and `laterOnly` includes it.

## Assumptions
- GAME-050 merges first and adds `snake_white` as the **last** script `PET_IDS` entry, so the lib order (and seed sort 9) matches it. If GAME-050 puts it elsewhere (for example after `snake`), the equality test forces the lib to the same order. The seed sort must still be 9 (DM-5). In that case `SEED_PET_ITEMS` (sort = index) would no longer match the DB, and the implementer stops and asks.
- The release applies migrations before or alongside the new image, as before. Either order is safe (see *Previous image*).
- `pnpm test:db` runs files serially (`fileParallelism: false`), so replaying the three pet migrations in the throwaway DB is safe and leaves the newest function body in place.
- Hotspots: GAME-050 (PLANNING) edits `scripts/sprites/pets.test.ts` and `scripts/sprites/pets.mjs`. This ticket branches after GAME-050 merges, so there is no rebase. SIM-253 (DONE) added `20261218090000`. If any other migration lands after it first, rename this file to sort last. If a newer schema-check stage lands, put stage 15 after it.
- Size: about 45 lines of SQL and README, about 5 lines of lib, and about 150 lines of tests and schema-check. No split.

## Blocking questions
None. The defaults were confirmed by Ming ("Run both with defaults", 2026-12-18) and are listed as DM-1 to DM-8 for the plan approval.

## Split proposal
None.
