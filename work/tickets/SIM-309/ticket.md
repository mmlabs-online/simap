# SIM-309: Vote to mute a member in the room chat for 15 minutes

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | L (the plan proposes a split) |
| Areas | db, api, ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-305 |
| Needs Ming | M-309 |
| Attempts | 1 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | — |

## Goal
Members can stop someone (or their bot) flooding the chat without waiting for an Admin: any member starts a vote, and when
3 people agree that person cannot post in chat for 15 minutes.

## Scope reference
`docs/spec-v1.md` PRE-08 (room chat). The spec has no mute today; Ming asked for it on 2026-12-30, so this ticket adds it to
PRE-08 with a decision.

## Scope
- A mute button in the chat for every member, on another person's messages.
- Pressing it opens a vote that members see in the chat, with the number of people who agree and a button to agree.
- At 3 people the target cannot post text or images in chat for 15 minutes; the server refuses the posts.
- The muted person sees why the composer is off and until when. The mute ends by itself.

## Out of scope
- Muting by an Admin alone, longer mutes, muting other features (music, emotes, games, points).
- Finding bots by behaviour.

## Acceptance criteria
- [ ] Every member can start a mute vote on another member from the chat; nobody can start or join one on themselves.
- [ ] The vote shows in the chat with the target, the count out of 3 and an agree button; each person counts once.
- [ ] The third agreement mutes the target for exactly 15 minutes, once, also when votes arrive at the same time.
- [ ] While muted, every text and image post of the target is refused by the server with a domain code (never 401/403, R7),
      whatever client they use; reading and everything else in simap still works.
- [ ] The muted person sees that they are muted and when it ends; after 15 minutes they can post without a reload.
- [ ] A vote that does not reach 3 ends by itself, and repeated votes cannot be used to pester someone.
- [ ] Votes and mutes are org data (R6): another org's member, room or vote answers 404.

## Technical notes
- Questions the request leaves open: does the starter count as the first of 3; one room or every room of the org; how long a
  vote stays open; may Managers and Admins be muted; may an Admin end a mute early; are voters' names shown; limits on
  starting votes; what a muted member may still do (vote, unsend); audit and notifications.
- Both posting routes go through `postMessage` / `postImageMessage` (`src/server/chat/`), which lock the author's member row.
- SIM-307 (quick lines in the xì dách sheets) and SIM-306 (chat beside the game) also touch the chat composer.
- One account per person is assumed; three friends can mute anyone.

## Test plan
- Unit, DB (parallel votes, expiry, both routes) and UI state tests; screenshots of the vote, the muted composer.

## Notes / answers from Ming
- 2026-12-30 — Ming: "thêm nút mute 15 phút trên kênh chat. Cho phép tất cả user bấm và hiện 1 cái vote nếu được 3 người
  đồng ý user đó sẽ bị mute chat 15phut"
- 2026-12-30 — Ming, asked to approve the plan with G1-G6 and all three slices: "G1: vote chỉ mở 60s / G5 không set tối đa".
  Read as: plan approved (2026-12-30) with two changes, the other defaults and all three slices as proposed. G1: a vote stays
  open 60 seconds. G5: no maximum number of votes a member can start; the 10-minute pause after a failed vote about the same
  person in the same room stays, because the answer names only the maximum.
- 2026-12-30 — Ming, asked who waits 10 minutes after a failed vote (A: everyone, B: only those who agreed to it): "B".

## Handoff

### 2026-12-30 — claude — BLOCKED
- Agent calls: 1 (planner, 271k tokens). No consultants: the planner covered every area.
- Done: ticket and plan, split into SIM-309 (server), SIM-309.1 (UI), SIM-309.2 (Admin ends a mute). No product code.
- In progress / next: Ming answers G1-G6 (M-309).

### 2026-12-30 — claude — REVIEW (attempt 3)
- Not a rework of a defect: Ming changed the pause rule (B), and plan.md's G5 row is superseded by the note above.
