# SIM-102.1: Web Push for chat mentions: subscriptions, VAPID config and sending

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-101 |
| Needs Ming | M-121 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | claude@2026-12-02T15:38:21Z |
| PR | — |

> Split from SIM-102 (D106). Server half of the mention push. Release needs M-123 (VAPID keys, outbound push hosts).

## Goal
The server stores each member's browser push subscriptions and sends a Web Push to every subscription of a member who is mentioned in a room chat message.

## Scope reference
PRE-08 Room chat; D105 (real Web Push for a chat mention; amends §9 Non-goals and PRE-08), D106 (split and defaults). Split of SIM-102 (2026-12-02 brainstorm).

## Scope
- Forward-only migration: `push_subscriptions` (org_id, member, endpoint unique, keys p256dh/auth, user agent label, created_at, last_success_at), org-scoped (R6).
- API: subscribe (upsert by endpoint for the caller's member) and unsubscribe; a public-key endpoint (or env exposed to the client) for the VAPID public key.
- VAPID public key, private key and subject from env via server config (R3; names in `.env.example`, no values). Push is off (no send, subscribe returns a domain refusal) when the keys are missing.
- After a chat post with mentions commits, send one push per subscription of each mentioned member (never the author), with the `web-push` library (D105). Payload: org, room id and name, sender display name, first ~80 characters, message id.
- Cleanup: delete a subscription on 404/410 from the push service; delete a member's subscriptions on deactivation and member removal.

## Out of scope
- Service worker, opt-in UI, notification click handling, manifest (SIM-102.2). Push for any other event.

## Acceptance criteria
- [ ] Migration adds `push_subscriptions` with `org_id`, a unique endpoint and an index by (org_id, member); `pnpm schema:check` and `pnpm test:db` cover it.
- [ ] Subscribe stores or updates the caller's subscription; unsubscribe deletes it; another member's or org's subscription cannot be read or changed (R6).
- [ ] A post mentioning members sends one push per subscription of each mentioned member, after commit; the author and unmentioned members get none; a push failure never fails or delays the post response beyond a short bound.
- [ ] A 404/410 from the push service deletes that subscription; deactivating a member deletes theirs.
- [ ] Payloads never carry another org's data; the private key never reaches a client bundle or logs; env names are in `.env.example` without values.
- [ ] With VAPID env unset the app runs, nothing is sent and subscribe answers a 409/422 domain refusal (not 401/403, R7).

## Technical notes
- High paths: `db/migrations/**`, `.env.example`, server config. Add `web-push` (approved stack addition, D105).
- Sending happens after the post transaction commits (R7: no side effect before the auth wrapper decides). Fire-and-forget with a bounded timeout and logging without payload or endpoint secrets.
- Whether to also skip members who have the room's chat visible is done client-side in SIM-102.2 (service worker), so the server always sends.
- Retention (D106): until unsubscribed, expired (404/410) or member deactivated/removed.

## Test plan
- Unit: payload builder (truncation, no foreign org data), env parsing (keys missing → disabled), recipient selection (author excluded, duplicates collapsed).
- DB: subscribe/upsert/unsubscribe scoping, cleanup on 410 and on deactivation.
- Manual: with real VAPID keys locally, a mention reaches a subscribed Chrome profile.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
- Plan approved (2026-12-02), Ming: "Duyệt" — plan and Assumptions A1–A11 as written.
- 2026-12-02 Ming: "SIM-102 chọn Web Push thật" (D105), approving the `web-push` dependency and a service worker.
- 2026-12-02 Ming: "ok ghi ticket" — split into SIM-102.1 / SIM-102.2 and the defaults (suppress when the room's chat is visible; opt-in in My Portal → Profile plus a one-time chat hint; subscriptions kept until unsubscribed, expired or the member is deactivated) accepted (D106).

## Handoff
- 2026-12-02 — claude — BACKLOG; split from SIM-102 (D106); waits for SIM-101.

### 2026-12-02 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 default 36k, api-platform-engineer×1 default 36k, planner×1 default; about 72k + planner, in/out split not reported).
- Done: consults saved; plan.md READY (High tier: migration `20261202160000_push_subscriptions.sql`, `.env.example`, `src/server/push/config.ts`, `src/server/identity/sync.ts`, possibly `next.config.ts`).
- In progress / next: Ming approves the plan (M-125), then implement; release still needs M-123.
- Gotchas: consultants disagreed; the planner's choices are Assumptions A1–A5 (global endpoint unique key, no cascade, cap 10 replacing the oldest, `after()` sender with deadlines, https + M-123 host allow-list).
