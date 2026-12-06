# SIM-140.5: Map items page: New item and Duplicate

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-140.4 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | — |

## Goal
On the Admin Map items page, a "New item" button and a "Duplicate" action open a form to create a new item kind with art per direction and a 1×/2× preview (LAY-07 phase 3, D151).

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- New item form: name, group (existing or new), size, kind, blocks, directional, shown in palette; art per needed direction with the existing package sprite browser and PNG uploader; preview 1× / 2× from the local file before save.
- Duplicate on every row opens the form pre-filled ("<name> copy").
- Custom rows: badge, key `custom.<n>` read only, no "Reset to library defaults", no art removal; kind/blocks/directional shown read only.
- Copy in `src/ui/copy/mapItems.ts` (D36); error messages for `item_limit` and the new refusals.

## Out of scope
- Editor palette behaviour (covered by SIM-140.2/140.3).

## Acceptance criteria
- [ ] An Admin creates an item and sees it in the list and, when shown in palette, in the editor's Add items palette.
- [ ] Save is disabled until every needed direction has art; refusals show the API message.
- [ ] Duplicate pre-fills every field and art.
- [ ] Custom rows hide reset and art removal; non-Admins see no New item / Duplicate.
- [ ] All checks pass.

## Technical notes
- Reuse `MapItemEditorAppearance`, `SpriteBrowser`, `map-item-image.ts`.

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming

## Handoff
