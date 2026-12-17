# GAME-045: Seed the Butterfly, Snake and Snowman pets for every org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-044 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/514 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Every org, existing and new, gets the three new pets (Butterfly, Snake, Snowman) as bundled `pet` items at 500 cookies, so members can buy and equip them like the starter pets.

## Scope reference
Spec VIS-08 *Starter set* and *Buying*; D218 (Ming: built-in for every org, 500 cookies); PTS-09; R2, R6. Follows GAME-037.

## Scope
- A forward-only migration that adds the three pets to the bundled pet seed and backfills every existing org once: names "Butterfly", "Snake", "Snowman", built-in keys `butterfly`, `snake`, `snowman`, visible, price 500, `recolourable = false`, ordered after the 4 starter pets.
- New orgs get all 7 pets through the existing seed path (members trigger / `wardrobe_pets_seed`).
- Idempotent per org: an org that already has one of these keys (for example an Admin-hidden or renamed one) is never given a second copy; an org's Admin renames, hides or prices are never overwritten.
- App-side bundled list and seed parity (`BUNDLED_ITEMS`, `src/lib/wardrobe/seed.ts`, `seedIfMissing`), `scripts/schema-check.mjs`, `db/migrations/README.md`.
- Spec VIS-08 *Starter set* and OQ-256 updated to name the three extra pets (D218).

## Out of scope
- The art (GAME-044); new pet behaviour; any change to the Unlock flow or prices of existing items.

## Acceptance criteria
- [ ] Runs only after GAME-044 is merged (the keys exist in the atlas).
- [ ] Every existing org and every new org has exactly one each of Butterfly, Snake and Snowman, priced 500, visible, non-recolourable (schema:check + db test).
- [ ] Re-running the seed, or an org that already has one of the keys, adds nothing and changes no Admin edits (db test).
- [ ] Another org's pet rows are never visible or editable (R6 db test).
- [ ] The migration is forward-only and the previous image keeps working with the new rows (R2).

## Technical notes
- High path (`db/migrations`): plan approval, and Ming merges (D19).
- Take the pre-release DB backup first.
- Files: `db/migrations/<next>.sql`, `src/lib/wardrobe/seed.ts` (+ parity test), the server seed code, `scripts/schema-check.mjs`, `db/migrations/README.md`, `docs/spec-v1.md`.
- Risk: GAME-037 marks seeded orgs with `character_option_catalogs.pets_seeded_at`; the plan must decide how the new pets reach orgs that already have that mark (a per-key insert that skips existing keys, or a second marker).

## Test plan
- DB: backfill, new-org trigger, idempotence, Admin edits kept, R6; `pnpm schema:check`; `pnpm migrate:smoke`; `pnpm test:db`.
- Manual (Ming): the Characters page and the shop show the three new pets at 500 cookies.

## Notes / answers from Ming
- 2026-12-17 Ming: "Duyệt theo mặc định" — Plan approved (2026-12-17). DM-1..DM-6 take the plan's defaults.
- 2026-12-17 Ming: built-in pets for every org ("Pet có sẵn"), price 500 cookies (D218).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's request (D218).
### 2026-12-17 — claude — BLOCKED
- Agent calls: 2 (database-optimizer×1 38k, planner×1 84k).
- Done: consult saved; plan READY (High path `db/migrations`, migration `20261217140000_wardrobe_pets_more.sql`, DM-1..DM-6 with defaults).
- Next: Ming approves the plan, then implement on `claude/keen-ride-a9979z`.
- Gotchas: rename the migration if another migration lands first; `scripts/schema-check.mjs` is a hotspot.
- 2026-12-17 — claude — plan approved by Ming; IN_PROGRESS, implementing attempt 1.
- 2026-12-17 — claude — REVIEW attempt 1: PASS (all checks green incl. migrate:smoke, schema:check, full test:db 1450). Security review: no 🔴/🟡.
### 2026-12-17 — claude — DONE
- Agent calls: 5 (database-optimizer×1 38k, planner×1 84k, implementer×1 67k, reviewer×1 63k, security-ai-generated-code-auditor×1 56k).
- Done: PR https://github.com/mmlabs-online/simap/pull/514 opened (tier high). Claim cleared.
- Next: Ming merges; before release take the DB backup; after release check Characters page and shop.
- 2026-12-17 — claude — correction: PR #514 was NOT merged. The orchestrator reset `claude/keen-ride-a9979z` to `main` too early, which emptied and auto-closed #514; branch restored from the local reflog, rebased on main, PR reopened. State DONE.
- 2026-12-17 — claude — MERGED: Ming merged PR #514 (verified on GitHub: merged=true, migration on main). CI was still running at merge time.
