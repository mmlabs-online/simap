# GAME-021: Wardrobe slot templates and sheet validator

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | architecture, ui |
| Gate | none |
| Depends on | GAME-003, GAME-017 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-05T08:00:00Z |
| PR | — |

Track: GAME (D142; since D144 runs on `main`). Branch `ticket/GAME-021` from `origin/main`; PR into `main`.

## Goal
Admins download a template per slot, and one pure validator checks sheets in the browser and on the server.

## Scope reference
Spec VIS-07 template and checks (D137).

## Scope
- Template per slot (required cells marked) from the GAME-003 generator, served for download.
- Pure validator on decoded RGBA: size, transparent background, required cells non-empty, index colours for recolourable items.

## Out of scope
- Upload endpoint (GAME-022).

## Acceptance criteria
- [ ] Templates match the frame set per slot.
- [ ] The validator names missing required cells.
- [ ] The same validator runs in browser and server.

## Technical notes
- Files: `src/lib/validate/wardrobe-sheet.ts`, `public/` or a route for templates.
- Risks / open questions: —

## Test plan
- Unit: validator cases (missing cell, wrong size, no index colours).
- Manual: download each template.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).
