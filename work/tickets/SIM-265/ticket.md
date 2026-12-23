# SIM-265: Battle sheet for the two fighters (GAM-09, GAM-11)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-264 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | claude@2026-12-23T09:06Z |
| PR | — |

## Goal
A member near an arena can challenge, accept, choose moves and see the result, by mouse, touch or keyboard.

## Scope reference
`docs/spec-v1.md` §6 GAM-09, GAM-11 *Fighter's sheet*, *Updates*, *Reduced motion and accessibility*, GAM-12. D236, D36; PTS-11.

## Scope
- **Battle** button on the arena for a near member; challenge, accept, match and result sheets.

## Out of scope
- What other viewers see on the map (SIM-266), history labels (SIM-267), rematch button, sounds.

## Acceptance criteria
- [ ] A near member sees **Battle** and can open a challenge with a stake; the sheet shows the pet, the balance and what is left of today's cap; cancelling or closing the waiting sheet cancels the challenge.
- [ ] Another near member can accept after confirming the same stake; every GAM-09 refusal shows a clear message, and a member with no pet gets a link to the picker.
- [ ] The match sheet shows both pets, HP as hearts with a number, the round, the countdown, three moves with what each beats, "Choosing" or "Ready" for the opponent, past moves, the pot and **Give up** with a confirmation.
- [ ] The end shows the result and the cookies won, lost or returned; a fighter who reloads during a match returns to it.
- [ ] Keys 1, 2, 3 choose a move while the sheet has focus; each round's start and result are announced once; moves differ by icon and word; it works at 390 px and with reduced motion.
- [ ] The stake sheets say "Just for fun. Cookies have no cash value."

## Technical notes
- Pattern: the SiLoteri panel and `src/ui/gaming/lottery-sync.ts` (server clock). While the signal stream is down, poll every 2 s.
- Copy in `src/ui/copy/pet-battle.ts`. The PR needs screenshots.

## Test plan
- Unit: sheet states, countdown, keyboard, refusal messages.
- Manual: two dev members play a full match, one of them at 390 px.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

- 2026-12-23 — Ming: "Duyệt hết, cho merge".
- Plan approved (2026-12-23, batch 2026-12-23-2)
- Merge approved (2026-12-23, batch 2026-12-23-2)

## Handoff
