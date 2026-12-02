# SIM-102: Push notification when someone mentions you in room chat

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | L |
| Areas | architecture, db, api, ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-101 |
| Needs Ming | M-121 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> Recorded from the 2026-12-02 brainstorm session. Approach decided by Ming (M-121, D105): real Web Push. Waits for
> SIM-101 (mentions, M-120 open). Size L: split proposed (SIM-102.1 server, SIM-102.2 client), pending Ming.

## Goal
When a member is mentioned (@name) in a room chat, they get a browser push notification even if simap is not open; clicking it opens that room's chat.

## Scope reference
Requested by Ming in the 2026-12-02 brainstorm. D105 amends §9 Non-goals and PRE-08 with this single exception (push on chat mention only).

## Scope
- Web Push: a service worker, a 'Turn on notifications' opt-in per browser, push subscriptions stored per member, VAPID keys from env (R3).
- On a post with mentions, the server sends a push to each mentioned member's subscriptions (not to the author).
- Notification shows room name, sender and the first ~80 characters; click opens the check-in view on that room's Chat tab.

## Out of scope
- Push for any other event (seat requests: see SIM-093), email, per-room mute settings (unless Ming wants them), native apps.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] A member can turn push on and off per browser; refusing the browser permission leaves the app working.
- [ ] A mention sends one push per subscription of the mentioned member within a few seconds; no push to the author or to members not mentioned.
- [ ] Push payloads never include data of another org (R6); subscriptions are deleted when the member is deactivated or the endpoint returns 404/410.
- [ ] Clicking the notification opens the right room's chat.
- [ ] VAPID keys come from env, names listed in `.env.example` without values (R3).

## Technical notes
- Decided (D105): real Web Push. Approved stack addition: the `web-push` library (server) and a service worker
  (`public/sw.js` or similar). VAPID public/private keys and the subject come from env (R3; names in `.env.example`,
  no values; the public key may reach the client, the private key never). `.env.example`, CSP (`worker-src 'self'`,
  `src/lib/security/headers.ts`) and server config are High paths.
- Production must reach the browser push services over HTTPS (e.g. fcm.googleapis.com, updates.push.services.mozilla.com,
  web.push.apple.com, *.notify.windows.com): see M-123.
- iOS/iPadOS deliver Web Push only to a site added to the Home Screen (16.4+): needs a web app manifest and icons;
  the opt-in UI explains this on iOS.
- Send after the chat post commits (no side effect inside the auth wrapper's 401/403 path, R7); a failed push never
  fails the post. Delete subscriptions on 404/410 from the push service and when the member is deactivated.
- Open (plan choices, defaults proposed): (a) suppress the notification when a visible simap tab already shows that
  room's chat (service worker checks its clients) — default yes; (b) where the opt-in lives — default My Portal →
  Profile plus a one-time hint in the chat panel; (c) subscription retention — until unsubscribed, expired or the
  member is deactivated.
- Proposed split: SIM-102.1 server (migration for `push_subscriptions` org-scoped per member and endpoint, subscribe
  and unsubscribe API, VAPID config, send on mention, cleanup); SIM-102.2 client (service worker, opt-in UI, click
  opens the room's Chat tab, manifest and icons for iOS).

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-02 Ming: "SIM-102 chọn Web Push thật" (D105). Includes approving the `web-push` dependency and a service worker.

## Handoff
- 2026-12-02 — claude — BACKLOG; M-121 answered (D105), spec §9/PRE-08 amended; split SIM-102.1/.2 proposed; waits for SIM-101.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-121.
