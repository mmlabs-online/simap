# GAME-021: Wardrobe slot templates and sheet validator

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | architecture, ui |
| Gate | none |
| Depends on | GAME-003, GAME-017 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/291 |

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

### 2026-12-05 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 52k; implementer×2 35k+24k; reviewer×2 46k+28k). Fast lane, no consult.
- Done: attempt 1 REWORK (index-colour check scanned the gutter); attempt 2 PASS. PR https://github.com/mmlabs-online/simap/pull/291 into `main` (D144).
- In progress / next: Ming merges; manual download check of the templates. Next: GAME-022 (Wardrobe upload API; plan-approval).
- Gotchas: run `pnpm format` after `pnpm sprites:template:wardrobe` (generator JSON is unformatted).
