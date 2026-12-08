# Consult — ux-architect (SIM-089)

**Findings (SIM-089 / PRE-10, UI consult)**
- Layout: `CheckinView.tsx` has a left side panel (Chat / Online tabs, `CheckinSidePanel`) and the map on the right. The Check in/out button sits in `CheckinButtonSlot` (floating bottom-right below lg, bottom of the sidebar from lg). `CheckinPage.tsx` (~l.457-538) wires `CheckinButton`, `RoomChat` and `WhosHere`. Below lg the panel has `pb-32` plus safe-area padding to clear the floating button.
- Online list: `WhosHere.tsx` is a pure component. Each row is one `<button>` (focus on map, `aria-label` = `presenceCopy.focusLabel`). It shows PixelHead, name, "seat · time · source", and a green dot with "Checked-in". The rows come from `whosHereRows` (lib) with `WhosHereRow`. The `aria-label` replaces the button's inner text, so a status inside the row would NOT be announced unless it is added to the label.
- Map overlay: `SeatOverlay.tsx` draws name tags (`NameTag`, aria-hidden, `TAG_H` 22, dot + name, screen px so zoom-independent). Placement is by `layoutTags` (`src/lib/sprites/tag-layout.ts`), which uses a width estimate (`TAG_PAD` 34 covers the dot). Chat bubbles (`Bubble`, ~84 px tall, screen px) sit above the head, or below when the seat is near the top. They cover the tag area.
- Copy lives in `src/ui/copy/presence.ts` (`presenceCopy`) and `chat.ts`. A new status block goes in `presence.ts` (D36).
- Reduced motion is only touched in a few places (`RoomMap`, `MoveCue`, `SeatOverlay`).

**Recommendations**
1. Control placement: a compact "Status" menu button in the Online tab header, or directly above the list. Alternative: next to `CheckinButton` in the slot. I prefer the Online tab, because the status is shown there. It should be visible and enabled only while the member is checked in, and hidden or disabled with a hint otherwise. Use a native-feeling radio list in a popover (or an inline `role="radiogroup"` of 4 buttons plus "Clear status"): 44 px targets (`min-h-control`), Esc closes, focus returns to the trigger, no free text. The trigger shows the current status (icon + text) or "Set status". Do not put it in the floating slot at 390 px, where it would crowd the Check out button.
2. Labels (exact, spec): Busy, In a meeting, At lunch, Focus, plus "Clear status". Add `statusCopy` to `presence.ts` with a key-to-label map and the sr-only strings. Icons must be distinct in SHAPE, not hue (D98):
   - Busy: a circle with a horizontal bar (no-entry).
   - In a meeting: two people, or a speech/calendar glyph.
   - At lunch: a fork-and-knife or cup.
   - Focus: a target/crosshair, or headphones.
   Use inline SVG with `currentColor` (originals only, D45). Keep one shared `StatusIcon` in `src/ui/` for both the map and the list. Keep the status keys in `src/lib` (a shared constants/validator list).
3. Map: render the icon as a small round badge (about 18-20 px, screen px, text-primary on surface with a border) attached to the name tag's end. Do not add a separate floating element. It extends `NameTag` (the icon goes after the name, so widen the tag via a new `tagWidth` constant, for example +22, for tagged members; update `layoutTags` input so placement and overlap stay correct). It stays visible at every zoom like the tag. Keep the name tag `aria-hidden`. The sr-only text goes in the seat button's accessible name (`Name, In a meeting`) in `SeatOverlay`, plus a native `title` on hover/focus tag.
4. Coexistence stack (bottom to top): character, name tag (+ status icon), emote (PRE-11, above the tag), chat bubble. The bubble must not hide the icon. Since the bubble is anchored at `box.top`, i.e. above the head and tag, lay out the tag row first, then offset the bubble by the tag height when tag-present (check the current `Bubble` anchor on this). Define the stack order once, in a pure lib function, so SIM-090 reuses it.
5. Online list: add the status after the name as an icon + text chip (`text-caption`), and append it to the row's `aria-label` (extend `presenceCopy.focusLabel(name, code, status?)`). It must not wrap badly at 390 px: allow the chip to wrap to a second line and keep the "Checked-in" marker.
6. Data/flow: extend `WhosHereRow` and the presence read type with an optional `status`. The update arrives via the existing presence signal and poll; no new hook is needed beyond a small `useMyStatus` (optimistic set, rollback on 409/422 with `apiErrorMessage`). Errors use `role="alert"`; a successful change may announce via a polite `role="status"`.
7. Reduced motion: no animation is needed. If an icon fades in, gate it with `motion-safe:`.

**Risks**
- Tag width: if the status badge is not counted in `tagWidth`, tags can overlap or truncate wrongly in dense rooms.
- The `aria-label` on the row hides any inner status text (see above).
- A bubble placed below near the top edge may cover the badge.
- `no-literals.test.ts` and `copy.test.ts` reject UI literals outside `src/ui/copy`, so every string (including `aria-label` and `title`) must be in copy.
- R1: the status key list/validator must be in `src/lib` and imported by `src/ui` and the API alike.
- Tests: update `WhosHere.test`, `SeatOverlay.test` and `tag-layout` tests, because the existing snapshots/geometry change.

**Open questions**
- Should the control sit in the Online tab (my pick) or next to the Check out button?
- Is a presence row with a status but "away" (PRE-09 position) still drawn on the character? The spec says the icon is over the character, so it follows the character.
- Any status text on remote bubbles/emotes overlap rules, or a fixed max of tag + badge + emote height at 390 px?
- Should the status of the member's own character also show a tooltip with the label (hover only, so not touch)? I suggest an sr-only plus long-press-free design: the label appears in the Online list on mobile.
