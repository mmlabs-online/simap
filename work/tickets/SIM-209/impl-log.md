# Impl log — SIM-209

## Attempt 1

### Files touched
- `src/test/db/fixtures.ts`: added module-level `memberSeq` and exported `testEmail()` (`member-<n>@simap.example`); `addMember` uses it. `sub` stays a random uuid. Required because: criterion 1.
- `src/test/db/fixtures.db.test.ts` (new): uniqueness/format test (200 members, two orgs). Required because: criterion 1.
- `src/server/members/photo.db.test.ts`, `src/server/chat/chat-images.db.test.ts`, `src/server/music/library.db.test.ts`: uuid-built emails replaced by `testEmail()`. Required because: scope "align same-pattern fixtures". Grep confirmed no assertion in `library.db.test.ts` reads the `@x.test` emails.

### Tests added
- `fixtures.db.test.ts`: "addMember emails are unique per call and contain no uuid hex", "two orgs get distinct emails too".

### Checks
- `pnpm format` then `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 2268 files, no violations.
- `pnpm test`: Test Files 893 passed | 1 skipped; Tests 9243 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db`: Test Files 76 passed (76); Tests 1186 passed (1186).
- Repeated loop (`for i in $(seq 1 10); do node node_modules/vitest/vitest.mjs run -c vitest.db.config.ts src/server/members src/server/layout || { echo "FAIL run $i"; break; }; done`): 10/10 green, 193 tests each.
- Grep `\$\{(sub|actor)\}@|randomUUID\(\)\}@` in `src`: no hits.

### Out-of-plan files
None.

### Follow-ups
- `seat-set-art.db.test.ts` names (`Renamed <uuid8>`) and `addDevice` inventory numbers are uuid-derived; left unchanged per plan.
- Plan path `mentionable.db.test.ts:1-16` does not exist; used `members.db.test.ts`-style setup instead.

### Scope self-check
Only plan files changed.
