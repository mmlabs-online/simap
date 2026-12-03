# SIM-102.2: Web Push for chat mentions: service worker, opt-in and click to open the room

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-102.1 |
| Needs Ming | M-121 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/226 |

> Split from SIM-102 (D106). Client half of the mention push.

## Goal
A member turns on push notifications for this browser, receives a notification when mentioned in room chat even with simap closed, and clicking it opens that room's chat.

## Scope reference
PRE-08 Room chat; D105 (real Web Push for a chat mention; amends §9 Non-goals and PRE-08), D106 (split and defaults). Split of SIM-102 (2026-12-02 brainstorm).

## Scope
- A service worker served from the app origin (e.g. `public/sw.js`): `push` shows the notification, `notificationclick` focuses an open simap tab or opens one on the check-in view with that room's Chat tab.
- Suppress (D106): if a visible simap tab already shows that room's chat, the worker does not show the notification.
- Opt-in (D106): a "Push notifications" control in My Portal → Profile (on/off for this browser, current permission state) plus a one-time hint in the chat panel; turning off unsubscribes.
- CSP: `worker-src 'self'` (and anything else the worker needs) in the security headers.
- iOS/iPadOS: a web app manifest and icons so the site can be added to the Home Screen; the opt-in explains that iOS needs this.

## Out of scope
- Server storage and sending (SIM-102.1). Offline mode or caching in the service worker (non-goal §9). Per-room mute.

## Acceptance criteria
- [ ] The Profile control turns push on (asks the browser permission, subscribes via SIM-102.1) and off (unsubscribes); a denied or unsupported browser shows a clear state and the app keeps working.
- [ ] A mention push shows the room name, sender and message start; clicking it opens or focuses simap on that room's Chat tab.
- [ ] No notification is shown when a visible simap tab already shows that room's chat.
- [ ] The one-time chat hint appears once per browser and can be dismissed.
- [ ] CSP allows the worker; existing header tests are updated; the service worker does no caching of app or API responses.
- [ ] A manifest with icons is served; on iOS the opt-in explains adding simap to the Home Screen.

## Technical notes
- High paths: security headers/CSP and any `next.config.*` change.
- The worker keeps no token; the org and room come from the payload; opening the room still goes through normal sign-in.
- UI copy in `src/ui/copy/`.

## Test plan
- Unit: notification payload → title/body/URL mapping, suppress decision from client list, opt-in state machine (unsupported, default, granted, denied).
- Manual: Chrome, Firefox, Edge desktop; Android Chrome; iOS Home Screen app.

## Notes / answers from Ming
- 2026-12-02 Ming: "SIM-102 chọn Web Push thật" (D105), approving the `web-push` dependency and a service worker.
- 2026-12-02 Ming: "ok ghi ticket" — split into SIM-102.1 / SIM-102.2 and the defaults (suppress when the room's chat is visible; opt-in in My Portal → Profile plus a one-time chat hint; subscriptions kept until unsubscribed, expired or the member is deactivated) accepted (D106).

- 2026-12-03 Ming: "Duyệt plan SIM-102.2, chạy tiếp" — Plan approved (plan.md slice 1: AC1, AC2, AC5, AC6; split, `?roomId=` room-code fix and Assumptions accepted; slice 2 AC3 + AC4 as a new ticket).

## Handoff
- 2026-12-02 — claude — BACKLOG; split from SIM-102 (D106); waits for SIM-102.1.

### 2026-12-03 — claude — BLOCKED
- Agent calls: 3, tokens ~203k total (frontend-developer×1 consult 44k, ux-architect×1 consult 57k, planner×1 102k; default models)
- Done: board sync (SIM-102.1 MERGED via #223); consult notes saved; plan.md written (Status READY, slice 1 of 2: AC1, AC2, AC5, AC6).
- In progress / next: Ming approves the plan (M-128); then implement slice 1. Slice 2 (AC3 suppress, AC4 chat hint) proposed as a new ticket (e.g. SIM-102.3).
- Gotchas: push payload has roomId but no room code → plan opens `/checkin?roomId=<uuid>` and the page maps it to `?room=<code>` (no change to SIM-102.1). `'strict-dynamic'` means `worker-src 'self'` must be explicit. Real-browser tests need the VAPID keys (M-123).

### 2026-12-03 — claude — DONE
- Agent calls: 4 this run, ~324k tokens (implementer×1 default 99k, reviewer×1 default 64k, security-ai-generated-code-auditor×1 default 61k; earlier run: consult×2 101k, planner×1 102k)
- Done: Ming approved the plan (M-128, renumbered from M-126 on rebase). Slice 1 implemented (AC1, AC2, AC5, AC6), review PASS on attempt 1, security review had no blockers. PR https://github.com/mmlabs-online/simap/pull/226.
- In progress / next: Ming merges the PR, then does the real-device checks (needs the VAPID keys, M-123). Create the slice 2 ticket (AC3 suppress, AC4 chat hint).
- Gotchas: three 🟡 follow-ups are in the PR: network error in `enablePush` leaves a local subscription; sign-out on a shared browser does not unsubscribe; resync reassigns the subscription to the next member.
