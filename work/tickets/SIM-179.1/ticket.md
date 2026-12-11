# SIM-179.1: Announcements routes and the `/api/me` announcement field

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-179 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/405 |

## Goal
Expose the SIM-179 announcements server module over HTTP so the shell banner (SIM-180) and the Admin page (SIM-181)
can publish, withdraw, list, read and close announcements.

## Scope reference
- `docs/spec-v1.md` NTF-02; D176. Split from SIM-179 (Ming, 2026-12-09: "duyệt plan SIM-179, đồng ý tách 179.1").
- The HTTP contract is fixed in `work/tickets/SIM-179/plan.md` → *API contract* and *Split proposal*.
- CLAUDE.md R6, R7; D168.

## Scope
- `src/app/api/announcements/route.ts`: POST publish (admin), GET history (admin, paginated).
- `src/app/api/announcements/[id]/withdraw/route.ts` (admin), `src/app/api/announcements/[id]/close/route.ts` (user tier, 204).
- `src/app/api/me/route.ts`: best-effort `announcement` field (current announcement with `closed` flag, or `null`) on
  both GET branches (member and D86 grant) and PATCH.
- Route tests (`src/app/api/announcements/announcements-routes.test.ts`, `src/app/api/me/route.test.ts`).

## Out of scope
- Schema and server module (SIM-179); UI (SIM-180, SIM-181).

## Acceptance criteria
- [ ] Publish, withdraw and history are Admin only (D86 grant included); a Manager or User gets 403 from the auth
      wrapper and the server function is never called (R7).
- [ ] Close works for every tier, including the D86 grant with no member row, keyed by the token's `sub`; answers 204.
- [ ] Error mapping follows the plan's API contract: 400 `invalid_request`, 422 per field, 404 `not_found` (bad or
      cross-org id), 409 `not_current` / `not_allowed`; 201 on a fresh publish, 200 on a replay.
- [ ] `GET /api/me` includes `announcement` (`null` when none); a read failure never fails `/api/me`.
- [ ] Member-facing DTO carries no sender or counts; history carries closed counts and no closer names.

## Technical notes
- Copy `src/app/api/points/grants/route.ts` and `src/app/api/points/points-routes.test.ts` patterns.
- `src/app/api/routes-guarded.test.ts` covers the wrapper on new routes.
- From SIM-179 review (PR #389): check `[id]` with `isCanonicalUuid` and answer 404 before calling the service
  (`withdrawAnnouncement` compares ids with `!==`); pass only the `withAuth`-verified `ctx.sub` and `OrgScope`.
- From SIM-179 security review (🟡): `src/lib/validate/announcement.ts` accepts `\p{Cf}` (bidi overrides, zero-width);
  refuse them as `src/lib/validate/chat.ts:82` does, with tests.

## Test plan
- Unit/route: tier checks, mappings, `/api/me` field in both branches and on failure.
- Manual: publish as Admin, read `/api/me` as User, close, publish again.

## Notes / answers from Ming
- Plan approved (2026-12-10, batch 2026-12-10-3); questions answered with the plan defaults.
- Merge approved (2026-12-10, batch 2026-12-10-3)

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 6, tokens ~347k (api-platform-engineer×1 opus 58k, planner×1 opus 77k, implementer×1 opus 56k, reviewer×1 opus 50k, security-ai-generated-code-auditor×1 opus 50k, plus SIM-180/181 cross-input messages)
- Done: routes, /api/me field (3 states), Cf refusal, 4 error codes; review PASS attempt 1, no security blockers. PR #405.
- In progress / next: batch merge rule (Medium, merge approved) after CI.
- Gotchas: absent `announcement` key = read failed; SIM-180 must keep previous state.

