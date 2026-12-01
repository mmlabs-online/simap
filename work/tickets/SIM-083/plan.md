Status: READY

# Plan — SIM-083: Chat speech bubbles on the room map

## Scope summary
`docs/spec-v1.md` PRE-08 "Speech bubbles on the map" (lines 894-901):
- "A new message that arrives **by poll** (never on the initial load or when loading older history) shows a speech bubble above the sender's character for about 5 s: the first ~40 characters, then "…". One bubble per person: a newer message replaces it. No bubble if the sender is not present on the map (not checked in to this room or checked out)."
- "Bubbles stay readable at every zoom, including the fit zoom below 1.0× (D91), like name tags (D80). Bubbles are decorative copies of chat text: screen readers get the message from the chat list, not from the bubble. With `prefers-reduced-motion` bubbles appear and disappear without animation."

Ticket: bubble overlay on the check-in map only. Out of scope: `/rooms/<code>` and the layout editor. No server or API change. Decisions D92, D91 (ticket cites them; the spec text above is what is implemented).

Existing facts relied on:
- `useRoomChat` (`src/ui/checkin/useRoomChat.ts:27-28,135`) already exposes `arrival: { seq, messages }`, set only by `refresh` (poll) with new, non-deleted messages. The initial load resets it (`INITIAL`, line 74-92), `loadOlder` does not touch it, and `applyMessage` (own post, line 198-205) does not touch it.
- `useChatPanel` (`src/ui/checkin/useChatPanel.ts:106-115`) consumes `chat.arrival` but does not return it.
- Presence members (`RoomPresenceMember`: `memberId`, `seatId`) are in `CheckinPage` as `members` (line 131-132).
- `SeatOverlay` (`src/ui/roomlayout/SeatOverlay.tsx`) is an unscaled HTML layer over the canvas, in screen px via `screenRect(seat, bounds, zoom)`, so it is readable at any zoom (the same way name tags are, D80).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A message that arrives by poll shows a bubble above its sender's character for about 5 s; messages from the initial load do not. | `bubbles.test.ts › reduce adds a bubble with expiresAt = now + 5000 for an arrival`; `useChatBubbles.test.tsx › no bubble for initial messages, bubble for a new arrival seq, gone after 5 s (fake timers)`; `SeatOverlay.test.tsx › renders a bubble above the seat`. Local run: two browsers, post from B, bubble over B's character in A for about 5 s. |
| 2 | The bubble shows the first ~40 characters, then "…". | `bubbles.test.ts › bubbleText` (40 code points kept, 41+ gives 40 + "…", exactly 40 has no "…", Vietnamese NFC and decomposed diacritics, emoji and ZWJ not split mid code point, newlines collapsed to a space, trimmed before cutting). |
| 3 | One bubble per person; a newer message replaces the older bubble. | `bubbles.test.ts › newer message from the same member replaces the bubble and restarts the 5 s`; `› two members give two bubbles`; `› last message of one batch wins`. |
| 4 | No bubble when the sender is not present on the map. | `bubbles.test.ts › bubbleSeats skips members not in the presence list, and a bubble disappears when the member checks out`; `useChatBubbles.test.tsx › arrival from a non-present member shows nothing`. |
| 5 | Readable at every zoom incl. fit below 1.0×; no animation under reduced motion; hidden from screen readers. | `SeatOverlay.test.tsx › bubble is aria-hidden, has no pointer events, uses screen-px positions that follow zoom (same left/top logic at zoom 0.5 and 2, size unchanged)`; `› no animation class under reduced motion` (animation only via `motion-safe:` classes, asserted by class check). Manual: zoom below 1.0×, check text size equals name tag size; OS reduced-motion on. |

## Ming verification after merge
- Two real browsers/accounts on the hosted app: bubble appears over the other person's character within one chat poll, lasts about 5 s, none on page load, none for own posts (see Assumptions), readable at fit zoom on a phone width (390 px).
- Visual taste of the bubble (colour, tail) against the style guide.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/chat/bubbles.ts` | create: pure helpers `BUBBLE_MS = 5000`, `BUBBLE_CHARS = 40`, `bubbleText(body)`, `applyArrival(bubbles, messages, now)`, `liveBubbles(bubbles, now)`, `nextExpiry(bubbles)`, `bubbleSeats(bubbles, members, seatIds, now)` | truncation, one-per-person, expiry, presence filter as pure logic (rule 6) | no |
| `src/lib/chat/bubbles.test.ts` | create: unit tests | R5 | no |
| `src/ui/checkin/useChatBubbles.ts` | create: hook `(arrival, ownMemberId?) => Bubbles`; applies each new `arrival.seq` once, sets one timeout to the next expiry, clears on room change and unmount | wiring state and timer | no |
| `src/ui/checkin/useChatBubbles.test.tsx` | create: hook tests with fake timers | R5 | no |
| `src/ui/checkin/useChatPanel.ts` | modify: also return `arrival: chat.arrival` | bubbles need the poll arrivals | no |
| `src/ui/checkin/CheckinPage.tsx` | modify: call `useChatBubbles(chatPanel.arrival, roomId)`, compute `bubbleSeats(...)` with `members` and the seat ids, pass `bubbles` inside `presenceView` | connect chat to map | no |
| `src/ui/roomlayout/RoomMap.tsx` | modify: add optional `bubbles?: Readonly<Record<string, string>>` (seatId to text) to `PresenceMapProps`; pass to `SeatOverlay` | prop plumbing, presence view only (so the editor and `/rooms/<code>` get none) | no |
| `src/ui/roomlayout/SeatOverlay.tsx` | modify: render `bubbles` after the name tags (z above tags), above each seat rect, centred, clamped inside the canvas area, `aria-hidden`, `pointer-events-none`, `motion-safe:` fade/scale only | the overlay itself | no |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | modify: add bubble tests | R5 | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | modify (only if needed): one test that `presenceView.bubbles` reaches the overlay and that no bubbles show without it | criterion 5 scope | no |

No High path is touched; Gate stays none. No new copy (bubble text is user content), so no `src/ui/copy` change.

## Data model / migration
None.

## API contract
None. No endpoint change.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `bubbles.test.ts › bubbleText cuts at 40 code points and adds an ellipsis` | AC2 |
| `bubbles.test.ts › bubbleText keeps exactly 40 unchanged` | AC2 edge |
| `bubbles.test.ts › bubbleText handles Vietnamese diacritics (NFC and NFD) and emoji without splitting` | AC2 domain focus |
| `bubbles.test.ts › bubbleText collapses newlines and trims` | AC2 |
| `bubbles.test.ts › applyArrival: one bubble per member, newest wins, expiry restarts` | AC3 |
| `bubbles.test.ts › applyArrival ignores deleted messages and null bodies` | robustness |
| `bubbles.test.ts › liveBubbles drops expired entries at exactly expiresAt` | AC1 expiry |
| `bubbles.test.ts › bubbleSeats maps present members to their seat, skips absent members` | AC4 |
| `useChatBubbles.test.tsx › initial state and same seq produce no bubble` | AC1 |
| `useChatBubbles.test.tsx › new arrival.seq shows a bubble, removed after 5 s` | AC1 |
| `useChatBubbles.test.tsx › room change clears bubbles; timer cleared on unmount` | no leaks across rooms |
| `SeatOverlay.test.tsx › bubble is aria-hidden and non-interactive` | AC5 |
| `SeatOverlay.test.tsx › bubble position follows zoom, font size does not` | AC5 zoom |
| `SeatOverlay.test.tsx › bubble stays inside the area near edges` | AC5 readable |
| `SeatOverlay.test.tsx › no animation classes other than motion-safe` | AC5 reduced motion |

## Approach
1. Write `src/lib/chat/bubbles.ts` (pure, `@/lib` only; R1 ok). Bubble state is `Record<memberId, { text, expiresAt }>`. Truncate with `Array.from` (code points) after NFC and whitespace collapse. Spread surrogate pairs only; grapheme clusters (ZWJ emoji) may split, which is acceptable at ~40 (state in Assumptions).
2. `useChatBubbles(arrival, roomId)`: keep `lastSeq` in a ref; on a new `seq` call `applyArrival` with `Date.now()`. Schedule one `setTimeout` to the earliest expiry, then re-filter. Reset state and `lastSeq` when `roomId` changes. Because `useRoomChat` resets `arrival` to seq 0 on room load, the initial load never produces a bubble.
3. `CheckinPage`: compute `bubbleSeats(bubbles, members ?? [], seat ids of mapView.seatViews)` (memo keyed by value, like `memberKey`, so a poll with the same answer does not redraw the map) and pass as `presenceView.bubbles`.
4. `SeatOverlay`: new `Bubble` component. Position in screen px from `screenRect`: centred on the seat box, bottom edge at `box.top - 4`, clamped to `[0, area.w - width]`; if no room above (top < 0), place below the seat. Width estimate from `tagWidth`-style character width, max 160 px. Style: `bg-surface text-text-primary border border-divider rounded-md text-caption`, `z-30` (above name tags `z-10`, below open tags are not an issue since open tags are on empty seats). Entry via `motion-safe:animate-...`/`motion-safe:transition-opacity` only; nothing under reduced motion. `aria-hidden="true"`, `pointer-events-none`, no focusable content.
5. Rules: R1 (hooks in `ui/checkin` import only `lib` and `ui`; page code imports no server), R3/R6/R7 not affected (no server code), R4 stay inside this list, R5 tests listed. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Specialist input used
None (fast lane, Size S, Gate none).

## Assumptions
- Own message (open point from the ticket, for Ming to review in the PR): the sender does NOT see a bubble over their own character. Follow the spec ("arrives by poll"); `applyMessage` (SIM-082.1) keeps the sender's own post out of `arrival`, so nothing extra is coded. If Ming wants an own bubble, it is a small follow-up (feed `applyMessage` results into `applyArrival`). Note for the reviewer: a message the sender posts from a second device does arrive by poll and does show a bubble.
- The bubble sits at the sender's seat position (present members sit at their chair). While a character is still walking in, the bubble is already at the destination seat; following the walker is not done in this ticket.
- Presence is decided at render time from the current presence list: a bubble whose sender checks out or is not in the room list disappears at once (its stored entry just expires unseen).
- Poll cadence while the Who's here tab is open is 30-60 s (spec "Polling"); a message found by such a poll still shows its 5 s bubble on arrival, even if it is up to a minute old. No age filter is added (the spec has none).
- If the browser tab was hidden, polling is paused (spec), so bubbles cannot pile up; the first poll after returning may show only the newest bubble per person.
- `~40 characters` is counted in Unicode code points after NFC and newline collapse; a ZWJ emoji sequence can be cut inside a grapheme at the boundary (rare, harmless).
- The messages' `author.memberId` equals `RoomPresenceMember.memberId` (both are member ids, as `ownMemberId` and `seatPresenceMap` already assume).
- Hotspots: `src/ui/checkin/CheckinPage.tsx`, `src/ui/checkin/useChatPanel.ts`, `src/ui/roomlayout/SeatOverlay.tsx` and `RoomMap.tsx` are shared with earlier merged tickets (SIM-082, SIM-082.1, SIM-072); no other open ticket was checked beyond the board, so the orchestrator should expect a rebase only if another IN_PROGRESS/REVIEW ticket touches them.

## Blocking questions
None.

## Split proposal
None. Estimated 250-350 changed lines including tests.
