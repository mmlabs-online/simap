# SIM-255.1: Tết decor, second set: bánh chưng, lanterns, câu đối and floors (LAY-07 Tết decor)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, ui, security |
| Gate | plan-approval |
| Depends on | SIM-255, SIM-260 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/576 |

## Goal
Admins can also decorate rooms for Tết with bánh chưng, red lanterns, câu đối scrolls and two Tết floors.

## Scope reference
`docs/spec-v1.md` LAY-07 *Tết decor*, SHL-07 *Decor* and *Art*. D229 (OQ-335, OQ-336, OQ-337, OQ-339, OQ-342 defaults), D138.
Split from SIM-255 (approved by Ming, 2026-12-23).

## Scope
- Code-drawn art, in the style of SIM-255: `decor.tet.banhchung` (1 × 1, blocking, resizable like `plant.tall`),
  `decor.tet.lantern` and `decor.tet.caudoi` (wall-mounted like `picture.wall`, 1 × 1, not blocking, n/e/s/w art),
  `floor.tet.red` and `floor.tet.blossom`.
- A forward-only, expand-only migration seeding the five catalog rows for existing and new orgs.

## Out of scope
- The six items of SIM-255; showing or hiding decor with the season switch; readable Hán or Nôm characters.

## Acceptance criteria
- [ ] The atlas holds the new keys with the committed art; existing frames are unchanged.
- [ ] Every org, existing and new, has the five catalog rows; the migration is forward-only and expand-only (R2).
- [ ] An Admin can place, move and save the items and floors; wall items work on all four walls and the map draws them
      with the right anchor.
- [ ] Bánh chưng blocks walking; wall items and floors do not.
- [ ] The AI generator never places any of the five.
- [ ] Ming approves the art review sheet before merge (OQ-339).

## Technical notes
- Copy SIM-260's `map_items_seed` body, or new orgs lose the arena. Do not run in parallel with a ticket that replaces it.
- Model: SIM-255 (script, atlas fixture, dev page, tests). Notes: `work/tickets/SIM-255/consult-*.md`.
- On `main` by about 2027-01-22 (Mùng 1 = 2027-02-06).

## Test plan
- Unit: art, specs and anchors, palette, unchanged atlas, AI brief.
- DB: new-org seed and backfill; `pnpm schema:check`.
- Manual: the SIM-255 dev page with the new items on all four walls.

## Notes / answers from Ming
Ming 2026-12-23: split of SIM-255 approved ("Duyệt hết, cho merge").

Plan approved (2026-12-23, Ming: "Duyệt plan SIM-255.1"), Q1 to Q4 as their defaults.

Art approved (2026-12-23, Ming, on `screenshots/tet-sheet-2.png` and `dev-tet-walled-room.png`): "Duyệt tranh Tết đợt 2".

## Handoff

### 2026-12-23 — claude — BLOCKED (plan approval)
- Agent calls: 1 (planner 316k, as reported); the SIM-255 consults were reused, no new consult
- Done: plan.md READY, no blocking questions; Q1 to Q4 have defaults
- In progress / next: Ming approves the plan, then implement
- Gotchas: copy the 96-row seed body of `20261223120000_pet_battles.sql`; re-check the migration version just before the PR

### 2026-12-23 — claude — DONE
- Agent calls in BUILD: 4 (implementer 230k plus a docs fix, reviewer 116k, security 94k), as reported by the agents
- Done: five items, migration, walled dev room; review PASS on attempt 1, no security blockers; PR opened
- In progress / next: Ming merges (High); art approved
- Gotchas: later seed changes copy this 101-row body; atlas is now 752 frames
