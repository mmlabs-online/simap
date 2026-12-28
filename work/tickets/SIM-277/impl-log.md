# Implementation log — SIM-277

## Files
- `src/ui/members/MembersView.tsx`: optional `onNameClick`; with it the name is a button, without it plain text.
- `src/ui/members/MembersPage.tsx`: passes it for Admins while cookies are on; opens the existing `MemberPointsDialog`.
- `src/ui/members/MembersView.test.tsx`: one test. `docs/spec-v1.md`: PTS-05 and the changelog.

## Checks
- `format:check`, `typecheck`, `check:layers`, `build`: pass.
- `pnpm test`: 11780 passed, 7 skipped, 2 failed (`contact-sheet.test.ts` CLI, `routes-guarded.test.ts`) while a leftover
  dev server was also running. Run again without it, both files pass.
- Browser check on a temporary demo page (not committed): Enter on a name opens that member's dialog, Escape returns the
  focus to the name. Screenshots: `members-names.png`, `member-cookies.png` (demo data).
