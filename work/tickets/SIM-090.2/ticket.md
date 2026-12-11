# SIM-090.2: Wave animation for the `wave` emote

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-090 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/435 |

## Goal
When a member sends the `wave` emote, their character also plays a short 2-frame front-facing wave, so the emote feels alive on the map.

## Scope reference
`docs/spec-v1.md` PRE-11 (D157) wave part of AC 2; D135 / VIS-02 (`wave` frames ship with emote reactions); D45 (original art). Split from SIM-090 (batch 2026-12-08-2, question 1).

## Scope
- 2-frame front-facing `wave` frames for body and shirt drawn as original paint steps in `scripts/sprites/metrocity.mjs` (like `TYPE_GRIDS`), derived and packed (`pnpm sprites:derive`, `pnpm sprites:pack`).
- `Anim` gains `"wave"` in `src/lib/sprites/character.ts`, falling back to `stand` keys.
- While a `wave` emote is live, a standing character alternates the frames for ~1.2 s, then returns to its normal pose.

## Out of scope
- Wave for seated or walking characters (badge only), other emote animations, wardrobe tops without wave art (badge only).

## Acceptance criteria
- [ ] A standing character (desk-only seat or off-seat idle) whose member sent `wave` plays the 2-frame wave for about 1.2 s, then its normal pose; everyone viewing the room sees it.
- [ ] Seated or walking characters, and characters wearing a top without wave art, show only the SIM-090 badge.
- [ ] Reduced motion: frame 0 is shown static for the emote's lifetime, no alternation.
- [ ] The frames are original art (D45), packed into `public/sprites/office.*` with keys in `src/lib/sprites/keys.json`; sprite tests updated.

## Technical notes
- Files: `scripts/sprites/metrocity.mjs`, `assets/art/derived/*`, `assets/art/sprite-map.json`, `public/sprites/office.*`, `src/lib/sprites/keys.json`, `src/lib/sprites/character.ts`, room map pose override.
- Risks: atlas rebuild touches many keys; Ming reviews the sheet (D138).

## Test plan
- Unit: anim key fallback, pose override timing, reduced motion.
- Manual: two browsers; standing vs seated character; reduced motion.

## Notes / answers from Ming
- 2026-12-08 Ming (batch 2026-12-08-2, questions 1 and 3 by default): split from SIM-090; only characters drawn standing wave.

## Handoff

### 2026-12-08 — claude — BACKLOG (paused)
- Agent calls: 2 (frontend-developer×1 45k, ux-architect×1 24k); planner stopped by Ming before writing a plan.
- Done: consult notes committed.
- Next: Ming prioritised SIM-152; resume with /run SIM-090.2 (re-run planner).

### 2026-12-11 — claude — DONE
- Agent calls: 3 this run, tokens ~359k total (planner×1 default 126k, implementer×1 default 144k, reviewer×1 default 90k); consults reused from 2026-12-08.
- Done: wave art on a new metrocity-wave sheet, atlas 414→418 frames (existing frames unchanged), wave timing/pose module, wiring for desk-only and standing off-seat characters; review attempt 1 PASS incl. Playwright timing and reduced-motion check. PR #435.
- In progress / next: Ming reviews the contact sheet (D138), confirms the face-front assumption, merges PR #435.
- Gotchas: atlas files are shared by all art tickets — regenerate if another art ticket lands first.
