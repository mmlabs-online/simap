# SIM-309.1: Mute vote in the chat: button, vote card and muted composer

| Field | Value |
|---|---|
| State | BLOCKED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-309 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | — |

## Goal
Members can start, see and join a mute vote in the room chat, and a muted person sees why they cannot post and until when.

## Scope reference
`docs/spec-v1.md` PRE-08 *Vote to mute* (D275). Slice 2 of `work/tickets/SIM-309/plan.md`, approved by Ming 2026-12-30.

## Scope
- The mute button on other people's messages with a confirm step, the vote card (count of 3, seconds left, Agree), the muted
  composer with its countdown, polling and signals, every refusal text, phone and keyboard use, `/dev/chat-mute`.

## Out of scope
- Ending a mute early (SIM-309.2); any server or schema change; names of voters.

## Acceptance criteria
- [ ] Every member sees a mute button on another person's messages, never on their own; starting asks to confirm first.
- [ ] An open vote shows in the chat with the person, "n of 3", the seconds left and Agree; it leaves by itself at the end.
- [ ] After agreeing, the button shows it; the person voted on sees the vote but cannot agree.
- [ ] While muted, text, image, emoji and paste cannot post, the composer says until when, the typed draft survives, and
      posting works again after 15 minutes without a reload.
- [ ] Everything works by keyboard, screen reader and on a phone at 320 px, in English copy.

## Test plan
- Unit and render tests; screenshots of the vote, the agreed state, the muted composer and the phone layout.

## Notes / answers from Ming
- 2026-12-30 — see SIM-309 (G1 to G6). Release together with SIM-309.

## Handoff
### 2026-12-30 — claude — BLOCKED
- Plan READY, no High path. Waits for SIM-307 to merge (same chat files) before the code starts; then hide its quick lines while muted.

### 2026-12-30 — claude — unblocked
- SIM-307 merged. Pause rule settled (B, D275): only those who agreed to the failed vote wait; read the plan with that rule.
