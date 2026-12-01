# SIM-086: Collapsible app nav sidebar (icons-only rail)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/198 |

## Goal
On desktop, a member can collapse the app's left nav sidebar to a narrow icons-only rail, giving pages (especially
the room map) more width, and the choice is kept on the device.

## Scope reference
`docs/spec-v1.md` §6 SHL-01 (nav rail on desktop, bottom bar on mobile) and SHL-02 (choice kept on the device, as the
theme). Decision: D95 (this feature; new SHL-03).

## Scope
- A collapse / expand toggle in the desktop sidebar (`md` and up).
- Collapsed: a narrow rail with each entry's icon, count badge and active indicator; the logo shrinks to the mark or
  hides; the entry label is available as a tooltip on hover and keyboard focus, and stays the accessible name.
- Default when the device has no stored choice: collapsed below 1280 px viewport width, expanded at 1280 px and wider.
  Once the member toggles, the stored choice (browser storage, like the theme) wins at every width.
- Spec: add SHL-03 per D95.

## Out of scope
- The mobile bottom bar (unchanged).
- The check-in view's Chat / Online side panel (SIM-085 area).
- Storing the choice on the server or per account.
- Auto-collapse per page.

## Acceptance criteria
- [ ] On desktop the sidebar has a toggle button with an accessible name ("Collapse menu" / "Expand menu") and
      `aria-expanded`; activating it by mouse or keyboard switches between expanded and the icons-only rail.
- [ ] In the rail every entry the tier can see keeps its icon, badge and active indicator; its label shows as a
      tooltip on hover and focus and stays its accessible name (incl. badge screen-reader text).
- [ ] With no stored choice the sidebar starts collapsed below 1280 px and expanded at 1280 px or wider.
- [ ] After a toggle the choice is kept on the device and wins on reload at any width; storage failure (private mode,
      blocked storage) falls back to the width default without errors.
- [ ] The first paint shows the right state (no expanded-then-collapsed flash), and the mobile bottom bar is
      unchanged.
- [ ] Copy lives in `src/ui/copy/` (D36); spec SHL-03 added per D95.

## Technical notes
- Files: `src/ui/AppShellView.tsx`, `src/ui/AppShell.tsx`, a pure helper in `src/lib/` (parse stored value, pick
  default for a width), `src/ui/copy/shell*.ts`, `src/app/globals.css` (rail width token next to `--size-sidebar`),
  tests beside them, `docs/spec-v1.md`.
- Reuse the theme pattern (`src/lib/theme`, `THEME_INIT_SCRIPT` sets state before paint) to avoid a flash; the
  width default can be pure CSS (media query) when no stored choice exists.
- Width transition must respect `prefers-reduced-motion`.

## Test plan
- Unit: helper (stored value parsing, default by width), `AppShellView.test.tsx` (toggle, `aria-expanded`, labels
  stay accessible names, badges in rail, mobile bar unchanged).
- Manual: 1024 px and 1440 px, reload after toggle, keyboard-only toggle and tooltips, private window.

## Notes / answers from Ming
2026-12-01: app nav sidebar (not the check-in side panel); collapsed = icons-only rail; remembered per device;
auto-collapsed on narrow desktop (below 1280 px) until the member chooses.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 5, about 178k subagent tokens in total (planner×1 sonnet 35k; implementer×2 default model 45k + 26k; reviewer×2 default model 43k + 30k). Consult was skipped (fast lane); no review-trigger agent matched.
- Done:
  - Plan READY.
  - Attempt 1: REWORK, because the toggle broke when storage was blocked (unguarded `localStorage`) and the rail could not scroll on short viewports.
  - Attempt 2: PASS, with all checks green.
  - PR: https://github.com/mmlabs-online/simap/pull/198
- In progress / next: Ming reviews and merges, then does the manual browser checks listed in the PR.
- Gotchas:
  - The session-mandated branch `claude/intelligent-ramanujan-tjwmi1` was used instead of `ticket/SIM-086`.
  - Board updates ride in this branch.
  - main was merged in to resolve a board-only conflict.
  - The token guard rejects px values in arbitrary brackets, so use a named `@custom-variant`.
