# GAME-038: Draw the 4 starter pets

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/490 |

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
- 2026-12-16 Ming (D138 review of contact-pets.png, after #490 merged): "làm lại mèo đen cho rõ trên nền tối" — redraw the black cat so it reads clearly on the dark background (follow-up via /solo).
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).

### 2026-12-16 — claude — DONE
- Agent calls: 4, tokens ~374k total (frontend-developer×1 default 45k, planner×1 default 136k, implementer×1 default 124k, reviewer×1 default 70k; in/out split not reported)
- Done: consult, plan READY (no High path), attempt 1 PASS; rebased on main (SIM-219/221), typecheck and tests green again; PR https://github.com/mmlabs-online/simap/pull/490.
- In progress / next: **Ming must review `contact-pets.png` before merge (D138)**; record his answer under *Notes / answers from Ming*. Confirm OQ-251/252/256 defaults.
- Gotchas: SIM-220 also repacks the atlas — second to merge repacks with `--keep-atlas` and updates committed-atlas totals. Black cat low contrast on dark; sleep frame not centred (GAME-040).

### 2026-12-16 — claude — DONE (attempt 2, rebase)
- Agent calls: 2, tokens ~? (implementer×1 default 25k, reviewer×1 default — usage not reported at hand-back)
- Done: PR #490 conflicted with SIM-220 (#491) on the atlas; rebased onto main, took main's atlas, repacked `--keep-atlas`; fixture regenerated from main's atlas (only `kiosk.lottery` changed). Review attempt 2 PASS: all 423 main frames identical, only the 65 pet frames added.
- In progress / next: Ming's D138 review of `contact-pets.png` before merge.
- Gotchas: any later atlas change on main before merge needs the same repack and fixture refresh.
