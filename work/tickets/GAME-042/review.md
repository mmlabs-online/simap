## Attempt 1 — 2026-12-17
Verdict: REWORK

Scope reviewed: `git diff claude/keen-ride-a9979z..ticket/GAME-042` (implementation commit 2af7180b, on top of GAME-041.1 / PR #506).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format".
- `pnpm typecheck`: first run exit 2. The cause was the environment, not the diff: the stale generated `.next/dev/types/validator.ts` still pointed at the implementer's deleted temp page (`TS2307 Cannot find module '../../../src/app/dev/pettmp/page.js'`). After deleting the gitignored `.next/dev/types`, exit 0.
- `pnpm check:layers`: exit 0, no violations.
- `pnpm test` (full run, after the token fix): exit 0, "Test Files 983 passed | 1 skipped (984)", "Tests 10334 passed | 7 skipped (10341)". This closes the impl-log gap where only part of the suite was re-run.
- `pnpm build`: first run exit 1 with the same stale `.next/dev/types` error. After clearing it, exit 0.
- Golden files: none in the diff (`git diff --name-only` has no golden, snapshot, png or json file).
- No API, network or storage use: grepping the diff for `fetch|apiFetch|localStorage|sessionStorage|indexedDB` finds only test spies and assertions. No route file and no migration. In the browser, a pet click made 0 `apiFetch` calls and 0 extra requests.
- Browser check (reviewer). I used a temporary page `src/app/dev/pettmp9` with `RoomMap`, `presenceView`, a `move` handle and pets on 5 seats in all rotations, run on `next dev` with Playwright and headless Chrome at deviceScaleFactor 1. I deleted the page and stopped the server afterwards (`git status` clean). Results:
  - Motion on: all 5 pet buttons are visible at 32x32 (zoom 2). Over each pet box, `elementFromPoint` returns the pet on 256 of 256 sampled points.
  - Clicking a pet showed 3 hearts with the `pet-heart` class and the status text "Lan's pet is happy". It did not start a walk: no `.move-marker-ring`, `onAwayChange` not called, `onSelect` not called. After 1.9 s there were 0 hearts and the status was empty.
  - Clicking the floor 14 px to the left of a pet started a walk: a marker appeared and `onAwayChange(true)` was called.
  - Forcing a pet box over seat A1: `elementFromPoint` returned the seat button, and the click called `onSelect("A1")` with no hearts. The seat wins.
  - Tab order: the "Room map" region, then the 5 pet buttons, then the seat buttons. The focus ring is `solid 2px rgb(122,145,92)` (`--color-focus`).
  - Space and Enter on a focused pet showed hearts and did not walk.
  - **Reduced motion (`reducedMotion: "reduce"`): every pet button had `visibility: hidden` and a 0x0 box, while the screenshot shows the pets drawn on the map. No pet can be clicked or tabbed to.** See Issue 1.

### Acceptance criteria
- [ ] 1. Click, tap or keyboard on a pet shows hearts above it for a short time. This works with motion on: `pet-hearts.test.ts › createHearts` cases pass, and the browser run above shows it. It FAILS for users with reduced motion and when idle animation has failed (`idleFailed`): seated pets cannot be reached at all. See Issue 1.
- [ ] 2. Reduced motion is respected and no data is stored (D78). The no-storage part is met: no fetch or storage in the diff, `pet-hearts.test.ts › dispose clears the timers, and a click makes no network call`, and 0 calls in the browser. The reduced-motion part FAILS: the "one static heart" path (`PetHearts.tsx:84`, `:109-112`) cannot be reached for seated pets because their buttons never get a box. See Issue 1.
- [x] 3. Seat clicks and walking still work as before. Evidence:
  - The existing `RoomMap.test.tsx` cases are unchanged and green, and the full suite passes.
  - `RoomMap.test.tsx › the pet layer is rendered before the seat overlay`.
  - The code guarantees it: `RoomMap.tsx:635` (`insideControl` uses `closest("button, a, [role=button]")`) together with `move-input.ts:111` (`if (a.insideControl) return { kind: "none" }`) means a click that lands on a pet button, or on its `pointer-events-none` hearts, never walks. The box only covers the pet (`pet-hit.ts:44-65`), so floor clicks elsewhere reach the stage unchanged. `<PetHearts>` renders before `<SeatOverlay>` (`RoomMap.tsx:770-779`), and neither sets a z-index, so the seat paints on top.
  - Verified in the browser (above).

### Issues
#### Issue 1 — 🔴 blocker — correctness / accessibility (AC1, AC2)
- **Where**:
  - `src/ui/roomlayout/RoomMap.tsx:665-674`: `onPets` is the only source of pet boxes.
  - `src/ui/roomlayout/WalkLayer.tsx:223`: boxes come only from the painters `WalkLayer` draws.
  - Compare `src/lib/sprites/placement.ts:814-818` and `:1035`.
- **Expected**: Every pet visible on the check-in map can be clicked, tapped and reached by keyboard. With reduced motion, a click shows one static heart. The plan says so (Approach 7, "Ming verification after merge: OS reduced motion on: one still heart for about 1.5 s").
- **Actual**: When `art.idle` is off, seated pets are drawn by the static canvas (`placement.ts:818` `petStatic.push(...)`) and are not passed to `WalkLayer` (`pets: idlePets` only when `art.pets && art.idle`, `placement.ts:1035`). `art.idle` is off whenever `idleOn` returns false: `reduced` or `idleFailed` (`idle.ts:105-107`, `RoomMap.tsx:439-443`). In those cases `petTargets` never sees a `pet:<seat>` painter, `applyPetBoxes` never gives the button a box, and the button keeps `invisible` (`PetHearts.tsx:95`). The pets are on screen but cannot be clicked, tapped or tabbed to. The `reduced ? 1 : 3` branch is reachable only for an own or remote pet that `WalkLayer` draws off the seat. I reproduced this in the browser: with `reducedMotion: "reduce"`, both pet buttons were `visibility: hidden` at 0x0.
- **Fix instruction**:
  1. Give statically drawn pets boxes too.
     - Add a pure helper in `src/lib/sprites/pet-hit.ts`, for example `staticPetTargets(rests: readonly PetRest[], manifest)`. It returns `{ seatId, rect }` from `opsRect(petOps(manifest, rest, false))` without the `pet.shadow` op. Use the same rect the static layer paints.
     - In `RoomMap.tsx`, build the list of seats whose pet the static layer drew. These are the present seats with a pet rest when `idleEnabled` is false. Expose that set from the draw list: either add `staticPets?: PetRest[]` next to `pets` in `placement.ts`, or derive it from `list.petRests` plus `drawn` presence. List the extra file under `Out-of-plan files` if you touch `placement.ts`.
     - Feed these boxes into the pet store in a `useLayoutEffect` keyed on the list, zoom and bounds.
     - Merge them with what `onPets` reports, rather than letting either overwrite the other. `WalkLayer` can be mounted under reduced motion for an own or remote off-seat pet, and its `onPets` call must not hide the static ones. Its unmount `onPets([])` must not hide them either.
  2. Add tests:
     - `pet-hit.test.ts`: `staticPetTargets` returns the frame rect for a rest and nothing for a missing frame.
     - A test for the merge: static boxes survive an `onPets([])` and an `onPets([own])`. Keep the merge in a pure function in `pet-hit.ts` or `PetHearts.tsx` so it is testable without a DOM.
  3. Re-run the browser check with `reducedMotion: "reduce"` and record it in impl-log: the pet buttons are visible at 24 px or larger, and a click shows exactly 1 heart without the `pet-heart` class.

### Rules (CLAUDE.md)
- R1: no violations (`pnpm check:layers` is green; `pet-hit.ts` and `pet-hearts.ts` import lib only, and `PetHearts.tsx` imports lib and copy).
- R2, R6, R7: not touched (no migration, no server, no route).
- R3: no config, secrets or env.
- R4: every changed file is in the plan's file list. The `createHearts` controller in `pet-hearts.ts`, a planned file, is a justified deviation (impl-log, "Deviations").
- R5: checks are green, but AC1 and AC2 fail for reduced motion (Issue 1).

  On the missing DOM tests: walk vs pet click, floor click next to a pet, keyboard, and reduced-motion render have no unit test because there is no jsdom. Adding jsdom would change the stack (Ming decides), so their absence alone does not block. The code guarantees the first three structurally (`insideControl` at `RoomMap.tsx:635` and `move-input.ts:111`, native `<button type="button">`, DOM order before `SeatOverlay`), and the browser run confirms them. The fourth (reduced motion) is the one the browser run shows broken. Its fix must come with pure tests (Issue 1 step 2), because the SSR source-string assertion in `PetHearts.test.tsx:60-62` (`toContain("reduced ? 1 : 3")`) did not catch it.
- D36: copy is in `src/ui/copy/pets.ts`. Design tokens: `text-danger` and `outline-focus` resolve to `--color-danger` and `--color-focus` (`src/styles/tokens.css:34,38`). No raw hex in the diff, and the `check-tokens` test passes in the full run.
- Pet painter ids: after GAME-041.1, `depth.ts` makes `pet:${seatId}` (`depth.ts:101`) and `petw:${id}` (`depth.ts:139`). That `id` is a walker id (one-off walks, which have no seat and are skipped correctly), `remote:<seat>` (`depth.ts:239`) or `own` (`depth.ts:244`). `pet-hit.ts:25-27` maps all three seat-bearing forms. Every pet drawn by `WalkLayer` is covered; the gap is only the pets drawn on the static canvas (Issue 1).
- Accessibility (motion on):
  - Button names come from copy ("Lan's pet").
  - The polite `role="status"` `sr-only` line is always mounted (`PetHearts.tsx:121-123`).
  - Hearts are `aria-hidden` (`:101`), and the SVG is also `aria-hidden` (`:30`).
  - Pets come before seats in the tab order (plan Decision 3).
  - The hit box is at least 24 px (`petHitBox`, tested; 32 px at zoom 2 in the browser).
  - The `focus-visible` 2px outline in the focus token was confirmed in the browser.
  - A hidden button is not focusable (`invisible` = `visibility: hidden`).
- Performance (VIS-05): `onPets` runs on every draw: rAF during walks, and otherwise only when the timer key changes. Each call allocates a few small arrays, Maps and box objects per pet (`pet-hit.ts:21-37`, `RoomMap.tsx:668-673`, `PetHearts.tsx:15`), and `applyPetBoxes` writes `left/top/width/height` and toggles `invisible` on every call, without comparing to the last value (`PetHearts.tsx:14-25`). That is the same pattern as `applyFollow` (`follow.ts:66-`). Chrome does not invalidate style for an unchanged inline value, `classList.toggle` with an unchanged state is a no-op, and N is the number of pets in the room (small). No React state changes per frame. Not a blocker; see Nits.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `PetHearts.tsx:14-25`: `applyPetBoxes` could skip writes when the box is unchanged (compare with `store.boxes.get(id)` before it is replaced) and drop the `new Map(boxes)` copy on the hot path. This would be cheap insurance for VIS-05.
- 💭 `PetHearts.tsx:76-79`: a second click on the same pet during a burst sets the same `said` string, so screen readers do not announce it again. This is acceptable for "local hearts" but could be made to re-announce (clear, then set, or append the burst counter in a visually hidden way).
- 💭 If a pet button has focus when its pet stops being drawn (`invisible`), focus drops to `body`. This is a rare edge case.
- 💭 `PetHearts.test.tsx:56-62` asserts source strings (`reduced ? 1 : 3`). Prefer behaviour checks on pure helpers when Issue 1 is fixed.

### Follow-ups (out of scope)
- A DOM test environment (jsdom plus testing-library) would let component click and keyboard cases be unit-tested. It is a stack change for Ming to decide (impl-log follow-up already notes it).
- A dev page that shows `RoomMap` with `presenceView`, pets and a `move` handle (and an `ApiFetchProvider` stub) would make browser checks of check-in map features repeatable. Today every reviewer builds a throwaway page.
- After deleting a temp page under `src/app/dev/`, delete `.next/dev/types` too. Otherwise the next `pnpm typecheck` and `pnpm build` fail on the stale validator (seen in this review).
