# GAME-001: Character renderer core: layers, head anchors, palette remap, mirroring, fallback

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | architecture, ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/256 |

Track: GAME (D136). Branch `ticket/GAME-001` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Draw a character from ordered layers with head anchors, three-tone colouring, west mirroring and per-layer fallback, so new art and animations drop in without renderer changes.

## Scope reference
Spec VIS-01 (D128, D137); proposal §5.1, §6.1.

## Scope
- Pure `src/lib/sprites/character.ts`: `characterOps(look, pose, manifest)` in slot order shadow → body → pants → top/outfit → head → face → hair → headwear → hand.
- Optional `head: [dx, dy]` per frame in `sprite-map.json`, copied by the pack into the manifest; `SpriteFrame` and the manifest validator accept it.
- Frame op gains `flip` and a palette-remap paint (replacing the flat tint); `paint.ts` draws flips after `screenRect` so pixels stay whole.
- Fallback chain per slot: item pose key → item base pose → base layer → `stand` → placeholder; `w` = mirrored `e` unless a `w` key exists.
- Headwear hair mode `full | trim | hidden` (no trim variant → `hidden`).
- `avatarFrames`/`avatarWalkFrames` become thin wrappers; old `front`/`back` keys alias `sit.s`/`sit.n`; placeholders for the new keys.

## Out of scope
- New animations and their timing (GAME-002).
- Real art (GAME-005 to GAME-007).
- Any DB change.

## Acceptance criteria
- [ ] Layers draw in the VIS-01 order; an empty slot draws nothing.
- [ ] Head, face, hair and headwear are placed at the body frame's head anchor.
- [ ] A recolourable layer's three index colours are remapped to a ramp derived from the chosen colour; other colours are unchanged.
- [ ] A `w` frame is the mirrored `e` frame unless a `w` override exists, and stays pixel-aligned at every zoom.
- [ ] A missing frame follows the fallback chain and never throws.
- [ ] Existing maps render as before with placeholder art (no visual regression in `/dev/roommap`).

## Technical notes
- Files: `src/lib/sprites/character.ts` (new), `avatar.ts`, `placement.ts`, `walk.ts`, `types.ts`, `keys.json`, `src/lib/validate/sprite-manifest.ts`, `scripts/sprites/pack.mjs`, `scripts/sprites/placeholders.mjs`, `src/ui/roomlayout/paint.ts`.
- Risks / open questions: Remap via `getImageData` needs a same-origin atlas (true today). Cache remapped frames per key and ramp.

## Test plan
- Unit: layer order, anchor maths, palette remap on an RGBA array, mirroring and override, fallback chain, hair mode, alias keys.
- Manual: `/dev/roommap` and the check-in map look unchanged with placeholders.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-03 — claude — DONE
- Agent calls: 5 (software-architect×1 54k, frontend-developer×1 34k, planner×1 161k, implementer×1 106k, reviewer×1 73k; default models; total ≈ 428k)
- Done: character renderer core (character.ts, palette.ts, flip + remap in paint.ts, head anchors through sprite-map/pack/manifest/validator, 21 optional keys); review PASS on attempt 1; PR #256 into feature/change-game-ui.
- In progress / next: Ming checks /dev/roommap and the unmultiplied avatar outline (A2) in a browser after merge; GAME-002 and GAME-003 depend on this.
- Gotchas: do not run `pnpm sprites:pack` without the Imersa sheets (it would replace real furniture with placeholders); the atlas in public/sprites is unchanged.
