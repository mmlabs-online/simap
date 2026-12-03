# GAME-003: Character template sheets and art tooling (derive, palette, contact sheet)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | architecture |
| Gate | none |
| Depends on | GAME-001 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/258 |

Track: GAME (D136). Branch `ticket/GAME-003` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Give Claude and Ming the tools to cut, recolour and review character art: template sheets, a declarative derive step, a palette lister and a contact sheet.

## Scope reference
Spec VIS-03 (template sheet), D137 (tooling in this ticket); proposal §5.3.

## Scope
- `scripts/sprites/template.mjs`: one PNG per layer kind with the 32 × 32 grid, head-anchor and feet guides, labelled cells (labels outside cells), required cells marked.
- `scripts/sprites/derive.mjs` with `assets/art/derive/*.json`: crop, mask by rect or colour set, map source colours to the three index colours, shift (cut-and-lower sit); writes `assets/art/export/<key>.png` or an intermediate sheet.
- `scripts/sprites/palette.mjs`: distinct colours per sheet, row or frame.
- `scripts/sprites/contact-sheet.mjs`: every look and pose at 4× with layers composited, for review.
- package.json scripts; Node built-ins only (reuse `png.mjs`/`raster.mjs`).

## Out of scope
- Cutting the real MetroCity art (GAME-005).
- Admin download of templates (GAME-021).

## Acceptance criteria
- [ ] `pnpm sprites:template` writes the template PNGs deterministically.
- [ ] A derive file can crop, mask, palette-map and shift; the pack picks up its output.
- [ ] `pnpm sprites:palette <png>` lists colours with counts.
- [ ] `pnpm sprites:contact` renders a review sheet from the current atlas.
- [ ] No new runtime dependency.

## Technical notes
- Files: `scripts/sprites/*.mjs`, `assets/art/derive/`, `package.json`, `docs/art/style-guide.md` §8b.
- Risks / open questions: Keep scripts pure Node so CI needs nothing new.

## Test plan
- Unit: derive steps on tiny fixture PNGs (like `pack.test.ts`), template geometry, palette counts.
- Manual: open the generated template and a contact sheet.

## Notes / answers from Ming
- 2026-12-03: Ming approved the four plan assumptions A1–A4 (head guide constant [16, 8]; templates generated, not committed; no derive --check yet; required cells per VIS-07).

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-03 — claude — DONE
- Agent calls: 4 (software-architect×1 consult, planner×1 ~115k, implementer×1 ~89k, reviewer×1 ~67k)
- Done: template, derive, palette and contact-sheet tooling; review PASS on attempt 1; PR #258 into feature/change-game-ui.
- In progress / next: Ming merges; GAME-005 uses derive for the real MetroCity cuts and adds `derive --check`.
- Gotchas: contact-sheet imports `character.ts`/`palette.ts` via a computed dynamic import under `--experimental-strip-types`; templates go to `.cache/` (not committed).
