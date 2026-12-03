# GAME-005: Import the MetroCity base: body, head recut, hair, outfits, shadow

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-003 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/262 |

Track: GAME (D136). Branch `ticket/GAME-005` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Bring the MetroCity character art into the atlas as the base layers for stand and walk, with heads recut and colours mapped to index colours.

## Scope reference
Spec VIS-03 (D132), D45; `assets/art/sources/metrocity/`.

## Scope
- Derive files cut body (6 skin tones → one base mapped to index colours), head out of the body sheet, hair, shadow, outfits (top/pants split or one `outfit` item), 2.0 hats into headwear.
- Map MetroCity's 6 walk frames to the 4-frame cycle; frame 0 = `stand`.
- Head anchors per body frame.
- Move MetroCity from "checked, not used yet" to a `CREDITS.md` row and add the `src/lib/credits.ts` entry.
- Update style guide §5 and §7 to the VIS frame set.

## Out of scope
- Sit, type and blink frames (GAME-006, GAME-007).

## Acceptance criteria
- [ ] Stand and walk frames in 4 directions come from MetroCity, at native 32 × 32.
- [ ] Recolourable layers use only the three index colours plus fixed colours.
- [ ] Head layers attach at the anchors without gaps.
- [ ] Credits table, `credits.ts` and the in-app Credits page list MetroCity; `credits.test.ts` passes.
- [ ] Contact sheet reviewed by Ming.

## Technical notes
- Files: `assets/art/derive/metrocity*.json`, `assets/art/sprite-map.json`, `src/lib/sprites/keys.json`, `assets/art/CREDITS.md`, `src/lib/credits.ts`, `docs/art/style-guide.md`.
- Risks / open questions: Top/pants split needs hand masks per outfit; may grow the ticket.

## Test plan
- Unit: manifest keys present, credits parity test.
- Manual: walk on the check-in map in all directions.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
2026-12-03 — Claude Code — IMPLEMENT attempt 1 done; checks green; ready for REVIEW (impl-log.md).

### 2026-12-03 — claude — DONE
- Agent calls: 4 (frontend-developer×1 ~90k, planner×1 ~149k, implementer×1 ~173k, reviewer×1 ~80k)
- Done: keep-atlas pack option; MetroCity body/head/hair 1–3/shadow/default shirt; credits; docs; review PASS attempt 1; PR #262 into feature/change-game-ui.
- In progress / next: Ming reviews the contact sheet and walk; follow-up ticket for extra hair, outfits and hats (plan Split proposal); GAME-006/007 build on this.
- Gotchas: always pack with `--keep-atlas` where the Imersa sheets are missing; body/shirt/hair walk frames must stay in sync (`WALK_SRC`).
