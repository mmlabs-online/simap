# Consult — ux-architect (GAME-034, 2026-12-08)

**Findings** (read-only; I did not read the rest of RoomMap.tsx or the move and remote hooks, so check them)
- The static layer takes a `Record<seatId, SeatPresence>`. In `placement.ts` (`:715`), `presence === "away"` skips the seat. It draws no character and no lit monitor, and only the chair and desk remain. `present` draws the character and turns the monitor on (`:203`, `:717`).
- `drawPresence` (`walk.ts:304`) is the only place that rewrites presence for the draw. It maps seats hidden by walk-in (PRE-07, `hideSeat`) to `away`. `RoomMap.tsx:281` memoizes the result as `drawn`, and `:306` passes `drawn` to the draw list. `presence` goes unchanged to `SeatOverlay` (`:518`).
- `SeatOverlay.tsx:164-165` gives an always-visible tag to seats with presence `present` and an avatar. The tag is anchored at `spotX` and `headY`. `layoutTags` places tags so they don't overlap, and it treats open tags as obstacles. Bubbles render in a separate block after the open tags (`:286` on).
- The seat `<button>` carries the hover and focus tag, the aria-label and the select action. Open tags are real buttons with a 24px hit area.
- `WalkLayer.tsx` runs one rAF `draw()` while walks, an own motion or a remote walk are active. It already calls `onOwnFrame(x, y)` per frame for the own character (`:157`). Remote frames come from `walkFrame(m.walk, now)` (`:127`), and `theirs` is built but not exposed to the UI. There is no per-frame position callback for remote characters yet.
- Whether a member is off-seat comes from `move.onAwayChange` for the own character and from `positions` (`presenceView.positions`) for remote members. I did not trace how these reach `presence`.

**Recommendations**
1. Add a drawn-only state `vacant`, either as a `DrawPresence = SeatPresence | "vacant"` type or as a second set parameter. `drawPresence` should take `(presence, hidden, offSeat)` and return `vacant` for off-seat seats whose presence is `present`. Hidden seats must be applied last, so PRE-07 hides still draw `away` (AC2). Keep the "same object when nothing changes" behavior.
2. In `placement.ts`, handle `vacant` as: no character ops and no `seated` entry. Check that the chair is still drawn, since `away` currently shows the chair and desk. Turn the monitor on as for `present`. Also keep the `box.headY` fallback (`:714`), which is computed before the `away` skip. Don't let a vacant seat draw idle or pulse ops. Pin this with a unit test on `drawPresence` and one on the draw list, for own and remote off-seat members.
3. `SeatOverlay` should skip the static tag and bubble for vacant seats. Pass a separate `offSeat` set rather than overloading `presence`, because the seat label and `seatLabel(..., presence)` should still say "present" (spec: the member still counts as present, and the Online list is unchanged). Don't show the "away" cue for vacant seats.
4. Follow layer: render one tag and one bubble element per off-seat member in an absolutely positioned container. Keep refs in a `Map<seatId, HTMLElement>`. Have `WalkLayer` accept an `onFrame(positions)` callback, or write transforms itself, from the existing `draw()` loop. Both the own character (`mine`) and remote characters (`theirs`) need it. Set `el.style.transform = translate3d(...)` from world coordinates, using the same `screenEdge` and zoom math as the tags. Use no React state per frame (AC3). Re-render React only when the set of off-seat members, a name or a bubble text changes. Skip `layoutTags` collision for followers (it can't run per frame), or use a fixed offset above the head.
5. Keyboard reachability: make the follow tag a focusable element (a button with `tabIndex=0`). Its aria-label can be the same seat label ("Seat X, <name>, away from seat"). Enter or click should do what the seat button does (`onSelect(seat.code)`). Keep its DOM order next to the seat's button. Avoid `aria-hidden` on it. A moving focus target is awkward, so keep the seat `<button>` focusable as today and make the follower display-only, plus a focus-visible ring if it is focusable. Also respect `prefers-reduced-motion`, where the character is shown seated or gone with no walk.
6. The open tag (move here) stays seat-anchored. A follower can overlap an open tag, so give it a z-index below z-30.

**Answers proposed for the carried open questions**
- Vacant timing: switch to `vacant` when the walk-out begins (character leaves the seat spot). Switch back when walk-in begins. During walk-in the PRE-07 `hidden` path already yields `away`, and AC2 needs that to stay. A simple rule is `vacant` exactly while the character is off the seat spot and not in a hidden walk. Since `hideSeat` covers other members' walk-in only, check what own walk-in does today.
- Follow tag: display-only for pointer interaction, but still keyboard-focusable and labeled (AC3). The seat button remains the interactive control.

**Risks**
- R1 layer rule: new follower code belongs in `src/ui/**` and uses only `lib`. The `vacant` type and the `drawPresence` change belong in `src/lib/sprites/`.
- A per-frame DOM write for a remote walker needs the frame result from the canvas loop. If the loop stops (document hidden, or `again` is false), positions must settle to the final spot. Do a final write on settle, and also when `walking` is false (a character standing still off-seat).
- Idle and ambient timers (`ticking`) redraw without a walk. Followers for standing characters must be positioned by effect on bounds and zoom changes, not only during rAF.
- Tag collision: followers sit outside `layoutTags`, so they can overlap static tags. Accept this, or add them as obstacles at rest only.
- Stale seat tag: if the member's seat is both `vacant` and still in `named` in `SeatOverlay`, the tag would show twice. AC1 requires no seat tag.
- Multi-tab re-sync is out of scope (GAME-035), so off-seat state may differ between tabs.

**Open questions**
- Does the own member's own off-seat state reach `presence`/`drawn` through `onAwayChange` only, or also in `RoomMap` via positions? The plan needs this traced in `RoomMap.tsx:183-230`.
- Is a sit spot elsewhere (a sofa, PRE-09) "off-seat"? I'd say yes, since the spec says "stands or sits away from their seat".
- Does the bubble text belong to the seat or the member (`bubbles` is keyed by seat id)? That keying is fine for followers.
