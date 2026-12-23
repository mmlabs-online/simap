Status: READY

# Plan — BUG-039: A character's name tag is clipped at the map's left or right edge

## Scope summary
- `ticket.md`, Expected: "The name tag (and status pill) stays fully inside the map area, as seat tags do (`tag-layout`)."
- `docs/spec-v1.md:2006`: "Name tags are **always visible** in the presence view (D80 amends D50 for this view only) and stay readable".
- `docs/spec-v1.md:2283`: "A chat bubble (PRE-08) and the always-visible name tag (PRE-06, D80) follow the character's current position."

### Root cause (confirmed)
- `src/lib/sprites/follow.ts:85-86`: `applyFollow` writes the tag at the raw head x (`put(e.tag, p.x, tagY)`); the tag element is centred by `-translate-x-1/2` (`src/ui/roomlayout/FollowTags.tsx:74`), so half of it leaves the canvas when `p.x < width / 2` or `p.x > area.w - width / 2`.
- `follow.ts:90-92`: the status pill has the same fault (element and the `pillRect` used by the emote).
- `follow.ts:104-107`: the emote layout is given an unclamped tag rect.
- Only the bubble is clamped (`follow.ts:96`).
- `applyFollow` is the only writer of follow tag positions. It is called from `src/ui/roomlayout/RoomMap.tsx:724` (`onFollow`, fed by every `WalkLayer` draw, `WalkLayer.tsx:200-208`: own and remote characters, walking or standing, reduced motion included) and from `FollowTags.tsx:44-46` (re-apply after each render, including the first one; markup carries no transform and starts `invisible`). Lobby and seat rooms share this path (`RoomMap.tsx:719`). Fixing `applyFollow` covers all of them.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A follow tag (name + status pill) of a character next to the left or right edge is fully inside the map | `follow.test.ts` tests 1-3 below; browser check (step 5) recorded in impl-log: at both edges, zoom 1 and 2, the `getBoundingClientRect()` of `[data-follow-tag]` and `[data-follow-pill]` lies within the `<canvas>` rect (0.5 px tolerance) |
| 2 | Bubbles keep their current clamp | Existing bubble assertions in `follow.test.ts` (`translate3d(0px, …)`, `translate3d(200px, 0px, 0)`, `translate3d(100px, …)`) pass unchanged |
| 3 | Seated tags and the placement golden snapshot are unchanged | The diff touches no `SeatOverlay.tsx`, `tag-layout.ts`, `placement.ts` or `__snapshots__/`; `pnpm test` green with `git diff --stat` showing no snapshot change |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/follow.ts` | Clamp tag and pill horizontally (CSS clamp in the written transform), pass clamped tag and pill rects to `emoteRect`, share one JS clamp helper with the bubble; update the doc comment (lines 63-68) | Root cause | No |
| `src/lib/sprites/follow.test.ts` | Regression tests; update the two assertions that expect a raw `translate3d` x for the tag (line 81) and pill (line 142) | R5 | No |
| `work/tickets/BUG-039/impl-log.md`, `work/tickets/BUG-039/screenshots/*` | Log, browser check output, before/after screenshots | UI PR rule | No |

`src/ui/roomlayout/FollowTags.tsx` (named in the ticket's technical notes) needs **no change**: the clamp uses the element's own rendered width through CSS, so the component passes nothing new.

Risk tier: **Medium** (`follow.ts` is in neither `high:` nor `low:` of `.github/risk-tiers.yml`; tests and `work/**` are Low). No High path, so no Ming plan approval (P2).

No overlap with the SIM-264 to SIM-267 batch: none of `RoomMap.tsx`, `SeatOverlay.tsx`, `WalkLayer.tsx`, `placement.ts` or their tests is touched.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| 1. `src/lib/sprites/follow.test.ts` › `BUG-039: a tag next to the left or right edge is clamped by its own width` (**write first; fails today**) | area 300x300; x=10 gives tag transform `translate3d(clamp(50%, 10px, calc(300px - 50%)), ${tagY}px, 0)`; same form with x=290. Today it is `translate3d(10px, …)` |
| 2. same file › `BUG-039: the pill is centred on the clamped tag` (fails today) | tagW 60, pillW 70: x=10 gives a pill x of `clamp(50%, 30px, calc(300px - 50%))`; x=290 gives 270px; x=150 keeps 150px |
| 3. same file › `BUG-039: the emote goes beside the clamped tag` (fails today) | x=10, y=200, tagW 60, bubbleW 100: emote transform `translate3d(62px, ${tagY - TAG_H / 2 - 14}px, 0)` (today x=42, under the shifted tag) |
| 4. existing tests in the file | Bubble clamp unchanged; mid-map emote positions unchanged; hidden-without-a-point unchanged |

The unit test sees the written string, not the layout. Geometry (and that the browser accepts the CSS expression; an invalid one is dropped silently) needs the scripted browser check in step 5.

## Approach
1. Add test 1, run it, record the failure in impl-log.
2. In `follow.ts` (lib only, R1):
   - JS helper for rects, the same rule as the bubble today (`follow.ts:96`) and seat tags (`tag-layout.ts:54-55`, `82`): `left = max(0, min(centre - w / 2, areaW - w))`. Use it for the bubble (identical output), the tag rect and the pill rect.
   - CSS helper for the centred elements: `clamp(50%, ${x}px, calc(${areaW}px - 50%))`. Inside `translate3d`, `%` is the element's own width, so this keeps the existing `-translate-x-1/2` box within `0..area.w` using the real rendered width. A tag wider than the map gets left edge 0 (CSS `clamp` lets the minimum win, as `max(0, …)` does).
   - `put` takes the x as a CSS length for tag and pill; bubble, emote and confetti keep px numbers.
3. Widths and cost. The tag has no set width (`FollowTags.tsx:74`, `whitespace-nowrap`), and `tagWidth` (`tag-layout.ts:40-43`) is only an estimate capped at 160 px, so clamping the tag with it would still clip long Vietnamese names. The CSS clamp needs no measurement, no `offsetWidth` and no `ResizeObserver`: it follows name changes and font loading by itself, at any zoom (tags are fixed screen px, D80). Per frame it is one string write, as today.
4. Bounds: `area` is the painted canvas (`canvasSize(list.bounds, zoom)`, `RoomMap.tsx:724` and `918`; stage div at `772`), not the scroll container. A tag scrolled out of the frame is scrolling, not this bug.
   - Pill: centre it on the clamped tag (`tagLeft + tagW / 2`, the estimate), as `layoutTags.pillFor` centres a seated pill on its tag (`tag-layout.ts:99-103`), then apply the CSS clamp with the pill's own width.
   - Emote: receives the clamped tag and pill rects, as seated emotes receive the placed tag.
   - Bubble, its `CloudTail` (positioned inside the bubble box, `FollowTags.tsx:108`), confetti (head point) and pets (canvas and `PetHearts`) do not depend on the tag's x, so shifting the tag does not move them.
5. Browser check and screenshots on `/dev/roommap-lobby` (`next dev`, Playwright; one-off script, not committed; recorded in impl-log):
   - The demo's fixed positions no longer put a character at a wall, so turn on "Pocketed door" and click a tile in column x=0 (below the door, for example 0,5), then in column x=9. The member is "Nguyễn Thị Hằng" (the longest demo name).
   - Check while walking and after standing still, at zoom 1 and 2, once with `reducedMotion: "reduce"`.
   - The demo has no status on lobby members: for the pill (and a very long name), edit `LobbyDemo.tsx` locally during the check and revert it before committing.
   - Before/after screenshots of the left-wall case (and right-wall after) in `work/tickets/BUG-039/screenshots/`.
6. Run the checks in `loop.config.md`.

### Seated tags, snapshot and hand-over
- Seated tags come from `layoutTags` through `SeatOverlay.tsx:287`, which already clamps to the area and excludes `vacant` seats (`:284`). Follow tags are not obstacles there. Neither file changes, so `placement.golden.test.ts.snap` cannot change.
- Sitting or standing next to a wall swaps a clamped seated tag for an unclamped follow tag today, so the tag jumps. After the fix both clamp to the same bounds, so that jump shrinks. Differences that exist today remain (seated tags can stack, shift sideways or truncate).

### Out of scope
- Top and bottom edges: the ticket covers left and right only; y is not clamped.
- Follow-ups: the emote layout uses the estimated, 160 px capped `tagW`, so beside a very long follow tag the badge can be partly covered (exists today, mid-map too).

## Specialist input used
None (size S, gate none, no consult files).

## Assumptions
- Unit tests assert the CSS expression; pixel correctness is covered once by the browser check, per the bug test level in `loop.config.md`.
- `clamp()` with `%` inside `translate3d` is supported by the browsers simap targets (evergreen).
- The pill's centring on the tag uses the estimated tag width, so at a wall it can sit a few px off the tag's exact centre (more for names over the 160 px cap); it is still fully inside the map.
- At a wall the tag is no longer centred on the head. This is intended, as for seat tags.
- No open ticket found that edits `follow.ts`.

## Blocking questions
None.

## Split proposal
None (about 20 source lines and 50 test lines).
