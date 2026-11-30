# Impl log — SIM-020 (slice 1: members sync)

## Attempt 1 — 2026-11-30

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261130120000_member_sync.sql` | `members.left_org_at`, `org_member_sync` (plan Data model; expand-only) |
| `scripts/schema-check.mjs` | block 15 + "later run applies member_sync" |
| `src/lib/validate/org-members.ts` (+ test) | boundary validator for an upstream page |
| `src/lib/members/sync-diff.ts` (+ test) | pure diff create/update/leave/returned |
| `src/lib/members/types.ts` | `leftOrgAt` on `MemberDto`; sync state/response types |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | five new codes + English copy |
| `src/server/identity/config.ts` (+ test) | `loadOrgMembersCredential` (only reader of the variable) |
| `src/server/identity/org-members.ts` (+ test) | upstream paged read, error mapping, safe logging |
| `src/server/identity/sync.ts` (+ `sync.db.test.ts`) | lease, apply in one tx, audit, state |
| `src/server/members/manage.ts` | select and map `left_org_at` |
| `src/app/api/members/sync/route.ts` (+ test) | GET state, POST run (Manager+) |
| `src/ui/members/members-api.ts` (+ test), `useMemberSync.ts`, `member-sync-state.ts` (+ test), `MembersPage.tsx`, `MembersView.tsx` (+ test), `src/ui/copy/members.ts` | Sync control and "Left the org" pill |
| `src/ui/members/member-form.test.ts` | fixture gained `leftOrgAt: null` (type) |
| `.env.example`, `README.md`, `docs/go-live.md` | env name, dev note, step 5 |
| `deploy/deployment-repo/.github/workflows/deploy-simap.yml`, `deploy/deployment-repo/README.md`, `scripts/deploy-envfile.test.ts` | deploy writes the key; tests |

### Tests added / changed
- `src/lib/validate/org-members.test.ts`, `src/lib/members/sync-diff.test.ts` (all plan cases)
- `src/server/identity/config.test.ts` › loadOrgMembersCredential; `org-members.test.ts` (paging, cap, errors, 429, canary)
- `src/server/identity/sync.db.test.ts` (10 cases incl. first-visit race via an intercepted insert, lease, two orgs, idempotency)
- `src/app/api/members/sync/route.test.ts` (9 cases incl. canary)
- `src/ui/members/members-api.test.ts`, `member-sync-state.test.ts`, `MembersView.test.tsx`
- `scripts/deploy-envfile.test.ts` (3 new cases, static check allows the fifth secret)

### Checks (actual output summary)
- format:check: `Finished in 69ms on 1117 files` (no issues)
- typecheck + check:layers: clean; `check-layers: 1060 files, no violations`
- test: `Test Files 411 passed | 1 skipped (412)`, `Tests 4130 passed | 7 skipped (4137)`
- build: exit 0; `grep -r mmak_ .next/static` finds nothing
- Local Postgres 16 was started from the system binaries (no Docker here), `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap`:
  - `pnpm schema:check`: `schema check ok` (block 15: 4 passes)
  - `pnpm test:db`: `Test Files 24 passed (24)`, `Tests 383 passed (383)`
- `MMLABS_ORG_MEMBERS_CREDENTIAL` is read only in `src/server/identity/config.ts` (plus test files); no `NEXT_PUBLIC_` variant.

### Out-of-plan files
- `src/ui/members/member-form.test.ts`: the `MemberDto` fixture needed `leftOrgAt` to typecheck.

### Follow-ups (noticed, not done)
- As in plan: scheduled sync, refuse assignment to `left_org_at` members, invitations (USR-31), `name` claim (USR-32); SIM-020.1 (remove from org).
- The route logs `member_sync` and `member_sync_upstream` entries to stderr with `console.error`, like `with-auth.ts`.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan table.
- Diff size: see `git diff --stat` of the commit.
