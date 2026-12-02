# SIM-102: Push notification when someone mentions you in room chat

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | L |
| Areas | architecture, db, api, ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-101 |
| Needs Ming | M-121 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope and the open questions (M-121),
> the spec is amended where needed, then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
When a member is mentioned (@name) in a room chat, they get a browser push notification even if simap is not open; clicking it opens that room's chat.

## Scope reference
Requested by Ming in the 2026-12-02 brainstorm. Conflicts with spec §9 Non-goals (notifications: email, push, in-app) and PRE-08 'No notifications outside the view'. Needs a spec amendment and Ming's decision.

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
- Open: (1) real Web Push (works when the tab is closed; needs a service worker, VAPID secrets, the `web-push` library = stack change, and push service hosts allowed from production) vs a lighter in-tab browser Notification only while simap is open; (2) skip the push when the member is already looking at that room; (3) iOS needs the app installed to the home screen (PWA manifest). CSP (SIM-027) must allow the service worker. Size L: split before /run (e.g. .1 subscriptions + send, .2 service worker + opt-in UI).

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-121.
