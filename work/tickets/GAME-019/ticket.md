# GAME-019: Characters page: Items section

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | GAME-015, GAME-017 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/288 |

Track: GAME (D136). Branch `ticket/GAME-019` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Admins manage wardrobe items on the Characters page.

## Scope reference
Spec VIS-06 items.

## Scope
- Items section: list by slot, rename, reorder, hide/show, preview.

## Out of scope
- Upload (GAME-023).

## Acceptance criteria
- [ ] Only Admins see the section.
- [ ] Changes persist and preview correctly.
- [ ] Plain UI kit.

## Technical notes
- Files: `src/ui/characters/`, `src/ui/copy/characters.ts`.
- Risks / open questions: —

## Test plan
- Unit: view tests.
- Manual: manage items as Admin.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-04 — claude — DONE
- Agent calls: 5 (planner×1 sonnet ~90k, implementer×2 ~78k/~24k, reviewer×2 ~68k/~28k; fast lane, no consult)
- Done: PR https://github.com/mmlabs-online/simap/pull/288 into `feature/change-game-ui`. Attempt 1 REWORK (focus restore waited on item data); attempt 2 PASS.
- In progress / next: Ming reviews and merges; GAME-020 (contract migration, plan-approval) is next on the track.
- Gotchas: contact-sheet CLI test times out at 5 s on this container (pre-existing).
