# SIM-093: Notifications: table, API and seat events (in-app notification centre, part 1)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | architecture, db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-112 (done), M-131 (done), M-133 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/232 |

## Goal
Members get an in-app notification when their seat request is decided or their seat is changed by someone else,
stored per org and member and readable through the API.

## Scope reference
- `docs/spec-v1.md` NTF-01 (D118); §4 Notification; §9 Non-goals (amended).
- D93 (SSE signal), D105 (push stays chat-mentions only), R6, R7, R2.

## Scope
- Forward-only migration: notifications table (org, member, kind, entity ref, short payload, read at, created at),
  org-scoped (R6).
- Written in the same transaction as the domain change: seat request approved/rejected (to the requester); seat
  assigned, moved or released by someone else (to that member), including releases and rejected requests caused by
  room disable, forced room delete and member deactivation (D125). No notification for the actor's own action.
- API: list my notifications (newest first, paginated), unread count, mark one / all read.
- Retention 30 days: rows older than 30 days are deleted on write (no cron, like room chat retention).
- Emits the existing SSE room/member signal (D93) so clients can refresh.

## Out of scope
- The bell UI (SIM-093.2); device and Manager+ pending-work events (SIM-093.3); email, push, preferences, digests.

## Acceptance criteria
- [ ] Deciding a seat request creates one notification for the requester in the same transaction.
- [ ] Assigning, moving or releasing a member's seat by someone else creates one notification for that member; the
      member's own action creates none.
- [ ] A member reads only their own notifications in the token's org; unread count and mark-read work.
- [ ] Rows older than 30 days are removed on write; auth refusals only from the auth wrapper (R7).

## Technical notes
- OQ-92 answered (D125): room disable (ROO-03), forced room delete and member-deactivation releases notify too.
- High path: `db/migrations/**` → plan approval. Split from the original L idea ticket (D118).

## Test plan
- Unit: kinds and payload builders, retention cutoff (UTC vs UTC+7 day boundaries), handler role/org checks.
- DB: `pnpm test:db` for writes in the same transaction and org scoping.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
- Plan approved (2026-12-03). Ming: "duyệt plan SIM-093, tách SIM-093.4" — slice 2 (member SSE stream) is SIM-093.4.
- 2026-12-03 Ming (M-131, OQ-92): "có" — room disable, forced room delete and member deactivation notify (D125).
- 2026-12-03 Ming (M-112, idea round SIM-093–099): build the in-app notification centre, P2; events: seat request decided, seat changed by someone else, devices (transfer/return/extension), Manager+ pending work; keep 30 days.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 6 (software-architect×1 61k, database-optimizer×1 50k, planner×1 126k, implementer×1 129k, reviewer×1 75k, security-auditor×1 61k; default models)
- Done: slice 1 shipped in PR #232 (migration `notifications`, `writeNotifications` in 6 seat-change paths, 4 `/api/me/notifications` routes, unit + DB tests). Review PASS on attempt 1; security review no 🔴.
- In progress / next: Ming reviews and merges PR #232; then SIM-093.4 (member SSE stream), SIM-093.2 (UI), SIM-093.3 (device + Manager kinds).
- Gotchas: cursor validator accepts impossible dates (500 instead of 400, 🟡 follow-up); no FK from `member_id` by design; `pg_notify` on `simap_member_events` has no listener until SIM-093.4; test:db needs a superuser role locally for `disable.db.test.ts`.
### 2026-12-03 — claude — BLOCKED
- Agent calls: 3 (software-architect×1 61k, database-optimizer×1 50k, planner×1 126k; default models)
- Done: consult (architecture, db); plan.md READY for slice 1 (migration `notifications`, write helper, 6 write paths, 4 `/api/me/notifications` routes, tests).
- In progress / next: Ming approves the plan (M-133), then IMPLEMENT. Planner proposes SIM-093.4 for the member SSE stream (`GET /api/me/events`); board change on main if accepted; SIM-093.2 would then depend on it or start with polling.
- Gotchas: plan drops the `member_id` → members FK (deadlock with `deactivateLocked`), unlike chat/push tables; all D118 kinds are put in the check now (SIM-093.3 has no migration); assumptions A1 (kind names) and A5 (non-forced room delete notifies dropped requesters) need Ming's eye.
- 2026-12-03 — claude — BACKLOG; M-112 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-112.
