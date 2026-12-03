# SIM-102.3: Web Push for chat mentions: suppress when the room's chat is visible, one-time chat hint

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-102.2 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/227 |

> Slice 2 of SIM-102.2 (split approved by Ming with the SIM-102.2 plan, M-128). Covers SIM-102.2 AC3 and AC4.

## Goal
A member who is already reading a room's chat is not interrupted by a push notification for a mention in that room, and a member who has not turned push on learns about it once from the chat panel.

## Scope reference
PRE-08 Room chat; D105 (real Web Push for a chat mention), D106 (suppress when the room's chat is visible; opt-in in My Portal → Profile plus a one-time chat hint). SIM-102.2 ticket AC3 and AC4; design in `work/tickets/SIM-102.2/plan.md` → *Split proposal* (slice 2) and its consult files.

## Scope
- Suppress (D106): in the worker's `push` handler, ask each window client over a `MessageChannel` (short timeout, about 300 ms); the check-in page answers with its shown room id, whether the Chat tab is open, and its visibility. The worker skips the notification only when a client is visible and shows that room's chat; no reply or a timeout means show it.
- One-time chat hint (D106): shown in the chat panel only while push is `off` for this browser (supported, server enabled, permission not denied, not subscribed); a link to My Portal → Profile and a dismiss button, both of which set a per-browser flag in `localStorage`.
- UI copy in `src/ui/copy/push.ts`.

## Out of scope
- Anything already in SIM-102.2 (service worker show/click, Profile opt-in, CSP, manifest, icons). Server storage and sending (SIM-102.1). Per-room mute. Offline mode or caching (§9 non-goal). The SIM-102.2 follow-ups (sign-out unsubscribe, resync reassignment, `pushsubscriptionchange`, badge icon) unless Ming adds them.

## Acceptance criteria
- [ ] No notification is shown when a visible simap tab already shows that room's chat; a hidden tab, another room, another side-panel tab, or no reply within the timeout still shows it.
- [ ] The worker never waits on a client longer than the timeout, and a malformed or missing reply means show.
- [ ] The one-time chat hint appears once per browser while push is off, and can be dismissed; following its link to Profile also dismisses it.
- [ ] The hint never shows when push is on, denied, unsupported or disabled on the server, and the chat keeps working when `localStorage` is unavailable.
- [ ] The service worker still does no caching and has no `fetch` listener (existing guard test stays green).

## Technical notes
- Files (from the SIM-102.2 plan): `public/sw.js` (`push` handler + pure `shouldSuppress`), a `usePushPresence(roomId, chatOpen)` hook used by `src/ui/checkin/CheckinPage.tsx`, a `hint?: ReactNode` slot in `RoomChat`, a hint component under `src/ui/push/`, copy in `src/ui/copy/push.ts`.
- No High path expected (no CSP, proxy or `next.config.*` change). If the plan needs one, set Gate `plan-approval`.
- Risks / open questions: browsers penalise a push that shows nothing (Chrome generic notice; Firefox and Safari may revoke the subscription). D106 suppression is limited to a visible client that confirms the room's chat; check Firefox and Safari/iOS by hand.

## Test plan
- Unit: `shouldSuppress` table (visible + same room + chat open; hidden; other room; other tab; no clients; timeout; malformed reply), the worker push handler loaded from the real `sw.js` in `node:vm`, presence hook replies, hint show/dismiss conditions (incl. `localStorage` throwing).
- Manual: with the room's chat visible, a mention push shows nothing (Chrome, Firefox, Edge desktop; Android Chrome; iOS Home Screen app); with the tab hidden or another room shown, it shows; the hint shows once and stays dismissed.

## Notes / answers from Ming
- 2026-12-03 Ming: "Duyệt plan SIM-102.2, chạy tiếp" — approved the SIM-102.2 split (slice 2 = this ticket). 2026-12-03 Ming: "tạo ticket slice 2 đi".

## Handoff
- 2026-12-03 — claude — BACKLOG; created from the SIM-102.2 split; waits for SIM-102.2 to merge.

### 2026-12-03 — claude — DONE
- Agent calls: 5, ~279k tokens (frontend-developer×1 consult default 50k, ux-architect×1 consult default 35k, planner×1 default 83k, implementer×1 default 56k, reviewer×1 default 55k)
- Done: Suppress via a presence handshake between the worker and pages (300 ms, fail to show), and the one-time chat hint. Review PASS on attempt 1; no High path, no review-trigger agents. PR https://github.com/mmlabs-online/simap/pull/227.
- In progress / next: Ming merges, then runs the real-device checks (VAPID keys, M-123), including whether the Firefox/Safari subscription survives suppressed pushes.
- Gotchas: the session branch was re-created from main after #226 merged (old history joined with merge `-s ours`, no force push). Board edits ride on this branch because the session cannot push to main.
