Status: READY

# Plan — GAME-042: Hearts when someone clicks a pet

Fast lane (Size S, Gate none): no consult. Batch 2026-12-17-3, built after GAME-041.1 and rebased on it.

## Scope summary
- Spec VIS-08 phase 2 (spec §10 line ~3448): "VIS-08 phase 2 (hearts on click, Admin-uploaded pets) is approved (Ming, 2026-12-16)". D208.
- Ticket Scope: "Pets become reachable by click/tap and keyboard on the check-in map; hearts overlay; reduced motion: a static heart." and "Decide at planning whether hearts are local only (default) or shared with the room".
- D78: "Presence is display-only"; pets never touch presence data (spec VIS-08 problem statement: "without touching presence data (D78)").
- Out of scope (ticket): pet names typed by members; sounds.

Decision taken (default, see Decisions for Ming): hearts are local only. No API, no table, no realtime message, no stored data.

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | Click, tap or keyboard on a pet shows hearts above it for a short time. | `PetHearts.test.tsx › click shows hearts, gone after HEART_MS` (fake timers); `› Enter and Space (keyboard click) show hearts`; `› a second click restarts the burst`; `pet-hearts.test.ts` timing cases. Local run: pet on check-in map, click, Tab + Enter. |
| 2 | Reduced motion respected; no data stored (D78). | `PetHearts.test.tsx › reduced motion renders one static heart, no animation class`; grep of the diff: no `fetch`, `apiFetch`, `localStorage`, `sessionStorage`, no route file. |
| 3 | Seat clicks and walking still work as before. | Existing `RoomMap.test.tsx` and `RoomMapSection.test.tsx` stay green unchanged; new `RoomMap.test.tsx › a click on a pet does not start a walk`, `› a click on the floor beside a pet still walks`, `› a seat button still opens on a click where a pet box overlaps it` (DOM order: pet layer before `SeatOverlay`); `pet-hit.test.ts` for geometry. |

## Ming verification after merge
- Real touch device: tap a pet (hit box is at least 24 px), hearts show, a tap on a nearby seat or floor tile still works.
- Screen reader (VoiceOver or NVDA): Tab reaches "<Name>'s pet", activating announces "<Name>'s pet is happy".
- OS reduced motion on: one still heart for about 1.5 s, no movement.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/pet-hit.ts` (new, pure) | `petTargets(painters, ownSeatId)`: from the `kind: "pet"` painters of `layerPainters` (ids `pet:<seat>`, `petw:own`, `petw:remote:<seat>`; other `petw:<walkerId>` ids are skipped), the box of the pet's frame ops (shadow `pet.shadow` excluded) via `opsRect` (import from `./depth`), keyed by seat id, first one per seat wins. `petHitBox(rect, bounds, zoom, area, min = 24)`: screen box (uses `screenEdge`), grown around its centre to at least `min` px, clamped inside `area`. | One source for where a pet is (the drawn frames), no second position model | No |
| `src/lib/sprites/pet-hearts.ts` (new, pure) | `HEART_MS = 1500`, `startBurst(prev, seatId, now)` / `liveBursts(prev, now)` (immutable map seat id → start ms and a counter `n`), `heartSpecs(seed, n)` (3 hearts: deterministic dx, delay, from `fnv1a`). No `Math.random`. | Timing and layout testable without the DOM | No |
| `src/ui/roomlayout/PetHearts.tsx` (new) | Layer of one `<button type="button">` per seat view that has a pet, absolute, `invisible` until positioned; positions written straight to the elements by an `applyPetBoxes(store, boxes)` helper (same pattern as `FollowTags` / `applyFollow`, no React state per frame; re-applied in `useLayoutEffect` so a new mount gets the last boxes). `onClick` starts a burst (state: bursts map; one `setTimeout` per burst to `HEART_MS`, cleared on unmount and on restart). Hearts are `aria-hidden` children of the button (so they follow the pet), code-drawn inline SVG pixel hearts, class `pet-heart`. `reduced` prop: one static heart, no animation class. One `sr-only` `role="status"` text. Buttons have `aria-label` from copy, `focus-visible` ring, `cursor-pointer`. | The click, tap and keyboard target and the overlay | No |
| `src/ui/roomlayout/WalkLayer.tsx` (l. 24–62 Props, 99–145 `latest`, after l. 203) | New optional prop `onPets?: (t: readonly PetTarget[]) => void`, added to `latest`; in `draw()` after `layerPainters`, `cur.onPets?.(petTargets(painters, cur.own?.seatId))`; in the `!ok` branch call `cur.onPets?.([])`. The canvas stays `aria-hidden` and `pointer-events-none`; nothing else changes. | The pet positions come from the same draw as the pixels | No |
| `src/ui/roomlayout/RoomMap.tsx` (imports l. 37–68; `followStore` near l. 402; `onFollow` l. 620; WalkLayer props l. 662–684; render before `<SeatOverlay` l. 723) | `petStore = useRef(newPetStore())`; `onPets` converts targets with `petHitBox` and calls `applyPetBoxes` (no state); pass `onPets` to `WalkLayer`; render `<PetHearts>` only when `presenceView` is set, before `SeatOverlay` (so a seat button wins on overlap, and `onStageClick` ignores clicks inside it through its existing `insideControl` check, l. 601); pass `reduced` (already l. 246), the seat views' pets and owner names (`seatViews[id].name`, fallback `roomlayoutCopy.presence.unnamed`) and `own` seat id. | Mounts the layer without changing seat, floor or walk handling | No |
| `src/ui/copy/pets.ts` (new) | `petsCopy`: `label(name)` = `${name}'s pet`, `happy(name)` = `${name}'s pet is happy` (D36). | UI copy lives in `src/ui/copy/` | No |
| `src/app/globals.css` (next to the confetti block, l. 204–223) | `.pet-heart` rise and fade keyframes, `1500ms ease-out both`, inside `@media (prefers-reduced-motion: no-preference)`; outside it no animation. | Hearts animation | No |
| Tests (below): `src/lib/sprites/pet-hit.test.ts`, `src/lib/sprites/pet-hearts.test.ts` (new), `src/ui/roomlayout/PetHearts.test.tsx` (new), `src/ui/roomlayout/RoomMap.test.tsx` (edit) | New cases | R5 | No |

No High path is touched (no migration, auth, config, Docker or workflow file). No `src/server/**`, no `src/app/api/**`, no `src/lib/**` change that `pnpm check:layers` would object to (`pet-hit.ts` and `pet-hearts.ts` import only lib).

## Data model / migration
None.

## API contract
None. Hearts are local only; no endpoint, no security surface.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pet-hit.test.ts › one target per seat from pet and petw:own and petw:remote painters` | Id mapping, `own` → `ownSeatId` |
| `› skips shadow ops and non-pet painters, and unknown petw walker ids` | Box is the pet frame only |
| `› returns nothing for a pet painter with no ops` | Missing frame |
| `› petHitBox grows a 16 px box to 24 px around its centre at zoom 1` and `› scales with zoom without growing past it` | Min tap target |
| `› petHitBox clamps inside the area at the map edge` | Edge pets |
| `pet-hearts.test.ts › startBurst records the start and bumps n; a second start restarts` | Restart |
| `› liveBursts drops a burst at HEART_MS and keeps one just before` | Overlay timing (boundary) |
| `› heartSpecs is deterministic per seed and n, three hearts, offsets inside ±8 px` | Layout |
| `PetHearts.test.tsx › renders one button per seat with a pet, hidden until positioned` | Mount, a11y name |
| `› click shows hearts, and they are gone after HEART_MS` | AC1 |
| `› keyboard: focus then Enter and Space show hearts` | AC1 |
| `› second click restarts and does not stack` | Restart |
| `› announces "<Name>'s pet is happy" in the status region; hearts are aria-hidden` | Screen reader |
| `› reduced motion: one static heart without the animation class, still gone after HEART_MS` | AC2 |
| `› unnamed owner falls back to the unnamed copy` | Empty name |
| `› unmount clears the timer` | No leak |
| `› no network call on click` (spy on `fetch`) | AC2, D78 |
| `RoomMap.test.tsx › a click on a pet does not start a walk or show a cue` | AC3 |
| `› a click on the floor next to a pet still sends the walk intent` | AC3 |
| `› the pet layer is rendered before the seat overlay (a seat button wins on overlap)` | AC3 |
| `› no pet layer without presenceView` | Rooms without presence unchanged |

## Approach
1. Pure first: `pet-hit.ts`, `pet-hearts.ts` with tests (R5).
2. `PetHearts.tsx` and copy; positions are written to the DOM like `FollowTags` so a walking pet's box moves with it at the draw rate and no React state runs per frame.
3. `WalkLayer` reports targets from the painters it just drew; `RoomMap` wires store, layer and `reduced`.
4. How a pet is reached: native `<button>` elements over the canvas (the canvas stays `aria-hidden` and `pointer-events-none`). Click, tap, Enter and Space come from the browser; no canvas hit-testing and no pointer handler on the stage.
5. No stolen clicks: the stage handler ignores clicks inside any button (`insideControl`), so a pet click never walks; the box covers only the pet (at least 24 px), the layer sits before `SeatOverlay`, so a seat button paints over it where they overlap. Everywhere else the click reaches the stage and walks as before. A pet with no drawn frame has no box (hidden, so not focusable).
6. Screen reader: tab stop named "<Name>'s pet" (button role); on activation a polite `role="status"` says "<Name>'s pet is happy". Hearts are `aria-hidden`. Tab order: pet buttons come before the seat buttons (DOM order is what makes seats win on overlap).
7. Reduced motion: `reduced` (existing `useReducedMotion`) gives one static heart for `HEART_MS`; no transform or opacity animation; CSS keyframes only under `no-preference` as a second guard.
8. Rules: R1 (ui imports lib via `@/`, no server), R3 (no config), R4 (nothing beyond the list), D36 copy file, D78 nothing stored.

## Specialist input used
None (fast lane).

## Decisions for Ming
1. **Local or shared hearts.** Default: local only (each browser shows hearts only for its own click; others do not see them). Shared hearts would need an API route and a realtime message plus rate limits and a security review; it is a separate ticket if wanted.
2. **Whose pets can be clicked.** Default: every visible pet on the check-in map (own and others'), not only the own pet.
3. **Tab order.** Default: one tab stop per visible pet, placed before the seat buttons. With many pets in a room this adds stops; an alternative (one stop for "pets" with arrow keys inside) costs more code and is not planned.
4. **Hearts duration and look.** Default: 1.5 s, 3 small pixel hearts rising about 14 px; reduced motion: one still heart for 1.5 s.

## Assumptions
- Hotspots shared with GAME-041.1 (built first; this ticket rebases on it): `src/ui/roomlayout/RoomMap.tsx` (it memoises the `pets` input and changes the pet rest wiring around l. 257–263, 485–491 and l. 671; this ticket edits other lines, a textual rebase only) and `src/ui/roomlayout/WalkLayer.tsx` (it adds timer keys and sleep for off-seat rests; this ticket only adds a prop and one call in `draw()`). This ticket reads, but does not edit, `src/lib/sprites/depth.ts` and `pet.ts` (also GAME-041.1's); `petTargets` depends on the painter ids `pet:<seat>`, `petw:own`, `petw:remote:<seat>`. If 041.1 renames or adds painter ids for off-seat rests, the implementer updates the mapping in `pet-hit.ts` and its tests after the rebase.
- The seat button stacking relies on `SeatOverlay` buttons having no z-index (`SeatOverlay.tsx` l. 333); if 041.1 changes that, re-check.
- Pets show only on maps with `presenceView` (OQ-255), so hearts do too.
- Keyboard walking is not bound to Enter or Space, so a focused pet button does not start a walk (the implementer confirms with `grep onKeyDown` in `src/ui/roomlayout`; none found).
- Pet name is not shown; label uses the owner's name (pet names by members are out of scope).

## Blocking questions
None.

## Split proposal
None. About 250 changed lines including tests.
