# SIM-093: Notifications: table, API and seat events (in-app notification centre, part 1)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | M |
| Areas | architecture, db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-112 (done), M-131 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | claude@2026-12-03T03:15:58Z |
| PR | — |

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
- 2026-12-03 Ming (M-131, OQ-92): "có" — room disable, forced room delete and member deactivation notify (D125).
- 2026-12-03 Ming (M-112, idea round SIM-093–099): build the in-app notification centre, P2; events: seat request decided, seat changed by someone else, devices (transfer/return/extension), Manager+ pending work; keep 30 days.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-112 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-112.
