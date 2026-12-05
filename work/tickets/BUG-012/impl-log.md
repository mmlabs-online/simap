# Impl log — BUG-012

## Attempt 1

### Regression tests (written first, run on unfixed code)
`pnpm vitest run` on Avatar, MembersView and member validator tests before the fix: 4 failed, 61 passed.
- `Avatar.test.tsx › root clips its content so a wide glyph stays inside the circle` FAILED (no overflow-hidden)
- `MembersView.test.tsx › a very wide long name is truncated with a title in its cell` FAILED
- `member.test.ts › counts code points: 50 emoji ok, 51 rejected` FAILED (51 accepted)
- `member.test.ts › defaultDisplayName 100-char local part -> 50 code points` FAILED
After the fix all pass.

### Files touched
- `src/lib/validate/member.ts`: `DISPLAY_NAME_MAX = 50`, doc comment (required: limit)
- `src/lib/validate/member.test.ts`: limit tests + Vietnamese 50 code point case
- `src/ui/members/MembersView.tsx`: name cell `max-w-64`, inner span `min-w-0 truncate` + `title`
- `src/ui/members/MembersView.test.tsx`: regression test
- `src/ui/Avatar.tsx`: `overflow-hidden` (placed first in the class list, see note)
- `src/ui/Avatar.test.tsx`: regression test
- `src/ui/copy/members.ts`, `src/ui/copy/profile.ts`: "50 characters"
- `src/ui/org/profile-form.test.ts`, `src/ui/org/profile-views.test.tsx`, `src/app/api/me/route.test.ts`: follow the constant

### Check results
- `pnpm format:check`: all files formatted
- `pnpm typecheck && pnpm check:layers`: exit 0, "1410 files, no violations"
- `pnpm test`: Test Files 549 passed | 1 skipped; Tests 5449 passed | 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db`: NOT run, Postgres at 127.0.0.1:55432 refused the connection (ECONNREFUSED); no DB test touches the display name limit (no migration).

### Out-of-plan files
None.

### Notes
`AppShellView.test.tsx` asserts `not.toMatch(/class="inline-flex[^"]*hidden/)`; appending `overflow-hidden` after `inline-flex` in the Avatar made it fail, so `overflow-hidden` is put at the start of the class list (no out-of-plan test edit).

### Follow-ups
- See plan Assumptions: editing group/code of a member whose stored name is 51-80 code points requires shortening the name first.

### Scope self-check
Only plan files changed; no refactors.
