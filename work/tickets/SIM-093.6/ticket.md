# SIM-093.6: Notifications: Manager+ work waiting (members.tier snapshot, D126/D127)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-093.3 |
| Needs Ming | M-135 (done), M-136 (done) |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/245 |

## Goal
Every Manager and Admin of the org hears about work waiting for them: a new seat request, a device return or a device
extension (D126).

## Scope reference
- `docs/spec-v1.md` NTF-01; D118, D126, D127 (role snapshot), D7, R6, R2.
- Split from SIM-093.3 (its plan.md slice 2; Ming 2026-12-03: "A, tách SIM-093.6").

## Scope
- Expand-only migration: nullable `members.tier` (`user`/`manager`/`admin`) (+ schema-check section).
- Stamp it from the member's own verified token on `GET /api/me` (members only; not the D86 grant).
- Parse `org_roles` in the Identity members read (USR-29) and refresh `tier` on member sync.
- Recipient helper: active, same-org Manager+ members (not left, not pending removal), read-only query in the
  writing transaction; the actor is dropped by `writeNotifications`.
- Wire `work_seat_request` (`createRequest`, only on a new insert), `work_device_return` (`startReturn`),
  `work_device_extension` (`startExtension`).
- Spec §2 *Member* / §4 and R6 wording amended per D127.

## Out of scope
- Using `tier` for any authorization; backfill; retracting work rows when the request is cancelled or decided.

## Acceptance criteria
- [ ] A new seat request, return or extension creates one notification per active Manager and Admin of the org
      (D126), never for the actor, a User, or a deactivated / left / removal-requested member.
- [ ] A re-sent duplicate seat request creates no second set; another org is untouched; rows follow 30-day retention.
- [ ] `members.tier` is stamped on `/api/me` and refreshed on member sync; it is never read for authorization.
- [ ] The migration is expand-only; `pnpm schema:check` covers it.

## Test plan
- Unit: `org_roles` → tier parsing; recipient selection.
- DB: `pnpm test:db` fan-out, filters, duplicate request, rollback, stamp and sync refresh.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
- Plan approved (2026-12-03). Ming: "duyệt plan SIM-093.6, ok R6" — the proposed CLAUDE.md R6 sentence is approved.
- 2026-12-03 Ming (M-135): "A, tách SIM-093.6" (D127).

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 6 (database-optimizer×1 46k, api-platform-engineer×1 60k, planner×1 118k, implementer×1 101k, reviewer×1 70k, security-auditor×1 62k; default models)
- Done: members.tier snapshot (migration, /api/me stamp, sync refresh), managerRecipientIds, fan-out in createRequest/startReturn/startExtension, tier-usage guard, spec + CLAUDE.md R6 (approved). Review PASS attempt 1; security no 🔴/🟡; test:db 519/519 ×3. PR #245.
- In progress / next: Ming merges PR #245, runs migrate before the image, presses Sync now once, does the bell check.
- Gotchas: no backfill; possible manage.db.test.ts flake (not reproduced); sync `for update` lacks `order by id` (pre-existing).
### 2026-12-03 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 46k, api-platform-engineer×1 60k, planner×1; default models)
- Done: consult (db, api); plan.md READY: migration `members.tier` (nullable text + named check, no index, no backfill), best-effort stamp on GET /api/me, sync refresh from `org_roles` (disabled → null; missing/malformed → unchanged; silent), `managerRecipientIds` (no locks), wiring in createRequest/startReturn/startExtension, tier-usage source-scan test, spec §2/§4/NTF-01 + changelog.
- In progress / next: Ming approves the plan (M-136), incl. the proposed CLAUDE.md R6 sentence; then IMPLEMENT.
- Gotchas: High tier (db/migrations, src/server/identity/sync.ts). After merge Ming presses Sync now once (no backfill).
- 2026-12-03 — claude — BACKLOG; split from SIM-093.3 (slice 2). The SIM-093.3 plan.md already sketches its files,
  migration SQL and tests.
