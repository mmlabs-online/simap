# SIM-232: Bulk cookie grant API for Admins (PTS-15)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, db, security |
| Gate | none |
| Depends on | SIM-231 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/510 |

## Goal
An Admin can grant one amount with one reason to many members (selected ids or every active member) in one request,
with per-member skip reasons, so an org-wide gift is one action.

## Scope reference
- `docs/spec-v1.md` PTS-15 (Who, Selecting, One amount one reason, Skip invalid members, Writes, Tests); PTS-01,
  PTS-03, NTF-01, SYS-02, SYS-03; OQ-291, OQ-292, OQ-293 (accepted 2026-12-17).
- `work/decisions.md` D217, D168 (request ids), D86 (super-admin), R6, R7.

## Scope
- New Admin-only endpoint (e.g. `POST /api/points/grants/bulk`) taking `memberIds[]` (1–1,000) or `all: true`,
  `amount`, `reason`, `requestId`; validator in `src/lib/validate/`.
- Server: shared per-member grant logic with the single grant; `all` resolved on the server to every active member
  except the caller; one transaction; one `grant` ledger row, audit row (meta carries the bulk request id) and NTF-01
  notification per recipient (D217 wording from SIM-231).
- Response: granted count and skipped members (id, reason).

## Out of scope
- Members page UI (SIM-233); different amounts per member; scheduled gifts; bulk reversal; Manager bulk grant;
  cross-org gifts; a new `gift` ledger source (OQ-291: ordinary `grant`, counts as earned).

## Acceptance criteria
- [ ] Only an Admin (incl. D86 super-admin) may call it; Manager/User get 422 `not_allowed`; points off gives 409
      `points_off`; no 401/403 after a side effect (R7).
- [ ] An amount above the Admin per-grant cap is refused as a whole (422 `grant_limit`), nothing written; more than
      1,000 ids is refused (422).
- [ ] Self (`self_grant`; left out silently with `all`), deactivated/removed (`inactive`) and unknown or other-org
      (`not_found`) members are skipped with a reason; every other member is granted. Pending invitations are never
      included.
- [ ] `all: true` grants every active member of the caller's org (other Admins and Managers included) except the caller.
- [ ] Ledger, audit and notification rows are written in one transaction; re-sending the same request id writes
      nothing new and reports those members as granted.
- [ ] Every query is scoped to the token's org (R6).

## Technical notes
- Files: `src/app/api/points/grants/bulk/route.ts` (new), `src/server/points/grants.ts` (extract a shared
  `grantOneLocked`), `src/lib/validate/…`, notification writer (one `writeNotifications` call).
- Patterns: mission bulk decide (`src/server/points/missions.ts`, `skipped[{id,code}]`), DEV-14
  (`src/server/devices/bulk.ts`, 1,000 cap). Idempotency via the (org, member, source, ref) key with `ref = requestId`;
  if an existing row has another actor, skip as `not_allowed`.
- Risks: large `all` batches hold the grantor advisory lock for the whole transaction (only blocks that Admin's other
  grants); keep within the statement timeout with set-based inserts. Audit: one row per recipient (Ming 2026-12-17).
  No migration expected; if one is needed it becomes High (plan approval).

## Test plan
- Unit: validator, recipient filter and skip reasons, cap check, 1,000 limit, idempotent re-send, role refusals.
- DB (`pnpm test:db`): one-transaction write of ledger, audit and notification rows; `all` excludes caller,
  inactive and other-org members.
- Manual: curl as Admin with ids and with `all`, re-send the same request id.

## Notes / answers from Ming
- 2026-12-17: Admin only; select several + Select all; one amount, one reason; audit one row per recipient;
  OQ-291–OQ-293 defaults accepted ("Tạo 3 ticket").

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 6 (api-platform-engineer×1, database-optimizer×1, planner×1, implementer×1, reviewer×1, security-ai-generated-code-auditor×1).
- Done: Admin-only bulk grant POST + preview GET on /api/points/grants/bulk; set-based one-transaction writes; idempotent by requestId. PR #510 stacked on SIM-231 (#508).
- In progress / next: SIM-233 stacked on this branch.
- Gotchas: two security 🟡 (cap before replay; `all` re-send can include new members) left as follow-ups for Ming. `pnpm build` fails in a worktree with a symlinked node_modules; build verified from the main checkout.
- 2026-12-17: stacked PR merged into its base branch; the code reached main via #513.
