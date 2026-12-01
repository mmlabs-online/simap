# SIM-085: Chat panel UI refresh: one-row composer, Unsend on hover, "Online" tab

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-082.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/199 |

## Goal
Make the check-in side panel lighter to use: a one-row composer that sends on Enter, an Unsend action that appears
only when hovering or focusing a message, and an "Online" tab that lists present members as cards.

## Scope reference
`docs/spec-v1.md` §6 PRE-08 (*Check-in view: side panel*) and PRE-06 ("Who's here" list). Decisions: D92 (6) and
side panel tabs, D94 (this refresh, amends D92 copy/tab label and the always-visible delete action), D36 (English UI copy).

## Scope
- Composer: field and Send button on one row; the field still grows with Shift+Enter lines (capped as today).
  Enter sends, Shift+Enter adds a newline, IME composition never sends (keep `composerKeyAction`).
- Message actions: the Unsend control is hidden until the message row is hovered or has keyboard focus
  (`focus-within`); on touch screens (no hover) tapping the message reveals it. The author sees it on their own
  messages; an Admin sees it on every message (D92 (6) delete rights unchanged; Manager still cannot delete others').
  The inline confirm, busy and error states and Escape-to-cancel stay.
- Copy (English, D36): "Delete" → "Unsend", "Delete this message?" → "Unsend this message?",
  "Message deleted" → "Message unsent"; the deleted row keeps name and time and shows the placeholder in a
  dashed-border, italic bubble.
- Side panel: the "Who's here" tab is renamed "Online", its label still shows the number present; each present
  member is a card (pixel head, name, seat code · check-in time · source, a present dot that is never the only signal).
  Selecting a card still focuses the seat on the map.
- Spec text: amend PRE-08 and PRE-06 wording to match D94.

## Out of scope
- Quick-reply suggestions ("Morning!", "Focus mode", "Coffee?" in the mockup).
- Vietnamese UI copy (mockup strings are illustrative; D36 stays).
- Any API, DB or permission change (delete API is SIM-081.2).
- Chat behaviour changes (polling, SSE, bubbles, unread).

## Acceptance criteria
- [ ] The composer shows the field and Send on one row; Enter sends, Shift+Enter adds a newline, Enter during IME
      composition does not send; disabled / not-checked-in / read-only / 429 states behave as before.
- [ ] On a message the viewer may delete (own, or any for Admin), the Unsend control is not visible at rest and
      becomes visible on hover, on keyboard focus within the row, and on tap on touch devices; it is never rendered on
      messages the viewer may not delete.
- [ ] Unsend keeps the inline confirm ("Unsend this message?" + Unsend / Cancel), busy state, error alert and Escape
      to cancel; focus does not get lost when the control hides.
- [ ] A deleted message shows "Message unsent" with the author's name and time, in a dashed-border italic bubble.
- [ ] The second tab reads "Online" with the present count (screen-reader label kept); members show as cards with
      head, name, seat, time and source; selecting a card focuses the seat.
- [ ] Copy lives in `src/ui/copy/chat.ts` / `checkin.ts` (D36); spec PRE-06/PRE-08 wording updated for D94.

## Technical notes
- Files: `src/ui/checkin/ChatComposer.tsx`, `RoomChat.tsx`, `MessageActions.tsx`, `WhosHere.tsx`,
  `CheckinSidePanel.tsx`, `src/ui/copy/chat.ts`, `src/ui/copy/checkin.ts`, tests beside them, `docs/spec-v1.md`.
- Hover-only controls must stay keyboard reachable: use visibility/opacity with `group-hover` + `group-focus-within`,
  not `display: none`, so Tab still lands on the control; check `@media (hover: none)` for touch.
- Open (plan): keep "Unsend" wording for an Admin on someone else's message, or show "Delete" there.
- Open (plan): mockup shows "(You)" after the viewer's own name on the Online list — include only if Ming confirms.

## Test plan
- Unit: `ChatComposer.test.tsx` (one-row layout, Enter / Shift+Enter / IME), `RoomChat.test.tsx` (Unsend rendered
  only when deletable, own vs Admin vs others, "Message unsent" placeholder), `CheckinSidePanel.test.tsx` /
  `WhosHere.test.tsx` ("Online" label and count, card selection focuses seat).
- Manual: desktop hover + Tab, phone width 390 px tap, Telex/VNI typing then Enter, Admin on others' messages.

## Notes / answers from Ming
2026-12-01 brainstorm: (1) Admin has Unsend on every message; (2) UI copy stays English; (3) tab named "Online";
(4) own messages stay right-aligned. Quick-reply suggestions are ignored.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 5, tokens ~282k total (frontend-developer×1 44k, ux-architect×1 43k, planner×1 87k, implementer×1 56k, reviewer×1 51k; agents' default models)
- Done: consult (frontend, ux), plan READY (no gate), attempt 1 implemented, review PASS with all checks green; PR #199 opened.
- In progress / next: Ming confirms the planner choices (Unsend for Admin, no "(You)", "Present" wording, tap-to-reveal), does the manual phone and Telex/VNI checks, then merges.
- Gotchas: the frontend consult wrongly said D94 was missing (it is at work/decisions.md:101). The session branch had to be merged with main first.
