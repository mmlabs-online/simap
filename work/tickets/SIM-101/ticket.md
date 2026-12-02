# SIM-101: Mention members in room chat with @name

| Field | Value |
|---|---|
<<<<<<< HEAD
| State | DONE |
=======
| State | MERGED |
>>>>>>> origin/main
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api, db |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-120 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/219 |

> Recorded from the 2026-12-02 brainstorm session. Scope decided by Ming (M-120, D106); spec PRE-08 amended. Runnable after plan approval.

## Goal
Typing @ in the chat composer suggests org members; a sent mention is highlighted in the message, and the mentioned member sees it highlighted for them, so a message can be aimed at someone.

## Scope reference
PRE-08 Room chat. Requested by Ming in the 2026-12-02 brainstorm. PRE-08 'Mentions' (D106; mentions are the one rendered token in an otherwise plain-text body).

## Scope
- @ autocomplete over the org's active members (name, avatar).
- Mentions stored as member ids with the message (so renames and duplicate names stay correct), rendered as a highlighted @Display name.
- A message that mentions the viewer is visibly marked for them.

## Out of scope
- @room / @everyone, mentions in other places, notifications (SIM-102).

## Acceptance criteria
- [ ] Typing @ plus letters lists matching active members of the org (any tier may mention any active member, D106); keyboard (arrows, Enter, Esc) and touch work.
- [ ] On post the server validates mentioned ids are active members of the org (R6) and stores them; unknown, deactivated or more than 5 distinct mentions are refused with 422.
- [ ] Messages render mentions as highlighted @names from current display names; a mention of the viewer is highlighted differently.
- [ ] An unsent message (D94) drops its mentions.

## Technical notes
- Storage (table or column) needs a migration, hence High path.
- Decided (D106): any member may mention any active member of the org (member names are already visible in chat and the Online list); at most 5 distinct mentions per message. Mentioning yourself is allowed but never notifies (SIM-102.1 excludes the author).
- Mentions feed the push in SIM-102.1.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
- Plan approved (2026-12-02), Ming: "duyệt plan SIM-101 theo mặc định" — plan, split and Assumptions as written. This ticket implements slice 1 (SIM-101.1 in plan.md: AC2–AC4); AC1 (composer autocomplete) moves to SIM-101.2.
- 2026-12-02 Ming: "ok ghi ticket" — accepts: any active member can be mentioned, at most 5 mentions per message (D106).

## Handoff
- 2026-12-02 — claude — BACKLOG; M-120 answered (D106), spec amended; Gate plan-approval (migration).
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-120.

### 2026-12-02 — claude — BLOCKED
- Agent calls: 3, tokens about 188k total (frontend-developer×1 29k, ux-architect×1 44k, planner×1 114k; default models; in/out split not reported)
- Done: consults saved (`consult-frontend-developer.md`, `consult-ux-architect.md`); `plan.md` Status READY for slice 1 (SIM-101.1: migration `chat_message_mention`, POST validation, DTO, unsend, rendering; AC2–AC4). Split proposed: slice 2 (SIM-101.2, composer @ autocomplete + `GET /api/chat/mentionable`, AC1) as a new ticket.
- In progress / next: Ming approves the plan (M-124) and the split; then implement slice 1.
- Gotchas: High path (migration). POST body limit 4096 → 8192 bytes. Error codes: 400 `invalid_request`, 422 `too_many_mentions`, 422 `invalid_mention` (one code for unknown/deactivated/other-org ids).

### 2026-12-02 — claude — DONE
- Agent calls: 6 after plan approval (implementer×2 default model 82k + 19k, reviewer×2 default 80k + 27k, security-ai-generated-code-auditor×2 default 39k + 20k; in/out split not reported). Whole run incl. planning: 9 calls, about 455k tokens.
- Done: slice 1 (AC2–AC4) implemented; review attempt 1 REWORK (branch behind main's chat test fix #217), attempt 2 PASS after merging main; security PASS with two 🟢 notes. PR https://github.com/mmlabs-online/simap/pull/219.
- In progress / next: Ming reviews and merges PR 219; then SIM-101.2 (composer @ autocomplete, AC1) and the light/dark visual check.
- Gotchas: no Docker here; tests ran on the system Postgres 16. `postMessage` room lookup lacks `visibleRoomSql` (pre-existing, follow-up).
