## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `src/server/layout/layout.db.test.ts` | Root cause 1: `audits()` now has `order by created_at, id` |
| `src/server/members/manage.db.test.ts` | Root cause 2: `visWorld` sets fixed emails (`a.vis@` / `b.vis@simap.example`); two new tests (D69 email-search collision, tied-names paging) |
| `work/tickets/BUG-029/impl-log.md` | This log |

### Tests added / changed
- `manage.db.test.ts` › "q matches another member's email for a manager but not for a user (D69)" (new, deterministic: B email `e-a@simap.example`, `q: "E-A"`, user ids = [A], manager ids = [A, B]).
- `manage.db.test.ts` › "paging with tied display names is total and complete" (new pin, 4 members "Bình"/"bình", `limit: 1`, follows `nextCursor`, user and manager; passed first run, no product change).
- `manage.db.test.ts` › `visWorld` fixed emails (existing tests changed via fixture).
- `layout.db.test.ts` › `audits()` ordered (existing tests).

### Evidence
- Failing-before: with B's email forced to `e-a@simap.example` in the old-style `visWorld` (temporary edit, reverted), the existing "getMember as user ..." test failed (`expected [ Array(1) ] to deeply equal [ …(2) ]`). This is the flaky mechanism made deterministic. The new D69 test pins it and passes.
- `pnpm test:db` ignores file arguments (`scripts/test-db.mjs` runs a fixed vitest command). So the 50 runs used vitest directly with the same config (global setup creates the throwaway DB):
  `for i in $(seq 1 50); do npx vitest run -c vitest.db.config.ts src/server/layout/layout.db.test.ts src/server/members/manage.db.test.ts || break; done` with `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`.
  Result: 50/50 green (2 files, 101 tests each run; about 1m44s total).
- Full `pnpm test:db` once: 75 files passed, 1184 tests passed.
- Local Postgres 16 cluster was down; started it with `pg_ctlcluster 16 main start`.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2267 files, no violations
- test: exit 0
- build: exit 0
- test:db: 75 files / 1184 tests passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `addMember` random-uuid emails can collide with text `q` filters made of hex characters and hyphens; make fixture emails non-hex if more tests search emails.
- `pnpm test:db` takes no file arguments.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +50 / -7 lines (two test files) plus this log.
