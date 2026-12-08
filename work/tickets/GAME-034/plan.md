Status: READY

# Plan — GAME-034: Away-from-seat look: empty chair with monitor on; tag and bubble follow the character

## Scope summary
- Spec PRE-06 (as amended), `docs/spec-v1.md:1383-1385`: "(PRE-09) A present member whose character stands or sits away from their seat still counts as present: the seat keeps the monitor on and shows the empty chair; the always-visible name tag follows the character, not the seat (OQ-121). The Online list and its count are unchanged."
- Spec PRE-09 *Drawing*, `docs/spec-v1.md:1568`: "A chat bubble (PRE-08) and the always-visible name tag (PRE-06, D80) follow the character's current position." Also `:1564`: "Name tags, chat bubbles, seat-state overlays and the VIS-05 tint stay above."
- Spec PRE-09 *Drawing*, `:1567`: "With `prefers-reduced-motion` the character jumps to the destination (own and others'), with no walk frames."
- OQ-121, `docs/spec-v1.md:2232-2233` (answered with the default, D152): "empty chair, monitor stays on, no tag at the seat (the tag follows the character); the member stays "present" in the Online list."
- D152 (`docs/spec-v1.md:2311`): "OQ-118 to OQ-126 answered with their defaults".
- Ticket AC2 (PRE-07 walk-ins): "Seats hidden by other members' walk-in (PRE-07) still draw as `away`."
- Out of scope (ticket): multi-tab re-sync (GAME-035).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | While a present member is away from their seat, the seat draws an empty chair with the monitor on | `placement.test.ts › presence view (PRE-06) › vacant seat: no avatar frames, same furniture frames as away, same screen ops as present`; `… › vacant seat: no idle entry, pulses like present`; `move.test.ts › seatLook …`; `walk.test.ts › drawPresence vacant …`. Code read: `RoomMap` passes `drawn` (with `vacant`) to `buildDrawList`. |
| 1b | … and no tag at the seat | `SeatOverlay.test.tsx › vacant seat: no always-visible tag, no seat bubble, label ends "here, away from seat", no away ring` |
| 1c | The tag and bubble draw above the character and follow it | `follow.test.ts › followPoints: centre x and head top in screen px (bounds offset, zoom 1 and 2)`; `follow.test.ts › applyFollow writes transform and visibility`; `FollowTags.test.tsx › one aria-hidden tag per follower, bubble only with text`. Code read: `WalkLayer.draw()` calls `onFollow` on every draw (rAF frames and the layout-effect draw on `own`/`remote`/`bounds`/`zoom` change). Visual check: Ming, below. |
| 2 | Seats hidden by other members' walk-in (PRE-07) still draw as `away` | `walk.test.ts › drawPresence: away (walk-in) wins over vacant`; `move.test.ts › seatLook: a walk into a seat (hideSeat) and a walk-out are away`. Code read: `walkHidden` goes only to the `away` set in `RoomMap`. |
| 3a | The follow tag stays keyboard-reachable | `SeatOverlay.test.tsx › vacant seat keeps its real seat button with the member name and "away from seat" in the label`. Default Q2 below: the seat button is the keyboard target; the follow tag is display-only like `NameTag`. |
| 3b | … and does not re-render React per frame | `follow.test.ts › applyFollow …` (positions are written to element styles, no React involved); `FollowTags.test.tsx › markup carries no transform (positions are written imperatively)`. Code read: no `useState`/`setState` on the `onFollow` path in `RoomMap`, `WalkLayer`, `FollowTags`. |

## Ming verification after merge
- In a local or staging check-in view, at zoom 1× and 2×: walk the own character away from the seat (click a free tile), stand, sit on a sofa spot, then use "Back to my seat". The seat shows an empty chair with the monitor on the whole time. There is no tag at the seat. The name tag (and a chat bubble, after you post a message) stays above the character while it walks and while it rests.
- A second member (second browser) walks away from their seat. The first viewer sees the same look, and the tag follows that character.
- A second member checks in. During the walk-in their seat stays empty with the monitor off (unchanged).
- With reduced motion on, the tag jumps with the character.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/placement.ts` | Add `export type DrawnPresence = SeatPresence \| "vacant"`. Widen `art.presence` (`:203-204`) and `Seated.presence` (`:700`) to it. `:597` `lit` is also true for `vacant`. `:715` skips `vacant` like `away` (after `headY` at `:714`). Monitor screen and pulse (`:834-851`) are emitted for `present` **or** `vacant` seats, so that block must run for vacant seats too, which are not in `seated`. No idle entry for vacant seats (`:819` unchanged). | AC1: the static layer draws the chair with the monitor on and no character. | No |
| `src/lib/sprites/walk.ts` | `drawPresence(presence, hidden, vacant = EMPTY)` (`:303-312`) returns `Record<string, DrawnPresence>`. `vacant` applies only where `presence[seat] === "present"`; `hidden` → `away` is applied last, so away wins. Returns the same object when both sets are empty. The existing 2-arg call keeps working. | AC1, AC2 | No |
| `src/lib/sprites/move.ts` | Add `seatLook(m: Motion \| null): { seat: string; look: "away" \| "vacant" } \| null`, next to `ownHiddenSeat` (`:265-267`). It returns null when `ownHiddenSeat(m)` is null. It returns `away` when `m.walk` has `hideSeat !== null` (own check-in walk-in, own move-seat walk; `:344`, `walk.ts:192`) or `mode === "out"` (walk-out, `:362`, fade `:296-310`). Otherwise it returns `vacant` (free movement, `:230`; resting away). | Decides the walking case (Q1): only free movement is "away from seat". | No |
| `src/lib/sprites/follow.ts` (new) | Pure: `type Follower = { seatId; who: Who; frame: WalkFrame }`. `followPoints(followers, manifest, bounds, zoom)` → `{ seatId, x, y }[]` in stage px. x = `screenEdge(frame.x*TILE + TILE/2, bounds.x, zoom)`. y = `screenEdge(min op.y of walkerOps(manifest, who, frame.pose, frame.x, frame.y, frame.bob), bounds.y, zoom)`. `applyFollow(els, points, area)` writes `style.transform` (`translate3d(...)`) and `style.visibility` on structurally typed elements (`{ style: { transform: string; visibility: string } }`, no DOM import). Tag: centred, bottom 2 px above the head. Bubble: above the tag, x clamped into `[0, area.w - bubbleW]`, y clamped to ≥ 0. Elements without a point are hidden. | AC1c, AC3b; pure logic first (planner rule 6). | No |
| `src/lib/sprites/follow.test.ts` (new) | Unit tests, listed below. | R5 | No |
| `src/ui/roomlayout/WalkLayer.tsx` | New optional prop `onFollow?: (f: readonly Follower[]) => void`, added to `latest` (`:75-112`). In `draw()` (`:120-166`), build the followers: own = `cur.own` + `mine` (when non-null), remote = each `cur.remote` motion with `motionFrame(m, now)` (non-null). Call `onFollow` on every draw, before the `ok` check (positions do not depend on painting). | Per-frame positions for own **and** remote characters; resting characters are covered by the layout-effect draw (`:169-172`). | No |
| `src/ui/roomlayout/FollowTags.tsx` (new) | `"use client"`. Props: `seats: { id; name; bubble?: string }[]` and a `store` ref object `{ els: Map<string, {tag, bubble?, bubbleW}>; points: FollowPoint[] }`. Renders per seat a NameTag-styled `<span aria-hidden>` (dot + name, `pointer-events-none absolute top-0 left-0 z-10`, `invisible` until placed) and, when there is text, a bubble (`z-20`, cloud body and tail reused from `SeatOverlay`, tail pointing down). Callback refs fill `store.els`. A `useLayoutEffect` on every render calls `applyFollow(store.els, store.points, area)`, so newly mounted elements get the last known position. No state. | AC1c, AC3b | No |
| `src/ui/roomlayout/FollowTags.test.tsx` (new) | Static-markup tests, listed below. | R5 | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | New prop `vacant?: ReadonlySet<string>`. `named` (`:164-166`) drops vacant seats. The seat bubble block (`:286-297`) skips vacant seats. The seat label (`:189-191`) passes `offSeat` for vacant seats. Export the cloud pieces for reuse: `CloudTail`, plus a new `CloudBody({ text })` extracted from `Bubble` (`:90-108`), plus `bubbleWidth(text)` (`:73`). `Bubble` renders exactly as today. | AC1b; one bubble look | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Add the vacant tests. | R5 | No |
| `src/ui/roomlayout/RoomMap.tsx` | Replace `hidden` (`:267-281`). Compute `looks` from `seatLook(ownMotion)` and `seatLook` over `remote.motions.values()`, keyed by value (as `remoteHiddenKey` today). `away = walkHidden ∪ looks.away`, `vacant = looks.vacant`. `drawn = drawPresence(presence, away, vacant)`. Remove the now-unused `ownHiddenSeat`/`remoteHiddenSeats` imports if unused. Add `followStore = useRef(...)`. `onFollow` on `<WalkLayer>` (`:471-489`) computes `followPoints(f, atlas.manifest, list.bounds, effective)`, stores them in `followStore.current.points` and calls `applyFollow`. Render `<FollowTags>` after `<SeatOverlay>` (`:510-525`), only with `presenceView`, for the seats in `vacant` (name from `seatViews`, bubble from `presenceView.bubbles`). Pass `vacant` to `SeatOverlay`. | Wiring of AC1–AC3 | No |
| `src/ui/copy/roomlayout.ts` | `presence.seatLabel(code, state, name, presence, offSeat?: boolean)` (`:43-44`): with `offSeat`, the label ends `here, away from seat`. | AC3a accessible name (UI copy in `src/ui/copy`, D36) | No |
| `src/lib/sprites/placement.test.ts`, `src/lib/sprites/walk.test.ts`, `src/lib/sprites/move.test.ts` | Add tests, listed below. | R5 | No |

No High path is touched.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `walk.test.ts › drawPresence marks present off-seat seats vacant; absent seats stay as they are` | AC1. `{a: present, b: away}` with vacant `{a, b}` gives `{a: vacant, b: away}`. |
| `walk.test.ts › drawPresence: away (walk-in) wins over vacant; same object when both sets are empty; undefined stays undefined` | AC2, memo stability |
| `move.test.ts › seatLook: null at the seat with no walk` | Q1 rule |
| `move.test.ts › seatLook: standing or sitting away, and a free move walk (incl. walking back to the seat), are vacant` | AC1, Q1 |
| `move.test.ts › seatLook: a check-in walk-in, a move-seat walk (hideSeat) and a walk-out or fade-out are away` | AC2, Q1 |
| `placement.test.ts › presence view (PRE-06) › vacant seat: no avatar frames, same furniture frames as away, same screen ops as present` | AC1a (empty chair, monitor on). Extend `draw` at `:684-691` to accept `"vacant"`. |
| `placement.test.ts › … › vacant seat: no idle entry with idle on; screen pulses equal present with ambient on` | AC1a; vacant must not type or blink |
| `placement.test.ts › … › vacant without avatarSeed draws no screen` | edge: empty seat |
| `follow.test.ts › followPoints: centre x and head top in screen px (bounds offset, zoom 1 and 2)` | AC1c positioning |
| `follow.test.ts › followPoints: a standing frame's head is higher than a sitting frame's; bob lifts it` | AC1c |
| `follow.test.ts › applyFollow writes translate3d and visibility visible; unknown seats ignored; elements without a point hidden; bubble clamped inside the area` | AC1c, AC3b |
| `FollowTags.test.tsx › one aria-hidden pointer-events-none tag per follower with the name (Vietnamese diacritics intact)` | AC1c, AC3 (display-only), Domain focus |
| `FollowTags.test.tsx › a bubble only for a follower with text; z-index below the open tags (no z-30)` | AC1c, spec `:1564` |
| `FollowTags.test.tsx › markup carries no transform and starts invisible (positions are written imperatively)` | AC3b |
| `SeatOverlay.test.tsx › vacant seat: no always-visible tag, no seat bubble, label ends "here, away from seat", no away ring` | AC1b, AC3a |
| `SeatOverlay.test.tsx › vacant seat keeps its real seat button (data-map-seat, aria-haspopup)` | AC3a |
| `SeatOverlay.test.tsx › bubbles: existing tests unchanged` (pass with the extracted `CloudBody`) | refactor safety |

## Approach
1. `placement.ts`: add `DrawnPresence` and the vacant branches. Run the existing presence and golden tests; they must not change.
2. `walk.ts` `drawPresence` with the third set. `move.ts` `seatLook`. Tests.
3. `follow.ts` (pure, `src/lib`, imports only lib: `walk.ts` `walkerOps`, `zoom.ts` `screenEdge`, `placement.ts` `TILE`). Tests.
4. `SeatOverlay.tsx`: `vacant` prop, label, extract `CloudBody`/`bubbleWidth`. Copy change.
5. `FollowTags.tsx`. `WalkLayer` `onFollow`. `RoomMap` wiring: the away/vacant split, the follow store, `FollowTags` after `SeatOverlay` so it stacks above the tint.
6. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- R1: new UI code is in `src/ui/**` and imports only `@/lib/**`. `follow.ts` is pure lib code with no DOM types. `pnpm check:layers` enforces this.
- R4: GAME-035 behaviour (own entry adoption, remote walk-outs) is not touched.
- R5: tests above.
- D36: the new label text is in `src/ui/copy/roomlayout.ts`.

Per-frame work: `onFollow` does a fixed `translate3d` write per element. There is no `layoutTags` collision for followers, so a follow tag may overlap a static tag (accepted, consult). React re-renders only when the set of vacant seats, a name or a bubble text changes.

## Specialist input used
- frontend-developer 1, 2 (drawn-only `vacant`, `drawPresence` with two sets, away precedence, same-object): **adopted**. `DrawnPresence` lives in `placement.ts` rather than `walk.ts`, because `walk.ts` already imports from `placement.ts` (no cycle).
- frontend-developer 3 (placement: skip the character, monitor and pulse on, no idle): **adopted**, with file:line confirmed (`:597`, `:715`, `:819`, `:834`).
- frontend-developer 4 / ux-architect 3 (separate set rather than overloading `presence` for the overlay; label still "present"): **adopted** as `vacant` prop. Raw `presence` still goes to `SeatOverlay`, so walk-in seats keep today's overlay behaviour.
- frontend-developer 5 / ux-architect 4 (ref + transform, a `Map<seatId, el>`, a per-frame callback for own and remote, a fixed offset): **adopted**. Changed: `onFollow` fires from every `draw()`, which already runs in the layout effect on `own`/`remote`/`bounds`/`zoom` changes. That covers resting characters without a second effect.
- frontend-developer 6 / ux-architect 5 (display-only follow tag; the seat button stays the keyboard target): **adopted as default Q2**. ux-architect's alternative (a focusable follower) is rejected for now: it adds a second, moving tab stop per member.
- frontend-developer risk "vacant during lead/tail would duplicate": **rejected as a risk**. `vacant` draws no character, so a walk-layer sit or stand transition at the seat shows over an empty chair, exactly as `away` does today.
- frontend-developer default Q1 "vacant for the whole motion": **adopted with one refinement**. Own walks into a seat (`hideSeat`: check-in walk-in, move-seat) and walk-outs stay `away`. Today these draw `away`, and the member is arriving or leaving, not away from their seat.
- ux-architect open question (sofa sit spot = off-seat): **yes**. A remote or own `sit` rest is `vacant`.
- frontend-developer test "frame callback does not call setState": **replaced** by tests of the pure `applyFollow` plus code read. The test setup has no DOM (`renderToStaticMarkup` only, no testing-library), so mounting and counting renders is not available.

## Assumptions
- Remote motions all come from `moveTo` with `hideSeat: null` (`remote.ts:61-67`), so every remote motion of a present member is `vacant`. Other members' walk-ins come from `useWalks` (`walkHidden`) and stay `away`.
- The follow bubble always draws above the follow tag (clamped to the top edge). It does not flip below like the seat bubble, because flipping per frame would need a DOM change mid-walk.
- The follow tag shows the name and a filled dot like `NameTag` (Q4 default). No seat code.
- While another member's walk-in runs, their raw `presence` is `present`, so `SeatOverlay` keeps showing their seat tag as today. Unchanged and out of scope.
- **Overlap with GAME-035** (built after this ticket, so GAME-035 rebases on it):
  - `src/ui/roomlayout/RoomMap.tsx`: GAME-035 threads the own entry through `useOwnSync` (`:214-224`); this ticket edits `:267-281`, `:471-489` and `:510-525`. These are separate hunks, but it is the same file.
  - `src/lib/sprites/move.ts`: GAME-035 may add `adoptRemote` and touch `presenceMove`; this ticket only adds `seatLook` near `:265`.
  - `src/lib/sprites/walk.ts`: GAME-035 may generalise `splitOwn` / `startWalks`; this ticket only edits `drawPresence` (`:303-312`).
  - Behaviour: GAME-035's remote walk-outs (mode `"out"`) and cleared positions resolve to `away` here, via `seatLook` and the `presence === "present"` guard, so they need no change for the seat look. GAME-035 keeps `remoteHiddenSeats` working (its consult), but this ticket no longer calls it from `RoomMap`. GAME-035 should hide seats through `seatLook` / the remote motions map.
  - This ticket does not touch `remote.ts`, `remoteMove.ts`, `ownMove.ts`, `useWalks.ts` or `usePositions.ts`.

## Blocking questions
None block the plan: it is READY on the defaults below, which are listed for the batch approval round.
1. **When does the seat look vacant during a walk?** Default: from the moment the character starts a free walk away from the seat until it sits back down, including the walk back and the sit/stand transitions. Walks into a seat (check-in walk-in, move-seat) and walk-outs keep today's `away` look. Alternative: vacant only while resting off-seat.
2. **Follow tag: display-only or interactive?** Default: display-only (`aria-hidden`, no pointer events, like today's name tag). The seat button stays the keyboard and click target, and its label says "here, away from seat". Alternative: a second focusable button that moves with the character and opens the seat detail.
3. **Seat button label for an away-from-seat member.** Default: "Seat A1, Occupied, Name, here, away from seat". Alternative: keep "here".
4. **Follow tag content.** Default: name and dot only, like the always-visible tag. Alternative: add the seat code.

## Split proposal
None. Estimate: about 250 product lines plus about 200 test lines.
