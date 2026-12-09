## Attempt 1 — slice A (missions and claims) — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/lib/points/missions.ts` | Wire types, limits, `missionRewardCap`, `mayManageMission` (R1: UI imports from lib) |
| `src/lib/points/missions.test.ts` | Unit tests of the two pure helpers |
| `src/lib/validate/missions.ts` | `validateMissionCreate` / `validateMissionEdit` (decide validator is slice B) |
| `src/lib/validate/missions.test.ts` | Validator tests |
| `src/lib/api/error.ts` | Five new codes; `field?` on the error body |
| `src/ui/copy/api.ts` | Copy for the five codes |
| `src/server/points/missions-sql.ts` | Types now come from lib; exports `MISSION_JOIN`, `page`, `toMission`; local `MissionWithClaim` |
| `src/server/points/missions.ts` | Services: lists, detail, create, edit, close, claim, withdraw |
| `src/server/points/missions-api.db.test.ts` | test:db cases for slice A |
| `src/app/api/missions/route.ts`, `manage/route.ts`, `my-claims/route.ts`, `[id]/route.ts`, `[id]/close/route.ts`, `[id]/claims/route.ts`, `[id]/claims/mine/route.ts` | The seven slice A routes |
| `src/app/api/missions/missions-routes.test.ts` | Route tests |

### Tests added / changed
- `missions.test.ts` (lib): missionRewardCap, mayManageMission.
- `validate/missions.test.ts`: title (NFD to NFC, control/format), description (CRLF, 1,000), link (https only, uppercase, userinfo, no host, whitespace, 2,048), reward, maxClaimants, dueDate, shape, edit.
- `missions-routes.test.ts`: withAuth marks, User 403 on create/edit/close/manage, User allowed reads/claim/withdraw, non-UUID 404 without pool, 503, validator mapping, refusal mapping incl. grant_limit body, UTC+7 due date, success shapes.
- `missions-api.db.test.ts`: points off, create (caps, audit), edit, close, claim (all refusals, due dates, full), claim race, withdraw, R6 (404 for detail/edit/close/claim/withdraw), lists.
- Not in this slice: decide tests, budget, budget race, `lockGrantor` move, decide validator, `[id]/claims/decide` route.

### Checks (actual output summary)
- test:db (local Postgres, after `pnpm migrate`): 61 files passed, 912 tests passed.
- format:check: All matched files use the correct format.
- typecheck: clean. check:layers: 1936 files, no violations.
- test: 760 files passed, 1 skipped; 7735 passed, 7 skipped.
- build: exit 0 (`/api/missions*` routes listed).

### Where merged SIM-168 differs from the plan (followed the code)
- `missions-sql.ts` has `missionColumns(todayParam)` (function), not a `MISSION_COLUMNS` constant; `readMission(db, scope, id, now)`, `listOpenMissions(db, scope, memberId, q, now)` take a `now`.
- `createdBy.displayName` and `PendingClaim.member.displayName` are `string | null` in the merged code; the lib wire types use `string | null` too.
- `listOpenMissions` returns `myClaim` only, so decoration (`isMine`, `canManage`, `pendingCount`) is added in `missions.ts`; the sql file's local type is `MissionWithClaim`.
- Small export additions to `missions-sql.ts`: `MISSION_JOIN`, `page`, `toMission` (reused by the manage query, no SQL change).

### SIM-168 security follow-ups carried
- Claim: mission row `select … for update`, then the accepts / taken count in a separate statement (fresh snapshot); race test passes.
- Path ids: `isCanonicalUuid` before the pool in every `[id]` route (404, tested).
- Link: `startsWith("https://")` (case-sensitive, matches the DB regex), `new URL()` parse, protocol https, no username/password, host required, no whitespace/control, 2,048 = DB check.

### Out-of-plan files
- `src/app/api/missions/respond.ts`: shared refusal and validation response mapping for the seven routes (not a route file; avoids seven copies). Routes pass the whole auth ctx to list/claim services (they read only sub, tier, access); tests use `objectContaining`.

### Follow-ups (noticed, not done)
- Slice B: decide validator and types (`DecideBody`, `DecideReport`, `MissionSkipCode`), `lockGrantor` / `usedInMonth` export, `decideClaims`, decide route and tests.
- Claim does not check the member's `status`; the wrapper's `member_deactivated` already refuses deactivated members.

### Scope self-check
- Could the diff be smaller? No for slice A.
- Diff size: about +1,900 lines including tests (new files), 3 existing files edited.

## Attempt 1 — slice B (bulk decide and shared budget lock)

### Files touched
| File | Required because |
|---|---|
| `src/lib/points/missions.ts` | `DecideBody`, `DecideReport`, `MissionSkipCode`, `DECIDE_MAX_IDS`; `mayManageMission` now also gates on tier (admin, or manager AND creator) (security 💭1) |
| `src/lib/points/missions.test.ts` | user-tier creator gets false |
| `src/lib/validate/missions.ts` + test | `validateDecideBody` (400 body, 422 count, 422 reason; dedupe; note via `pointsReason`) |
| `src/server/points/grants.ts` | exports `lockGrantor` (SQL moved, not copied) and `usedInMonth`; `grantPoints` calls `lockGrantor` |
| `src/server/points/missions.ts` | `decideClaims`; claim refuses `member_not_assignable` unless member status is active (security 💭2) |
| `src/app/api/missions/[id]/claims/decide/route.ts` | POST, tier manager |
| `src/app/api/missions/missions-routes.test.ts` | decide added to the "User gets 403" test, plus decide mapping/success test |
| `src/server/points/missions-api.db.test.ts` | decide, budget, budget race, after close, permissions, deactivated claimant, claim ids of other mission/org, R6 decide 404, deactivated claim |

### Design notes
- Lock order: advisory lock, mission row `for share`, claim rows `for update` ordered by id.
- Approve: conditional `update … where org_id and id and status='pending' returning id`; ledger row only for a returned row; no row returned means skip `not_pending`. Replay (claim already in target state) returns the stored ledger id via `findLedgerRowByKey`, writes nothing; a missing row throws.
- Per-grant cap is not checked at decide (spec).

### Checks (actual)
- test:db: 61 files, 921 tests passed.
- format:check clean; typecheck clean; check:layers 1937 files, no violations.
- test: 760 passed / 1 skipped files; 7742 passed / 7 skipped.
- build: exit 0.

### Out-of-plan files
None. Follow-ups: none new.

### Scope self-check
- Only slice B files and the two requested review fixes. Not committed.

## Rework 1

Fixes (review "Attempt 1 — slice B"):
- `src/server/points/missions-api.db.test.ts`: the "points off" test now also calls `decideClaims` (in `rs`, expects 409 `points_off`) and asserts `points_ledger` stays empty. Required because review blocker 1.
- `src/server/points/missions.ts`: the claim select now returns `mb.sub`; `own_claim` also fires when the claimant's sub equals `ctx.sub` (sub is never returned). Required because a super-admin has a null member id.
- `src/server/points/missions-api.db.test.ts`: new test, a super-admin whose sub owns an active member row with a pending claim gets `own_claim` and no ledger row.

Checks (DATABASE_URL set): test:db exit 0; format, format:check, typecheck, check:layers, test, build all exit 0.

Out-of-plan files: none. Follow-ups: none. Nits not addressed (out of scope).
