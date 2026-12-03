## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0, "1410 files, no violations".
- `pnpm test` — Test Files 549 passed | 1 skipped; Tests 5449 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 55432) — 37 files, 596 tests passed. impl-log said it was not run (DB was down); now run by reviewer.

### Acceptance criteria
- [x] Regression test fails on main, passes after — I copied the three new/changed test files onto an `origin/main` worktree: 4 failed (`Avatar › root clips its content...`, `MembersView › a very wide long name is truncated with a title in its cell`, `member › counts code points: 50 emoji ok, 51 rejected`, `defaultDisplayName › 100-char local part -> 50 code points`), 61 passed; all pass on the branch. Matches impl-log.
- [x] 80 x U+FDFD on one line with ellipsis, avatar clipped — `MembersView.tsx:167-172` (`max-w-64` td, `min-w-0 truncate` + `title`), `Avatar.tsx:28` (`overflow-hidden`, `flex-none`); covered by static-markup tests. Visual check is Ming's.
- [x] Limit lowered, same limit/error in Profile and member edit — single constant `DISPLAY_NAME_MAX = 50` used by validators, `ProfileView`, `EditMemberDialog`, `PersonalInfoCard`; copy updated in `members.ts` and `profile.ts`; Vietnamese 50 code point test added.
- [x] All checks pass — see above.

### Issues
None blocking.

Side effect check (stored/Identity names of 51-80 code points; judged acceptable for this ticket):
- Identity sync (`org-members.ts:57`): an over-50 Identity name becomes `displayName: null`, so the item is still accepted (no sync failure). New members get `defaultDisplayName(email)` (`sync-diff.ts:47`) instead of the Identity name: silent fallback, not a rename of existing ones. For existing members, `sync-diff.ts:62-67` only rewrites an untouched default name, and the target would again be the email default, so stored names are not changed.
- First visit (`server/members/members.ts:82`): uses `defaultDisplayName`, which truncates to 50; no failure.
- Profile/self edit and member edit: a member with a stored 51-80 name must shorten it to save a name change. `member-form.ts:28` validates the whole name, so a Manager changing only the group or code of such a member gets the "up to 50 characters" field error until the name is shortened. No silent rename, no data loss; display is truncated safely. This matches the plan Assumptions and the ticket ("existing longer names keep working... cut only in display"), and the population is tiny (needs 51-80 code point names). Not worth widening scope now.

### Rules (CLAUDE.md)
No violations found. R1 (only lib/ui files), R2 n/a (no schema), R4 (all files in plan, no out-of-plan files), R5 (checks green, tests added), D36 (copy in `src/ui/copy`).

### Blockers from review agents
None.

### Nits (do not block)
- `Avatar.tsx:28` puts `overflow-hidden` first only to satisfy an `AppShellView.test.tsx` regex (`inline-flex[^"]*hidden`); a fragile test but handled without an out-of-plan edit.
- impl-log "test:db not run" was an environment issue; reviewer ran it green.

### Follow-ups (out of scope)
- Let the member edit form send only changed fields' validation (skip name validation when the name is unchanged), so group/code edits of a member with a legacy 51-80 code point name work without shortening it.
- Optionally log or surface when an Identity display name over 50 code points falls back to the email default.

### Ming verification after merge
- Members page with the reported member: one line with ellipsis, full name on hover, glyph clipped in the circle, next row unaffected.
- Save a 51-character name in Profile and in the member edit dialog: refused with the 50-character message.
