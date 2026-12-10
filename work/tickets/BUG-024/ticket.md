# BUG-024: Header does not show the member's cookie balance

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | unknown (current `main`) |
| Introduced in | unknown — never built (not in the spec) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/418 |

## Report
Ming, 2026-12-10: "Thêm thông tin số cookie của user ở vị trí ô vuông đỏ này, trên header" (add the user's cookie
count at the red-box position, in the header).

Screenshot: the top header bar, signed in as a User. Left: app logo, the org name and the switch-org arrows. Right:
theme toggle (moon), notifications bell, refresh permissions, sign out, the avatar initials and a "USER" tier chip. A
red box marks the empty space just left of the theme toggle, where the cookie count should go.

## Environment
- Any signed-in page, header bar; desktop (screenshot). Mobile placement to be decided in the plan.

## Steps to reproduce
1. Sign in as any member of an org with points (cookies) on.
2. Look at the header.

## Expected
- The member's own spend balance in the current org shows as a cookie count (cookie icon + number, `formatPoints`)
  in the header, just left of the theme toggle. Hidden when points are off for the org (PTS gate). Opening it may
  link to the Cookies tab (plan decides). Updates after an earn/spend on the next read.

## Actual
- The header has no cookie balance; the balance is only on the Cookies tab card (`src/ui/points/PointsCard.tsx:30`).

## Root cause
**Confirmed** (code read): `src/ui/AppShellView.tsx:168-170` renders a spacer then `<ThemeToggle />`; no balance
element exists in the header, and `docs/spec-v1.md` SHL-01 lists no header balance. This is new scope rather than a
regression: the spec (SHL-01 header and the PTS cookie-card section, ~l. 2288) needs a line added before or with the
fix (spec wins, CLAUDE.md). Data already exists: `GET /api/points/me` (`src/app/api/points/me/route.ts`, client
`src/ui/points/points-member-api.ts:160`), scoped to the token's org (R6).

## Scope
- Amend the spec (SHL-01 header; PTS cookie section) with the header balance.
- Add a header cookie-balance item fed by the existing `/api/points/me`, shown only when the points gate is on;
  copy in `src/ui/copy/`; accessible name (e.g. "Cookies: 120").

## Out of scope
- API or DB changes; cross-org totals (D161: per-org only); Dashboard (never shows points, D160).

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. an
  `AppShellView` test that renders the header with a balance and finds the cookie count left of the theme toggle,
  and none when points are off).
- [ ] The expected behaviour above holds.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/AppShellView.tsx`, `src/ui/AppShell.tsx`, `src/ui/points/*` (balance hook), `src/ui/copy/shell.ts`
  or `points.ts`, tests beside them, `docs/spec-v1.md`.
- Check the D86 super-admin grant (no member row) and how `/api/points/me` answers for it; show nothing on error.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that level cannot see the bug.

## Notes / answers from Ming
- 2026-12-10: position = header, left of the theme toggle (screenshot).
- 2026-12-10: Ming chose "fix now" (option C) for the batch. The report is Ming's decision to add the header cookie balance; the planner amends the spec as part of this fix.

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: planner×1 sonnet; implementer×3; reviewer×3. Review attempts: 3 (REWORK, REWORK, PASS).
- Done: Header cookie balance via useOwnBalance + next/link; spec SHL-01/PTS-05 lines. Batch fix PR https://github.com/mmlabs-online/simap/pull/418 (with the other BUG-023..025 fixes).
- In progress / next: Ming reviews and merges; post-merge visual checks listed in the PR.
- Gotchas: screenshots were static renders (no icon font); see impl-log.
