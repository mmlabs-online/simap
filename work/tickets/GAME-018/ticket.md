# GAME-018: Member look from org options

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | M |
| Areas | api, ui, ux |
| Gate | none |
| Depends on | GAME-014, GAME-017 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-018` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Members choose their look only from the options and items their Admin set up.

## Scope reference
Spec POR-06 (amended), VIS-06 (D130, D137 OQ-95).

## Scope
- POR-06 picker lists visible options and items; preview in 3 directions × 4 poses.
- Save writes `pixel_look_v2`; accepts visible refs or a hidden ref the member already wears; foreign or unknown refs → 422 `not_allowed`.
- Reads use `pixel_look_v2`, else map `pixel_look` indices.
- Derived look (no stored look) picks from the org's visible options.

## Out of scope
- Admin pages.

## Acceptance criteria
- [ ] A User cannot save an option outside the org's visible set (except one already worn).
- [ ] Maps render `pixel_look_v2` looks; old index looks still render.
- [ ] Derived looks follow the visible options.
- [ ] Preview shows every pose and direction.

## Technical notes
- Files: `src/app/api/me/**` or members route, `src/server/members/`, `src/ui/portal/`.
- Risks / open questions: Old image keeps writing `pixel_look`; new image must read both.

## Test plan
- Unit: ref resolution (v2, v1 mapping, hidden, foreign).
- Manual: change a look as User; view it on the map.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
