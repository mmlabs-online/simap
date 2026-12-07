# SIM-140.3: Map items: expand migration and read/render support for Admin-created rows

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | M |
| Areas | db, architecture |
| Gate | plan-approval |
| Depends on | SIM-140.2 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | claude@2026-12-07T07:44:45Z |
| PR | — |

## Goal
Let a `map_items` row exist that is not a library item (key `custom.<n>`, D151), and make every read path (catalog list, layout read, save, walk, map, art routes) handle it — before any UI can create one, so a rollback or an older editor never meets unknown rows.

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- Expand-only migration (R2): `origin` (`library` | `custom`, default `library`), `kind`, `blocks`, `directional` (null for library rows, required for custom rows), `created_by`, a per-org never-reused counter for `custom.<n>`; checks tie `origin = 'custom'` to the `custom.` key prefix. Library rows unchanged.
- `toDto`, list, layout read and save accept custom rows and build their lookup entry from the columns; art routes gate on "catalog row exists" instead of `libraryItem()`.
- Raise the catalog list limit (`MAP_ITEM_LIMITS.list`, today 200 with 77 library rows) to cover 200 custom items (D151) plus headroom.
- A lib test that no library key starts with `custom.`.

## Out of scope
- Create / duplicate API and UI (SIM-140.4, SIM-140.5).

## Acceptance criteria
- [ ] DB tests: a custom row (inserted by the test) is listed, its fixture saves, reads, walks (blocks honoured) and draws; a custom key of another org is refused (R6).
- [ ] The previous image keeps working with the migrated schema (expand-only; `pnpm schema:check`).
- [ ] Catalog list returns all rows for an org with 77 library + 200 custom rows.
- [ ] All checks pass, including `pnpm test:db` in CI.

## Technical notes
- High tier (migration): plan approval.
- Rollout (architect R-I): this ticket must be **live in production at least one release before SIM-140.4**, because layout save is delete-all + re-insert and an editor without custom support would drop custom fixtures.

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming

## Handoff
