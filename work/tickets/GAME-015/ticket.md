# GAME-015: Characters page: Colours and Hair styles

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-014 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/284 |

Track: GAME (D136). Branch `ticket/GAME-015` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
An Admin manages the org's colours and hair styles on a plain "Characters" page.

## Scope reference
Spec VIS-06 (D52, D133).

## Scope
- Admin nav entry "Characters"; sections Colours (four lists) and Hair styles.
- Add, rename, reorder, hide/show; live preview on a sample character.
- Copy in `src/ui/copy/characters.ts`.

## Out of scope
- Items section (GAME-019).

## Acceptance criteria
- [ ] Only Admins see the page.
- [ ] Changes persist and show in the preview.
- [ ] `last_option` refusal is shown clearly.
- [ ] Uses the clean UI kit, not pixel styling.

## Technical notes
- Files: `src/app/(app)/characters/`, `src/ui/characters/`, `src/ui/copy/characters.ts`.
- Risks / open questions: —

## Test plan
- Unit: state reducers and view tests.
- Manual: manage options as Admin.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-04 — claude — DONE
- Agent calls: 7 (frontend-developer×1, ux-architect×1, planner×1, implementer×2, reviewer×2; default models; reviewer attempt 1 ~90k, implementer attempt 2 ~29k, reviewer attempt 2 ~31k tokens)
- Done: Characters page (Colours, Hair styles, preview) in PR https://github.com/mmlabs-online/simap/pull/284 into `feature/change-game-ui`. Attempt 1 REWORK (busy lock released before reload; draft hex without `#` not previewed); attempt 2 PASS.
- In progress / next: Ming confirms assumptions 1–7 and runs the manual checks listed in the PR.
- Gotchas: no Admin dev token here, so no live screenshot; the reviewer's static render is in the session scratchpad only.
