# GAME-038: Draw the 4 starter pets

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T14:31:16Z |
| PR | — |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Claude draws Orange cat, Black cat, Shiba and Corgi in MetroCity style and packs them into the sprite atlas, for Ming's review.

## Scope reference
Spec VIS-08 *Art*; D138 (Claude draws, Ming reviews, no AI generators); OQ-251 (cell size), OQ-252 (frame set), OQ-256 (keys).

## Scope
- `scripts/sprites/pets.mjs` with pixel grids per pet (like `cookie.mjs`), `pnpm sprites:pets`, export to `assets/art/export/pet.*.png`, contact sheet in `.cache/`.
- Keys `pet.<key>.walk.{s,e,n}.{0..3}`, `pet.<key>.sit.{s,e,n}`, `pet.<key>.sleep` (`w` mirrored), plus `pet.shadow`; `keys.json` registry; `itemKeys` for slot `pet`.
- `docs/art/style-guide.md` pet section; CLAUDE.md Commands and loop.config Checks list the new script.

## Out of scope
- Drawing pets on maps (GAME-040/041); Admin uploads (GAME-043).

## Acceptance criteria
- [ ] 4 pets, 16 frames each (default frame set) packed by `pnpm sprites:pack`; never recolourable (no index colours).
- [ ] Ming reviews the contact sheet before merge (D138); his answer is recorded in the ticket.
- [ ] Keys resolve through the renderer fallback; atlas size stays within limits; tests pin the key list.

## Technical notes
- Can run in parallel with GAME-037.
- Art is code-drawn; no licence row needed (Claude-drawn).

## Test plan
- Unit: key list, manifest entries, mirroring.
- Manual (Ming): contact sheet review.

## Notes / answers from Ming
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
