Status: READY

# Plan — SIM-097: Only Admins can deactivate or reactivate an Admin

## Scope summary
- `docs/spec-v1.md` MEM-01 (lines 569-570): "Only an Admin deactivates or reactivates a member whose tier is Admin; a Manager is refused with 409/422 `not_allowed` before any write (R7) and the UI hides the action for them (D122, answers M-23)."
- `work/decisions.md` D122: "Only an Admin can deactivate or reactivate a member whose tier is Admin; a Manager gets 409/422 `not_allowed` before any write (R7) and the UI hides the action."
- CLAUDE.md R6 / D127 (spec line 90-91): `members.tier` is "used only to choose who receives Manager+ notifications (NTF-01) and never to authorize". So the server check must NOT read `members.tier`.
- Ticket out of scope: last-Admin protection, recovery runbook.

Where the target's Admin-ness comes from (R6): simap stores no per-member roles except the D127 snapshot. The only authoritative per-member source in the code is the Identity org members read (`readAllOrgMembers`, `src/server/identity/org-members.ts:44`), whose `org_roles` are mapped by `tierFromOrgRoles` (`src/lib/auth/tier.ts:17`). The server check uses that live read, only when the actor is not an Admin (an Admin is allowed anyway, so no extra Identity call for Admins). The actor's own tier is `ctx.tier` from the verified token (`src/server/http/with-auth.ts:82`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A Manager deactivating or reactivating an Admin gets `not_allowed` and nothing changes. | Route tests `deactivate/route.test.ts` and `reactivate/route.test.ts`: Manager + Identity read says target is `simap:admin` → 409 `not_allowed`, `deactivateMember` / `reactivateMember` mock never called. Unit test `admin-guard.test.ts` covers the decision. |
| 2 | An Admin can still deactivate and reactivate Admins and everyone else. | Same route tests: Admin actor → Identity read NOT called, domain function called, 200. Manager on a Manager/User target → 200. |
| 3 | The Members page does not offer the action to Managers on Admin rows. | `MembersView.test.tsx`: viewer Manager (`canChangeAdmins=false`), row with `isAdmin: true` → no Deactivate / Reactivate button, Edit still shown; viewer Admin → buttons shown; non-Admin row → shown. |

Fail-closed cases (tested, from R6/R7): Manager actor and Identity read fails → 502 `identity_unavailable` (before any write); credential unset (sync off) → 409 `not_allowed`; target id unknown → 404 `not_found`.

## Ming verification after merge
- Manual (ticket Test plan): on the Members page signed in as a Manager, an Admin row shows no Deactivate/Reactivate; signed in as an Admin it does. Also confirm the org has `SIMAP_ORG_MEMBERS_*` credential configured in the hosted env (same one as member sync), otherwise Managers cannot deactivate anyone (see Assumptions).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/members/admin-guard.ts` (new) | Pure `decideAdminTarget({ actorTier, targetSub, upstream })` → `allow` / `refuse` (target Admin and actor not Admin). Uses `tierFromOrgRoles` results (`UpstreamMember.tier`). | Pure logic first (rule 6). | No |
| `src/lib/members/admin-guard.test.ts` (new) | Unit tests for the decision. | R5. | No |
| `src/server/members/admin-guard.ts` (new, `import "server-only"`) | `guardAdminTarget(pool, scope, actor, id, deps)`: Admin actor → ok without any read; else load target `sub` (`select sub from members where org_id=$1 and id=$2`, via `orgQuery`), `readAllOrgMembers`, apply the pure decision. Returns ok or `{status, code}` (404 `not_found`, 409 `not_allowed`, 502 `identity_unavailable`). Never reads `members.tier`. | R6, R7: check runs before any write; shared by both routes. | No |
| `src/server/members/admin-guard.test.ts` (new) | Server unit tests with a fake pool and fake `fetchFn`/reader. | R5. | No |
| `src/app/api/members/[id]/deactivate/route.ts` | After body validation and pool check, before `deactivateMember`: call `guardAdminTarget`; refuse with `apiError`. Read identity config like `sync/route.ts:18` (extract a small shared helper in `admin-guard.ts` rather than duplicating). | AC1, AC2. | No |
| `src/app/api/members/[id]/reactivate/route.ts` | Same guard before `reactivateMember`. | AC1, AC2. | No |
| `src/app/api/members/[id]/deactivate/route.test.ts`, `src/app/api/members/[id]/reactivate/route.test.ts` (new, or extend `src/app/api/members/route.test.ts` if it already hosts member route mocks; implementer to follow the existing mock pattern) | Route tests per AC1/AC2. | R5. | No |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | None expected: `not_allowed` and `identity_unavailable` already exist (`error.ts:20`, `ui/copy/api.ts:26`). Verify only. | — | No |
| `src/lib/members/types.ts` | Add `isAdmin: boolean` to `MemberDto` (UI display hint only, see Assumptions). | AC3. | No |
| `src/server/members/manage.ts` | `memberSelect`/`toDto`: add `m.tier = 'admin'` as `is_admin` (coalesce false). Display hint only; not used for any authorization. | AC3. | No |
| `src/ui/members/MembersView.tsx` (lines ~233-263), `src/ui/members/MembersPage.tsx` (line ~28) | New prop `canChangeAdmins` (= session tier is admin); hide Deactivate/Reactivate when `m.isAdmin && !canChangeAdmins`. | AC3. | No |
| `src/ui/members/MembersView.test.tsx`, existing members tests that build a `MemberDto` fixture | Add `isAdmin` to fixtures; new cases for AC3. | R5. | No |
| `docs/spec-v1.md` (MEM-01 / §2 *Member* note) | Optional one-line clarification that `tier` snapshot also drives a UI hint, authorization uses the live Identity read. Only if Ming agrees to Assumption 1. | Keep spec and code consistent. | No |

No planned file matches a High path in `.claude/loop.config.md`. (`src/server/http/**`, `src/server/identity/**`, `**/auth*`, `**/config.*` are not touched.) Area `security` still triggers the `security-ai-generated-code-auditor` review because `src/server/` changes.

## Data model / migration
None. (`members.tier` already exists from SIM-093.6; no schema change. No `.sql` file touched.)

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/members/{id}/deactivate` | unchanged `{ release }` | unchanged `MemberDto` (now with `isAdmin`) | existing + 409 `not_allowed` (Manager on Admin target, or Admin status not verifiable because the credential is unset), 502 `identity_unavailable` (Manager, Identity read failed) | Manager+; target Admin needs Admin |
| POST | `/api/members/{id}/reactivate` | none | unchanged `MemberDto` | same additions | same |
| GET | `/api/members`, `/api/members/{id}` | unchanged | `MemberDto.isAdmin` added | unchanged | unchanged |

All new refusals are domain codes (409/502) emitted in the handler before any write (R7); 401/403 still only come from `withAuth`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/members/admin-guard.test.ts` › Manager + Admin target → refuse | AC1 |
| › Admin actor + Admin target → allow | AC2 |
| › Manager + Manager/User/unknown-sub (left org, not in list) target → allow | AC2 |
| › target tier `null` (no simap role) → allow | edge |
| `src/server/members/admin-guard.test.ts` › Admin actor makes no Identity call and no query | AC2, cost |
| › Manager, target Admin per Identity `org_roles` → 409 `not_allowed`; `members.tier = 'admin'` in the DB row but Identity says manager → allowed (proves tier snapshot is ignored) | AC1, R6/D127 |
| › Manager, Identity read fails/rate-limited → 502 `identity_unavailable` | fail closed |
| › Manager, credential unset → 409 `not_allowed` | fail closed |
| › Manager, unknown target id → 404 `not_found` | edge |
| `deactivate/route.test.ts` › Manager→Admin target refused, `deactivateMember` not called; Admin→Admin ok; Manager→User ok | AC1, AC2 |
| `reactivate/route.test.ts` › same three cases | AC1, AC2 |
| `src/ui/members/MembersView.test.tsx` › Manager sees no Deactivate/Reactivate on an Admin row (deactivated and active), still sees Edit; Admin sees both; Manager sees both on non-Admin rows | AC3 |
| `src/server/members/manage.db.test.ts` (CI only) › `isAdmin` on list/detail follows the `tier` snapshot | AC3 hint |

## Approach
1. Pure decision in `src/lib/members/admin-guard.ts` and its tests (rule 6).
2. `src/server/members/admin-guard.ts`: skip entirely when `ctx.tier === "admin"` (covers the D86 super-admin grant, which is Admin in the token's org only). Otherwise load target `sub` scoped by `org_id` (R6), call `readAllOrgMembers` with the same issuer/credential config as the sync route, find the target by `sub`, compare `tier === "admin"` from `org_roles`. Do the HTTP read outside any DB transaction (no locks held during network I/O). No logging of credential or URL (reuse `readAllOrgMembers` which already guarantees this).
3. Call the guard in both routes before the domain function, so refusal precedes every write (R7). The domain functions in `manage.ts` stay unchanged. Do NOT put the check inside `deactivateLocked`, because `requestMemberRemoval` (Admin-only route) reuses it.
4. DTO hint + UI hiding (AC3), copy unchanged (no new text; a Manager never sees the button). If the 409 still surfaces (stale list), the existing `not_allowed` copy "This action is not allowed." applies (`src/ui/copy/api.ts:26`).
5. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (guard in `src/server`, called only from `src/app/api`; pure part in `src/lib`; UI imports only types from `@/lib`), R3 (reuse existing env names; no new env), R6 (target role from Identity `org_roles`, never `members.tier`), R7 (refusal before any write, domain codes only), R5 (tests above).

## Specialist input used
None (fast lane, no consult files).

## Assumptions
1. UI hint uses the `members.tier` snapshot via `MemberDto.isAdmin`. This is a display hint to hide a button, not authorization (the server enforces from the live Identity read). It slightly widens D127's wording ("used only to choose recipients"), so the reviewer should check that nothing authorizes from it; if Ming objects, the fallback is to show the button to Managers and rely on the 409 (fails AC3), or to add an Identity read per list load (up to 50 pages, too costly). A stale snapshot only affects whether the button is shown; the server decides.
2. Fail closed when the Identity credential is unset (sync off): a Manager cannot be verified, so Manager deactivate/reactivate returns `not_allowed` in such orgs; Admins are unaffected. Proposed default; flag to Ming in the PR.
3. Cost: a Manager's deactivate/reactivate triggers one full Identity members read (up to 50 sequential pages, 60 s deadline). Acceptable because these actions are rare; no caching added (avoids a stale-role authorization source).
4. Race: if the target is promoted to Admin between the check and the write, the write proceeds; accepted (the role change itself happens in the Identity portal, outside simap).
5. Super-admin or portal-only Admins that have no simap member row cannot be targets (404 `not_found`); a target absent from the Identity list (left the org) is treated as non-Admin.
6. Hotspots: `src/server/members/manage.ts`, `src/lib/members/types.ts`, `MembersView.tsx`, `MembersPage.tsx` and the `MemberDto` fixtures are shared with other tickets; no other ticket was checked as IN_PROGRESS/REVIEW here, the orchestrator should expect a rebase if one touches them.
7. Size S: roughly 250-350 changed lines including tests, one cycle.

## Blocking questions
None.

## Split proposal
None.
