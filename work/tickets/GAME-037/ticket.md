# GAME-037: Pet slot: widen the wardrobe slot check and seed 4 starter pets

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | GAME-036 |
| Needs Ming | M-G7 |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/495 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Add the `pet` wardrobe slot and seed 4 starter pets per org at 500 cookies each, with an expand-only migration.

## Scope reference
Spec VIS-08 *A pet is one item*, *Starter set*; VIS-06; PTS-09; D208; OQ-256 (names and keys).

## Scope
- Migration: drop and re-add `wardrobe_items_slot_check` with `pet` (`not valid`, then validate), `character_option_catalogs.pets_seeded_at`, `wardrobe_pets_seed(org)`, new orgs seeded via the members trigger function, backfill for existing orgs. Pets: `recolourable=false`, `hair_mode` null, price 500, visible.
- `WardrobeSlot` / `WARDROBE_SLOTS` / `BUNDLED_ITEMS` / `src/lib/wardrobe/seed.ts` (parity test), `seedIfMissing` checks `pets_seeded_at`, pg-error constraint names, `scripts/schema-check.mjs`, `db/migrations/README.md`.
- Uploads refuse slot `pet` (422) in phase 1; upload templates exclude pets (`UploadSlot`).
- Characters page Items section: a Pet group (rename, reorder, hide/show, price), no Upload button.

## Out of scope
- Equipping a pet, the look key and the picker (GAME-039); art (GAME-038, placeholder keys only); drawing on maps.

## Acceptance criteria
- [ ] Runs only after Ming confirms the GAME-036 release is live in production (M-G7, date and image tag in Handoff).
- [ ] Every org (existing and new) has exactly the 4 starter pets once, priced 500, non-recolourable (schema:check + db test).
- [ ] Another org's pet rows are never visible or editable (R6 db test).
- [ ] Uploading with slot `pet` is refused with 422; Admin can rename, reorder, hide and price pets on the Characters page.
- [ ] Migration is forward-only and the previous image keeps working (R2).

## Technical notes
- High path (`db/migrations`): plan approval and Ming merges (D19).
- Take the pre-release DB backup first.

## Test plan
- DB: seed idempotence, new-org trigger, R6, constraint; `pnpm schema:check`; `pnpm migrate:smoke`.
- Manual (Ming): Characters page shows the Pet group.

## Notes / answers from Ming
- 2026-12-16 Ming: "duyệt plan GAME-037, chọn cho phép dấu _" — Plan approved (2026-12-16). DM-1 = A (allow `_` in `wardrobe_items_builtin_key_check`); DM-2..DM-6 take the plan's defaults.
- 2026-12-16 Ming: "đã release" (M-G7). Release v0.4.8 (image tag 0.4.8, release workflow green 2026-12-16T15:44Z) contains GAME-036 (#487, 48a1515e).
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
- 2026-12-16 — claude — IMPLEMENT attempt 1 done; M-G7 confirmed (release v0.4.8, image tag 0.4.8, workflow green 2026-12-16T15:44Z); all checks green.

### 2026-12-16 — claude — DONE
- Agent calls: 5, tokens ~557k total (database-optimizer×1 default 44k, software-architect×1 default 100k, planner×1 default 158k, implementer×1 default 123k, reviewer×1 default 68k, security-ai-generated-code-auditor×1 default 64k; in/out split not reported)
- Done: consult (db, architecture), plan READY and approved by Ming (DM-1 allow `_`, DM-2..6 defaults), attempt 1 PASS, security no blockers; rebased on main (SIM-219.2/220.2), typecheck/test/wardrobe test:db green again; PR https://github.com/mmlabs-online/simap/pull/495.
- In progress / next: Ming merges; release per M-222 (backup, migrate before serve, DM-4 release note). Then GAME-039 (needs GAME-037 merged).
- Gotchas: local Postgres 16 in the cloud container was used for test:db/schema:check (DATABASE_URL on the command line only). Next migration ticket rebases on `scripts/schema-check.mjs`.
