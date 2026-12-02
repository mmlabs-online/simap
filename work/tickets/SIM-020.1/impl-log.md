## Attempt 1 — 2026-12-02

### Divergences from the approved plan (orchestrator notes)
1. Migration name: main gained `20261201150000_room_disable.sql` (SIM-087), so the migration is `db/migrations/20261202120000_member_removal.sql` (plan: `20261201130000`). SIM-087 also took schema-check item 17, so the new check is item **18** (plan: 17), placed after the 17 block, before `// extras`.
2. File:line references re-checked against current code: `manage.ts` is unchanged by SIM-087 (`deactivateMember` L362-493, `reactivateMember` L495-518 matched). Adapted: `lockMember` cols for `deactivateLocked` stay `"id, sub, status"` because `manage.test.ts` pins that SQL text; `requestMemberRemoval` reads `removal_requested_at` with one extra `select` in the same transaction (row already locked). Behaviour is the plan's.
3. `deactivateMember` body moved into `deactivateLocked(c, ...)` returning `{ member, sub, decision }`.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261202120000_member_removal.sql` | new nullable column `members.removal_requested_at` (High path) |
| `scripts/schema-check.mjs` | item 18: column exists, nullable |
| `src/server/members/manage.ts` | `deactivateLocked`, `requestMemberRemoval`, `markMemberRemoved`, reactivate clears marker, `removal_pending` in select/DTO, `removal_not_requested` refusal |
| `src/app/api/members/[id]/removal/route.ts`, `.../removed/route.ts` | Admin-only routes for steps 2 and 4 |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `removal_not_requested` code and copy |
| `src/lib/members/types.ts` | `removalPending`, `MemberRemovalResponse` |
| `src/lib/identity/types.ts`, `errors.ts` | seven removal codes; `REMOVE_MEMBER_ERROR_CODES`; `toAuthError` `extra` list |
| `src/ui/auth/identityClient.ts` | `removeMember`, `accept` list on `post()`, `REMOVE_TIMEOUT_MS` |
| `src/lib/members/removal-flow.ts` | pure step machine |
| `src/ui/members/remove-flow.ts`, `RemoveMemberDialog.tsx`, `members-api.ts`, `MembersView.tsx`, `MembersPage.tsx` | UI, row actions, pending pill |
| `src/ui/copy/members.ts`, `src/ui/copy/auth.ts` | D36 copy |
| `docs/go-live.md` | upstream prerequisite line |
| tests: `removal-flow.test.ts`, `remove-flow.test.ts`, `errors.test.ts`, `auth.test.ts`, `identityClient.test.ts`, `members-api.test.ts`, `MembersView.test.tsx`, `member-form.test.ts` (fixture), `removal-routes.test.ts`, `manage.db.test.ts` | plan test list |

### Tests added / changed
All tests of the plan's list, with the planned names (flow, copy mapping, errors allow-list, auth copy, identityClient incl. CSP origin, members-api, MembersView, route tests, DB tests).

### Checks (actual output summary)
- format:check, typecheck, check:layers: green.
- test: `Test Files 465 passed | 1 skipped (466)`, `Tests 4602 passed | 7 skipped`.
- build: green.
- Local Postgres 16 (no Docker here; a throwaway cluster from the installed binaries, since removed): `pnpm migrate:smoke` ok, `pnpm schema:check` ok (`pass: 18 members.removal_requested_at exists and is nullable`), `pnpm test:db`: `Tests 2 failed | 444 passed (446)`. The 2 failures are in `src/server/chat/chat.db.test.ts` and fail identically on the stashed (unmodified) tree, so they are pre-existing and unrelated; all new `manage.db.test.ts` removal tests pass.

### Out-of-plan files
`src/ui/members/member-form.test.ts` is in the plan (fixture). None else.

### Follow-ups (noticed, not done)
- `chat.db.test.ts`: 2 tests fail on main in this environment (429 rate limit / retention case); not investigated.
- Audit labels for `member.removal_requested` / `member.removed` (plan A5); A2 race note stands.
- Real Identity call is Ming verification (plan).

### Scope self-check
- Could the diff be smaller? No; about 240 production lines changed, well under the 600 split threshold, so one slice.
- Diff size: +534 / -14 before new files and tests listed above.
