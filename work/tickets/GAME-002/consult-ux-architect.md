# Consult: ux-architect (GAME-002, 2026-12-03)

**Findings**
- Spec is clear on the three seat modes. Desk+chair = type+blink; chair-only = sit+blink, no type; desk-only = stand+blink, no standing type frames (VIS-02, D107, PRE-06 at spec ~1105). Type is 2 frames (frame 0 = sit), about 250 ms per frame with random pauses. Blink is closed eyes about 150 ms every few seconds, random per character. It is a head-layer frame, so it must composite over sit, stand and type.
- Walk is 4 frames at about 90 ms (stand, left, stand, right), and the 357 ms per tile must not change. 4 frames x 90 ms = 360 ms, so one cycle is about one tile. Walks start and end on `stand`. The `sit<->stand` transition is out of scope (GAME-011), so arrival will visibly snap stand -> sit. That is expected for now.
- The old 1 px bob is replaced. Nothing else should bob.
- Name tags are always visible in the presence view (D80) and thought-cloud bubbles also sit above heads. Animation must not move the character's anchor box or the tag position. Type, blink and sit frames must share one cell footprint and anchor, or tags and bubbles will jitter or overlap.
- Motion budget: a type frame flips about 2 to 4 times per second per typist plus a rare blink. In a 20-seat room that is constant flicker across the whole map. This is the main distraction risk in a workplace app.
- Reduced motion is specified: static `sit` or `stand` only, with no type, blink or walk frames. The PRE-07 skip rules are kept, so the walker teleports to its seat or door.

**Recommendations**
1. Keep type and blink as pure functions of (now, seed), with phase from `fnv1a(sub)`. Give each character its own pause schedule and cycle length (for example a 250 ms frame with a 1 to 4 s idle gap and a 3 to 6 s blink interval, both seeded). Typing should come in bursts, not run constantly. This delivers the desync AC without any shared timer.
2. Bound repaints (ticket risk): drive the layer from one scheduler (rAF or a timer for the next change time). Repaint only when some character's frame index actually changes. Stop entirely when the tab is hidden, when reduced motion is on, and when nobody has a moving frame. Use the same visibility rule as the SSE pause.
3. Reduced motion: read the media query live. Switching it mid-session should drop to static frames without a reload. Present members then show static `sit` or `stand` plus their text tag. Present/away must still not rely on colour alone, so the tag and chair state carry the meaning.
4. Draw order: chair `s` draws the character before the desk, chair `n` draws after it. `e` and `w` use `sit.e` and `sit.w` and are never the front pose. Tests should cover the four directions x three modes.
5. Keep the character box, anchor and shadow identical in every frame. Tags and bubbles anchor to the seat, not to the frame.
6. Placeholder art: build the pipeline against the placeholder sprites from `pnpm sprites:pack --no-map`. Let the placeholders differ slightly by frame (for example 1 px offset or a marker for type frame 1, a darker row for blink) so a human can see the states. Test frame selection by id, not pixels. Make a missing frame fall back to `sit` or `stand` instead of failing.
7. Manual check: a room with all four chair directions and all three modes, 10 or more characters, and reduced motion toggled.

**Risks**
- Many simultaneous typists with short pauses will look busy. Mitigate with long random idle gaps. Consider an optional cap on how many characters animate at once, but only if it is cheap.
- Overlay repaint cost on a large room or when zoomed. Mitigate with the changed-frame-only repaint above.
- The visible snap from stand to sit and back until GAME-011. Note it in the PR so reviewers do not file it as a bug.
- Mirrored west frames (D134) may flip asymmetric details, but that is an art matter for later.
- The blink head layer must align with the type frame. Frame 1 of type may move the arms and not the head. If blink assumes the head moves, it will misalign once real art lands.

**Open questions**
- Should blink be skipped while a walker is mid-walk? The spec only lists blink for seated or standing presence. I would skip it while walking.
- Should the viewer's own character animate the same way as others? I would say yes.
- Is there any cap or lower-motion mode beyond OS reduced-motion, such as an in-app toggle? I would defer it.
