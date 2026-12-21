# SIM-259: Gift cookies dialog and entry points (PTS-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-258 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-21 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/561 |

## Goal
Members can gift cookies from the places they already send a cookie (kudos), with a clear amount, balance and
confirmation.

## Scope reference
`docs/spec-v1.md` §6 PTS-16 *UI and copy*, *What people see*; PTS-07 entry points; PTS-11 (cookie wording); PTS-13
(rules page); PTS-14 (celebration). Decision D233.

## Scope
- **Gift cookies** action next to **Send a cookie** in the member card, Online card, seat detail of an occupied seat
  and chat author menu.
- Dialog: recipient, amount (shows own balance), optional message (0–200), confirmation, error states.
- History rows and notification text for gifts; Cookie rules page mentions gifts.
- Copy in `src/ui/copy/points.ts`.

## Out of scope
- Server and DB (SIM-258); gifts to several members.

## Acceptance criteria
- [ ] The **Gift cookies** action appears next to **Send a cookie** in every PTS-07 entry point, only while points are
  on and never for oneself.
- [ ] The dialog takes a whole positive amount no larger than the shown balance and an optional message (counter to
  200), asks for confirmation ("Give 20 cookies to An?"), sends one request id per gift, and shows `not_enough_points`,
  `self_gift`, `not_found` and `points_off` refusals in plain words.
- [ ] After a gift the sender's balance refreshes; the recipient's notification reads "<sender> gave you N cookies"
  with the message and triggers the PTS-14 celebration; both histories show the gift with the other member's name.
- [ ] The Cookie rules page mentions gifts; copy follows PTS-11 cookie wording.
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px; component tests for the dialog; screenshots in the PR.

## Technical notes
- Files: `src/ui/kudos/` (ThanksDialog / useThanks pattern), new `src/ui/gifts/…`, `SeatDetailPanel.tsx`,
  `WhosHere.tsx`, `RoomChat.tsx`, member card, history and notification renderers, `src/ui/copy/points.ts`.
- Screenshots via a dev demo page and Playwright (no sign-in needed).

## Test plan
- Unit: dialog validation and states (Vitest).
- Manual: gift from each entry point at 390 px and desktop.

## Notes / answers from Ming
Ming 2026-12-21 (D233).

## Handoff
### 2026-12-21 — claude — DONE
- Agent calls: 5 (frontend-developer×1 60k, ux-architect×1 52k, planner×1 159k, implementer×1 129k, reviewer×1 85k; default models).
- Done: consult, plan READY (no gate), attempt 1 implemented, review PASS; PR #561 with 10 screenshots.
- In progress / next: Ming reviews and merges PR #561.
- Gotchas: session branch `claude/sweet-cray-m0f504` also carries the SIM-258 MERGED board row; follow-up: new request id after close/reopen following a network error.

