# SIM-138: Configurations nav group for Admin settings pages

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/315 |

## Goal
Group the Admin configuration pages under one Configurations nav entry so the nav stays short as settings grow.

## Scope reference
`docs/spec-v1.md` §6 SHL-05; D147 (answers OQ-101, OQ-107, OQ-108). SHL-03 (rail), SYS-01 (hiding is UX only).

## Scope
- Replace the Admin entries Device types, Map items and Characters with one Admin-only entry Configurations whose
  sub-entries are Device types, Map items, Characters and Theme (Theme links to the SIM-139 page path).
- Expanded sidebar: a group that opens and closes, sub-entries indented, opens by itself with the active indicator
  when the current page is one of them.
- Icons-only rail: the Configurations icon opens a small menu beside it with the four sub-entries.
- Mobile bottom bar: Configurations opens a `/configurations` page listing the four sub-pages as cards.

## Out of scope
- The Theme page itself (SIM-139); moving or renaming existing page URLs; Settings → AI (not built yet).

## Acceptance criteria
- [ ] An Admin sees one Configurations entry in place of Device types, Map items and Characters; Managers and Users
  do not see it; existing URLs (`/device-types`, `/map-items`, `/characters`) are unchanged.
- [ ] In the expanded sidebar the group opens and closes, lists the four sub-entries in order, and is open and marked
  active on any of their pages.
- [ ] On the rail the icon opens a menu with the four sub-entries (keyboard and screen reader usable, label stays the
  accessible name, closes on Escape and outside click).
- [ ] On mobile the entry opens `/configurations`, which lists the four sub-pages as cards (Admin only in the nav).
- [ ] Copy in `src/ui/copy/`; nav model tests updated.

## Technical notes
- Files: `src/lib/nav.ts` (+ test), `src/ui/copy/shell.ts`, `src/ui/AppShellView.tsx` and the rail/bottom bar
  components, new `src/app/(app)/configurations/page.tsx`.
- Theme sub-entry may point to a page that SIM-139 adds; until then show it only when the page exists, or land both
  in order (plan decides).

## Test plan
- Unit: `navItemsFor` per tier, active state for sub-entries, group open state; AppShellView render tests.
- Manual: expanded, rail and mobile widths as Admin, Manager, User.

## Notes / answers from Ming
Gate `plan-approval`: P1 (policy `high-paths+P1`).

Plan approved (2026-12-06, batch 2026-12-06-2): Ming, in the `/run-batch` call ("Duyệt plan rồi mở PR") and the follow-up answer "Already approved, go on" (approve plans without a separate round; stop only if a plan is BLOCKED).

## Handoff
- 2026-12-06 — claude (/run-batch 2026-12-06-2) — PLANNING → BACKLOG (plan READY, approved). Consults saved; plan.md committed; predicted tier medium. Next: built on the session branch after the landing PR (tickets + plans) is merged; PRs one at a time in order SIM-136, SIM-137, SIM-138, SIM-139. Claim cleared while waiting.

### 2026-12-07 — claude — DONE
- Agent calls: 2 (implementer×1 70k, reviewer×1 70k; default models)
- Done: attempt 1 PASS; PR https://github.com/mmlabs-online/simap/pull/315 (real tier medium). Theme entry staged behind `THEME_PAGE_READY = false`.
- In progress / next: Ming reviews and merges #315; then `/run-batch --resume` builds SIM-139 (flips the flag, adds `/configurations/theme`, updates the tests that assert 3 sub-entries).
- Gotchas: token guard rejects `pl-14` and px calcs (use `--space-*` calc); no DOM test env for flyout key/click handlers; 2 pre-existing `scripts/ci-workflows.test.ts` failures on main.
