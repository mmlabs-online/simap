# GAME-016: Starter wardrobe art

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-007 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/285 |

Track: GAME (D136). Branch `ticket/GAME-016` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
A bundled starter set of tops/outfits, headwear (with hair trim variants) and glasses.

## Scope reference
Spec VIS-03, VIS-06 items (D45, D132).

## Scope
- Outfits and hats from MetroCity (2.0 hats cut out) and Claude-drawn items.
- `trim` variants for every hair style with the first brimmed hat.
- Headwear hair modes set.

## Out of scope
- Hand-slot items (SIM-089).

## Acceptance criteria
- [ ] Each item has all required frames or valid fallbacks.
- [ ] Brimmed hats draw trimmed hair.
- [ ] Ming approved the contact sheet.

## Technical notes
- Files: `assets/art/`, `sprite-map.json`, `keys.json`.
- Risks / open questions: —

## Test plan
- Unit: key completeness per item.
- Manual: preview each item on several looks.

## Notes / answers from Ming
Waiting for Ming: hat width decision. Option 1 = clip hats to the 16 px head box (side visors lost, no renderer change). Option 2 = one-line `character.ts` change so a flipped wide hat lands correctly in `w` (keeps visors; outside the original file list). See impl-log `## Attempt 1` stop records.

2026-12-04 — Ming: option 2 (one-line `character.ts` change: a flipped grouped layer is mirrored by its own width, so wide hats keep their visor in `w`).

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-04 — claude — BLOCKED
- Agent calls: 6 (frontend-developer×1 ~68k, planner×2 ~134k/~45k, implementer×2 ~73k/?; default models)
- Done: consult, plan (READY), plan Revision 1 (hats s/e/n, corrected Suit.png mapping), base atlas fixture (249 keys).
- In progress / next: Ming picks option 1 or 2 for the hat width; then re-plan the affected parts and continue from step 3.
- Gotchas: grouped head layers are placed at the head origin; a 19 px hat in `w` lands 3 px right unless `character.ts` mirrors by its own width.

### 2026-12-04 — claude — DONE
- Agent calls: 10 (frontend-developer×1 ~68k; planner×3 ~134k/~45k/~63k; implementer×3 ~73k/~118k/~185k; reviewer×1 ~107k; default models)
- Done: PR https://github.com/mmlabs-online/simap/pull/285 into `feature/change-game-ui`. Two implementer stops (hat `w` placement) led to plan Revisions 1-2; Ming chose option 2 (`character.ts` one-liner). Review attempt 1 PASS.
- In progress / next: Ming approves the contact sheets (AC3) and assumptions A1, A2, A5-A8 on the PR.
- Gotchas: `placeholders.mjs` needs a `SUB` line for every new avatar item prefix; walk-key enumerations must skip item keys.
