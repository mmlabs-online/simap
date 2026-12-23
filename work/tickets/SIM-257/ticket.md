# SIM-257: Tết season cursor (SHL-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | S |
| Areas | ui |
| Gate | plan-approval |
| Depends on | SIM-254 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/558 |

## Goal
With Tết on, the mouse arrow becomes a string of red firecrackers and the hand becomes a gold firework burst (D232; originally a red arrow with a mai blossom).

## Scope reference
- `docs/spec-v1.md` SHL-07 *Effects → Season cursor* and *Art*; SHL-06 season cursor rules; D154.
- D229 (OQ-333, OQ-339 defaults).

## Scope
- Original code-drawn cursor art like `scripts/seasons/christmas-cursor.mjs`: `scripts/seasons/tet-cursor.mjs`
  writing `public/seasons/tet/cursor.png` and `cursor@2x.png` (32 × 32 and 64 × 64, hotspot 2 2 at the tip).
- Cursor CSS in `src/styles/seasons/tet.css` scoped to `data-season="tet"` and `data-season-cursor="on"`, replacing
  the default arrow and the hand exactly as the Christmas cursor does (fine pointer with hover, not forced colours).

## Out of scope
- Other cursors (I-beam, grab, resize...) stay the browser's; a lì xì or lantern cursor (OQ-333 alternatives).

## Acceptance criteria
- [ ] With Tết on and its cursor switch on, the arrow and the hand (links, `cursor-pointer`) show the Tết art with
      the hotspot at the tip; other cursors are unchanged.
- [ ] The Tết cursor never shows with Christmas on, and the Christmas cursor never shows with Tết on.
- [ ] No custom cursor with a coarse pointer, without hover or in forced-colours mode.
- [ ] The art script test pins the art; Ming approves the review sheet before merge (OQ-339).

## Technical notes
- Files: `scripts/seasons/tet-cursor.mjs` (+ test), `public/seasons/tet/cursor*.png`, `src/styles/seasons/tet.css`,
  `package.json` if a script is added (and CLAUDE.md Commands).

## Test plan
- Unit: cursor art test (size, hotspot pixel, palette); CSS scoping test if the Christmas one has one.
- Manual: screenshots of the cursor on a link and on the map in `work/tickets/SIM-257/screenshots/`.

## Notes / answers from Ming
Ming accepted every SHL-07 default (OQ-328 to OQ-342) on 2026-12-18: "Chốt mặc định" (D229).
Waiting for Ming: plan approval (P1 gate)
Plan approved (2026-12-18): Ming "Duyệt cả hai plan" — decisions 1–4 accepted.

Art approved (2026-12-18): Ming "Duyệt hình cả hai" — review sheet and screenshots accepted (OQ-339).

Design change (2026-12-21, Ming, on PR #558): "cursor đổi design thành như này" (a reference image of a firecracker string and a firework burst) + "2 loại cursor". Recorded as D232: the arrow becomes a string of red firecrackers hanging from a red hexagonal tag (tip = the tag's top-left corner, hotspot 2 2); the hand (links, buttons, `cursor-pointer`) becomes a gold firework burst, hotspot at the burst centre. Original code-drawn pixel art following the idea only (D138); the reference image is not committed or copied. Supersedes decision 4 (mai blossom) and the earlier art approval.

## Handoff
### 2026-12-18 — claude — BLOCKED
- Agent calls: 2 (frontend-developer×1, planner×1; default models)
- Done: consult-frontend-developer.md; plan.md Status READY (no High path, no migration).
- In progress / next: Ming approves plan.md and its decisions (P1 gate); then build, review, screenshots, PR.
- Gotchas: SIM-255 (other session) owns scripts/sprites/tet.mjs and `sprites:tet`; SIM-256 and SIM-257 both add files under public/seasons/tet/ (no shared file).
### 2026-12-18 — claude — DONE
- Agent calls: 4 (frontend-developer×1 46k; planner×1 65k; implementer×1 100k; reviewer×1 52k; default models)
- Done: attempt 1 PASS; checks green (test 10940, build); review sheet + overlays; PR #558.
- In progress / next: Ming approves the cursor art (OQ-339) and merges #558; real OS cursor check after merge.
- Gotchas: Turbopack cannot follow a symlinked node_modules in a worktree (real install needed); the mai blossom is blocky at 1x (plus/X fallback, decision 4).
### 2026-12-21 — claude — DONE
- Agent calls: 3 (planner×1 72k; implementer×1 125k; reviewer×1 default models)
- Done: attempt 2 for Ming's design change (D232): firecracker arrow + firework hand, spec SHL-07 amended; review PASS; checks green (test 10967, build); new review sheet and overlays; PR #558 updated.
- In progress / next: Ming approves the new art and merges #558; real OS cursor check after merge.
- Gotchas: the tag reads as a rounded octagon at 32 px; follow-up: Theme hint for the Tết cursor (`src/ui/copy/theme.ts:51`) mentions only the arrow.
