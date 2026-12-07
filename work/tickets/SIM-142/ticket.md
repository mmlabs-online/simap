# SIM-142: Season effects on the device and the Theme page switches

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, ux, architecture |
| Gate | none |
| Depends on | SIM-141 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/322 |

## Goal
Admins switch Snowfall and Season cursor on the Theme page, and every member's browser knows the org's effects from first load, on sign-in screens too, following changes like the season.

## Scope reference
Spec SHL-06 *Org setting (Admin)*, *Where and when*; SHL-05 Theme page; OQ-128 (D153); SHL-04 OQ-104, OQ-105. Decision D153.

## Scope
- Theme page: one switch per effect the chosen season defines, under the dropdown; picking a season turns its effects on in the form; None hides them; saved by the same Save; copy in `src/ui/copy/theme.ts`.
- Device cache under a new key (e.g. `simap.effects:<org>`), never changing the format of `simap.season:<org>`; init script sets `data-season-snow` / `data-season-cursor` on `<html>` only when a listed season defines and enables them.
- `SeasonController` / `season-sync`: commit effects with the season, follow storage events, the publish event and the tab-visible re-read (OQ-105).
- Sign-in and pre-org screens get the last org's effects (OQ-104).

## Out of scope
- Drawing the snow (SIM-143) and the cursor art/CSS (SIM-144).

## Acceptance criteria
- [ ] The Theme page shows Snowfall and Season cursor only for Christmas; picking Christmas turns both on in the form; None shows none; Save stores them.
- [ ] After Save, the Admin's tab and its other tabs get the new `<html>` attributes at once; other members on their next `/api/me` or tab-visible re-read.
- [ ] On a reload and on the sign-in screen the attributes are present before hydration for the last org; an org without effects leaves no attribute.
- [ ] The attributes never exist without `data-season`; switching org applies the new org's effects or removes them.
- [ ] Managers and Users see the existing "Only admins" message, no switches.

## Technical notes
- Files: `src/lib/season.ts`, `src/ui/shell/SeasonController.tsx`, `src/ui/shell/season-sync.ts`, `src/ui/theme/*`, `src/app/layout.tsx` (init script), copy.
- Risks: rollback safety of the device cache (new key); old tabs' Save (handled by SIM-141).

## Test plan
- Unit: cache read/write, init script selection, storage-event handling, theme form state.
- Manual: toggle on the Theme page with two tabs open.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-1). Ming: "duyệt hết; cho merge SIM-142, SIM-143; câu hỏi theo mặc định" (batch questions 1–5 at their defaults).
- Merge approved (2026-12-07, batch 2026-12-07-1).

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 6 in total (consult and plan in the PLAN phase: frontend-developer×1 39k, ux-architect×1 34k, planner×1 opus 108k; build: implementer×1 92k, reviewer×1 67k, security-ai-generated-code-auditor×1 52k).
- Done: implemented attempt 1 (cb96ff8a); reviewer PASS; security PASS; PR https://github.com/mmlabs-online/simap/pull/322 (Medium, merge approved in batch 2026-12-07-1).
- In progress / next: CI, then squash-merge under the batch merge rule; then SIM-143.
- Gotchas: the switch is a native checkbox `role="switch"` + `appearance-none` (`screen-tokens.test.ts` bans `peer-focus-visible:`); `MeResult.me.effects` optional, defaulted to `[]`. Manual two-tab check not run (unit tests only).
