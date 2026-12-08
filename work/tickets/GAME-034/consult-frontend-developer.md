# Consult — frontend-developer (GAME-034, 2026-12-08)

**Consult for GAME-034 (frontend, read-only)**

**Findings**
- Presence is `SeatPresence` ("present" | "away"). `drawPresence(presence, hidden)` in `src/lib/sprites/walk.ts:304` turns every seat in `hidden` into `"away"`.
- `RoomMap.tsx:268-281` builds `hidden` from three sources:
  - `walkHidden`: PRE-07 walk-ins by other members, via `ActiveWalk.hideSeat`.
  - `ownHiddenSeat(ownMotion)`: true when the own character is away or walking (`move.ts:266`).
  - `remoteHiddenSeats(remote.motions)`: every remote motion key (`remote.ts:124`).
- All three go through `drawPresence`, so today every case maps to `away`. AC2 needs the own and remote sets split from the walk-in set.
- `placement.ts:715`: `presence === "away"` does `continue`, so the seat is not added to `seated`. No character, no chair-owner ops, and the monitor is off. The idle and ambient paths, and the monitor on/pulse, key off `presence === "present"` (`:717`, `:819`, and the `ambient` code). A new `"vacant"` value needs these changes:
  - It must skip the character like `away`.
  - It must still draw the chair and turn the monitor screen and pulse on.
  - It must not enter the idle (typing/blink) list.
  - I did not read the monitor code in `placement.ts` beyond `:173`. Grep for `"present"` there, because monitor-on logic probably tests `=== "present"`.
- `SeatOverlay.tsx`:
  - `named` (`:164`) selects `presence === "present"` seats for the always-visible tag.
  - Bubbles render for any seat with `bubbles[seat.id]` (`:286`), anchored to `rect(seat)`.
  - The hover/focus tag inside the seat `<button>` shows an away marker when `seatPresence === "away"` (`:221-235`).
  - `seatLabel(..., seatPresence)` takes the presence for the aria-label.
  - `RoomMap` passes the raw `presence` to `SeatOverlay` (`:518`), not `drawn`. So the overlay does not see `vacant` unless you pass it.
- `WalkLayer.draw()` (`:120-166`) is a rAF loop that only runs while something walks (`:177`). The own `onOwnFrame(x, y)` callback already fires per frame in tile units. Remote frames are computed (`theirs`), but only the own position is reported. A standing or sitting rest returns a `done: true` frame, so there is no loop. Nothing is reported while the character rests, so a follow element needs a position even when no loop runs.
- Spec `:1383-1385`: the seat keeps the monitor on and shows the empty chair, and the tag follows the character. The spec only says "stands or sits away", so it does not settle the walking case.

**Recommendations**
1. Add `"vacant"` as a drawn-only state. Either extend the type used by `buildDrawList`'s `art.presence`, or define `DrawnPresence = SeatPresence | "vacant"` in `src/lib/sprites/`. `src/lib/presence/seat-presence.ts` stays the domain type, so server and API are untouched.
2. Change `drawPresence(presence, {away: Set, vacant: Set})`:
   - `vacant` applies only to seats whose member is `present`. An absent or checked-out member stays `away`. Guard with `presence[seat] === "present"`.
   - Walk-in `hideSeat` seats (PRE-07 walk-ins by other members, AC2) stay `away`.
   - Own and remote off-seat seats become `vacant`.
   - Keep returning the same object when both sets are empty.
   - Split `RoomMap`'s `hidden` into `hiddenAway` (`walkHidden`) and `hiddenVacant` (`ownHidden` plus remote). Keep memo keys by value.
   - If a seat is in both sets, `away` wins, because it is the walk-in case.
3. In `placement.ts`, make `vacant` behave like `away` for the character (skip at `:715`, though `headY` is computed first). The chair and desk are drawn already. Treat `vacant` as `present` for monitor screen and pulse only. Check that the pulse list (ambient) uses the same predicate. Add a test next to the existing `away`/`present` presence tests.
4. In `SeatOverlay`, filter `vacant` seats out of `named`, so no static tag draws. Skip their `Bubble`. Pass the drawn presence, or a separate `followSeats` set, so the overlay can tell. The hover-tag away marker should not show for `vacant` (the monitor is on and the member is present). The aria-label should still say present. Do not use the `away` label.
5. For the follow tag and bubble, add a `FollowTag` component (and a bubble) in `SeatOverlay` or a new file. It is absolutely positioned, with `transform: translate3d` set through a ref. `WalkLayer` needs a new per-frame callback or an imperative handle, for example `onFrames(frames: {seatId, x, y}[])` for own plus remote.
   - `RoomMap` writes `el.style.transform` directly from a `Map<seatId, HTMLElement>`.
   - Use `screenRect`/`screenEdge` for tile to px (zoom, bounds), at the same scale as the tags.
   - For a resting character (no loop), set the position once in `useLayoutEffect` on `own`, `remote`, `zoom` and `bounds` changes. Do this in the same effect as the first `draw()`.
   - Anchor above the head. The head offset is roughly the standing sprite height. Reuse the `headY` idea. Do not run `layoutTags` collision per frame. Place the follow tag by a fixed offset, and accept overlap.
6. Keyboard reachability. Display-only follow tags would pass AC3 ("stays keyboard-reachable as the open tag is today"), but only if the seat `<button>` stays the focus target. The seat button is static at the chair, and its label should say the member is present and away from the seat. The follow tag would be `aria-hidden` and `pointer-events-none`, like `NameTag`. Open tags (the "move here" button) are the only interactive tags today. They sit at the seat (`:154`), so they stay unchanged. Recommend display-only, with the seat button carrying the accessible name. If the planner chooses interactive, the element must be a real `<button>` that moves with the transform and is in the tab order with a stable DOM position. Call this out as a decision.
7. Tests (unit, Vitest):
   - `drawPresence` cases for own, remote and walk-in seats, including the `away` precedence.
   - `buildDrawList` with `vacant`: no character ops, chair present, monitor on.
   - `SeatOverlay` render with `vacant`: no `NameTag`, no static bubble, a follow tag present.
   - A test that the frame callback does not call `setState`.

**Risks**
- Open question 1 (walking to or from the seat) changes the visible effect. `ownHiddenSeat` includes `m.walk`, so a sit-down or stand-up transition would flip `away` to `vacant` mid-transition. A lead or tail transition (`leadMs`, `tailMs`) draws the character at the seat while seated, so `vacant` during it could show a duplicate chair/character. Keep "vacant only once off-seat or walking out" aligned with whichever frames the walk layer paints. Default: `vacant` for the whole own or remote motion (same as the current hidden set), because the walk layer already paints the character the whole time.
- Own `motionFrame` returns null at the seat but the seat is hidden until the walk ends. This means a seat can be `vacant` and the character not yet painted on the first frame. The existing `useLayoutEffect` first paint covers it.
- Remote `remoteHiddenSeats` includes every remote motion key, including a sitting rest at a sit spot (PRE-09 sittable items). That is still "off-seat" and `vacant` is right.
- Hidden-by-other-walk-in (PRE-07) remote walks use the same `walkHidden` path, so the split must not move them.
- Follow elements outside the canvas stacking context: `isolate` is on the scroll container. Overlay z-index must stay below open tags (`z-30`) and above the tint (`isolate` and DOM order).
- Own-character camera follow (`followOwn`) already runs per frame. The tag transform must be set in the same callback so it does not lag the canvas by a frame.
- Hover-tag and `layoutTags` run per render. Do not add per-frame state.

**Open questions for the planner**
1. Vacant during transitions: all of the own or remote motion (default, matches the current hidden set) or only once off-seat?
2. Follow tag: display-only (recommended) or interactive?
3. Reduced motion: no walks, so the character jumps to its rest tile. The tag just takes the rest position (no animation).
4. Does the follow tag show the seat code and status dot, or the name only like `NameTag`?
5. Should `seatLabel` for the seat button gain a new "present, away from seat" state in `roomlayoutCopy.presence` (UI copy in `src/ui/copy/`)?

Files: /home/user/simap/src/lib/sprites/walk.ts, /home/user/simap/src/lib/sprites/placement.ts, /home/user/simap/src/lib/sprites/move.ts, /home/user/simap/src/lib/sprites/remote.ts, /home/user/simap/src/ui/roomlayout/RoomMap.tsx, /home/user/simap/src/ui/roomlayout/SeatOverlay.tsx, /home/user/simap/src/ui/roomlayout/WalkLayer.tsx, /home/user/simap/docs/spec-v1.md (:1383).
