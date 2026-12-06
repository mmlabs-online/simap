# SIM-140.4: Map items: create and duplicate API for new item kinds

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-140.3 |
| Needs Ming | M-146 |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | — |

## Goal
Admins create a new map item kind (name, group, size, kind, blocks, directional, shown in palette, art for every needed direction) or duplicate an existing row, per LAY-07 phase 3 (D151).

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- `POST /api/map-items` (Admin only, auth wrapper): server key `custom.<n>`; name/group rules of LAY-07; size 1–4 × 1–4 (floor 1 × 1); kind / blocks / directional fixed after creation; art required for every needed direction (package sprite that fits, or PNG under the LAY-07 rules) in the same request flow; audit (SYS-03); org-scoped (R6).
- Limit: at most 200 Admin-created items per org, hidden included, checked under the `map_item_catalogs` row lock → 409 `item_limit`.
- Duplicate: create from an existing row's group, size, kind, blocks, directional and art (custom images copied as new files), name "<name> copy".
- Existing edit routes for custom rows: no reset to library defaults; art replaceable, not removable; no delete (hide only).

## Out of scope
- UI (SIM-140.5).
- Desks / chairs (D151: never).

## Acceptance criteria
- [ ] Create with valid fields and art returns the new row with key `custom.<n>`; keys are never reused (DB test).
- [ ] Missing art for a needed direction, bad size, duplicate name → 422/409 domain codes (R7), no partial row or orphan file.
- [ ] 201st custom item → 409 `item_limit` (hidden ones count).
- [ ] Duplicate copies art into new files; editing the copy does not change the source.
- [ ] Non-Admin → 403 from the auth wrapper only; every create is audited.
- [ ] All checks pass.

## Technical notes
- Do not run before SIM-140.3 is live in production (M-146).
- Validators in `src/lib/validate/map-item.ts`; reuse the image pipeline (`src/server/map-items/image.ts`, Drive storage SIM-036.5).

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming

## Handoff
