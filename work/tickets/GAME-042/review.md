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

## Attempt 2 — 2026-12-17
Verdict: REWORK

Scope reviewed: rework commit ccdafd7f (`src/lib/sprites/pet-hit.ts`, `src/ui/roomlayout/PetHearts.tsx`, `src/ui/roomlayout/RoomMap.tsx` and tests), on top of 2af7180b and GAME-041.1 (PR #506).

### Checks (run by reviewer, after the browser run and cleanup)
- `pnpm format:check`: exit 0, "All matched files use the correct format".
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "2488 files, no violations".
- `pnpm test` (full): exit 0, "Test Files 983 passed | 1 skipped (984)", "Tests 10338 passed | 7 skipped (10345)".
- `pnpm build`: exit 0.
- These match the impl-log claims.

### Attempt 1 blocker (static pets get no button): fixed
- `staticPetTargets` (`pet-hit.ts:46`) builds the box from the same `petOps(manifest, rest, false)` that the static layer paints (`placement.ts:818`), with the shadow left out.
- `RoomMap.tsx:678-682` picks the same set the static layer draws. The static layer draws a pet when the seat is `present` in `art.presence` (= `drawn`), idle is off and there is a rest (`placement.ts:814-818`). `RoomMap` uses `presenceView && !idleEnabled` and `drawn?.[seatId] === "present"` over `list.petRests`. So:
  - There are no boxes for absent or away seats.
  - There are none without `presenceView`, and `PetHearts` is not mounted then anyway (`RoomMap.tsx:782`).
  - There are none when idle is on, because those pets come from `WalkLayer`.
- No doubling: `mergePetBoxes` (`pet-hit.ts:59`) gives one box per seat key, and the live box wins. `PetHearts` renders one button per seat id, so a seat can never get two buttons. Off-seat own and remote pets are reported by `WalkLayer` under the owner's seat id. That seat is in `hidden` (`RoomMap.tsx:420`), so the static layer does not draw it there, and the box goes to the drawn pet. With idle off, `list.pets` is undefined and `restingPets` returns no seat pets. `WalkLayer`'s unmount `onPets([])` (`WalkLayer.tsx:159`) now clears only `live`.
- Tests: `pet-hit.test.ts › staticPetTargets` (frame rect, missing frame) and `› mergePetBoxes` (survives `[]` and an own-only report; not doubled). Both are green.
- Browser check with reduced motion: see below.

### Browser check (reviewer)
Setup:
- Temporary page `src/app/dev/pettmp42` with `RoomMap`, `presenceView`, a `move` handle (own seat A2), 6 seated pets in all rotations, zoom 2, and an `ApiFetchProvider` stub.
- `next dev` on 127.0.0.1, Playwright with headless Chromium at deviceScaleFactor 1.
- Afterwards I deleted the page and `.next/dev/types` and stopped the server. `git status` is clean.

**Reduced motion** (`emulateMedia({ reducedMotion: 'reduce' })`): **pass**.
- All 6 pet buttons are `visible` at 32x32. Over each box, `elementFromPoint` returns that pet on 256 of 256 sampled points.
- Clicking Lan's pet shows exactly 1 heart with 0 `.pet-heart` elements, and the status reads "Lan's pet is happy". It does not walk: 0 markers, `onAwayChange` not called, `onSelect` not called, 0 API calls. Everything is gone after 2 s.
- Enter and Space on a focused pet each show 1 still heart.
- Zoom 2 → 1: the boxes follow, 24x24 at `4,108` (was `16,224`), with 144 of 144 hit points.
- Setting A3 away hides its button. Setting it back shows the button again.
- A floor click beside a pet walks: a marker appears and `onAwayChange(true)` is called. After the walk, the own pet has 1 button at its new place (6 buttons in total, not doubled). Clicking it shows 1 heart and does not walk.

**Motion on** (regression check):
- At load, 6 buttons at 32x32 with 256 of 256 hit points.
- A pet click shows 3 `.pet-heart` hearts and the status text, and does not walk. They are gone after 2 s.
- Enter and Space work.
- A floor click beside a pet walks.
- Tab order: the region, then the 6 pet buttons, then the seats.
- With a pet box forced over seat A1, `elementFromPoint` returns the seat button and the click calls `onSelect("A1")` with 0 hearts. The seat wins, in both motion modes.
- The own pet button follows the walk.
- 0 network requests on clicks.
- **The zoom change fails.** See Issue 1.

### Acceptance criteria
- [ ] 1. Click, tap or keyboard on a pet shows hearts above it. This passes with reduced motion (above) and with motion on at the initial zoom. It FAILS with motion on after a zoom change: the buttons stay at the old place (Issue 1).
- [x] 2. Reduced motion is respected and no data is stored (D78). Evidence:
  - The browser run above: 1 still heart, no animation class.
  - `pet-hit.test.ts › staticPetTargets` and `› mergePetBoxes`.
  - Nothing in the rework diff fetches or stores data.
  - 0 requests in the browser.
- [ ] 3. Seat clicks and walking work as before. Seat-wins, a floor click next to a pet, and the keyboard all pass. With motion on, after a zoom change, a click on empty floor (where the stale pet button sits) shows hearts instead of walking (Issue 1).

### Issues
#### Issue 1 — 🔴 blocker — correctness regression introduced by ccdafd7f (AC1, AC3)
- **Where**:
  - `src/ui/roomlayout/PetHearts.tsx:28-37`: `applyPetBoxes` sets `store.boxes = boxes` for every seat, then skips the write when `prev.get(id)` equals the new box.
  - Together with `PetHearts.tsx:108-111`: an inline `ref` callback, so React detaches it (`els.delete`) and re-attaches it on every render.
- **Expected**: After a zoom change (or any re-render in which `WalkLayer` redraws in the same commit), each pet button moves to its pet's new box.
- **Actual**: In the commit that changes the zoom, the following happens:
  1. React detaches the `PetHearts` refs in the mutation phase.
  2. `WalkLayer`'s layout effect (`WalkLayer.tsx:257`, which depends on `zoom`) runs `draw` and then `onPets`, which calls `applyPetBoxes` (`RoomMap.tsx:685`). At this point `store.els` is empty, because `PetHearts` comes later in the tree, so nothing is written. `store.boxes` still becomes the new boxes.
  3. The refs re-attach.
  4. `PetHearts`'s layout effect (`:81`) calls `applyPetBoxes` again. `prev` already equals the new boxes and `el.style.width` is non-empty, so every write is skipped.

  The buttons stay at the old zoom's place for good. I watched for 15 s, and idle ticks produce the same boxes, so they are skipped too. Evidence:
  - React fiber read of the store at zoom 1: `live`/`boxes` = `{left:4,top:108,width:24}`, but the button style is `16px/224px/32px`.
  - With motion on at zoom 1, a click on the drawn pet A1 walks (marker, `onAwayChange(true)`), and a click on empty floor at the stale box shows 3 hearts.
  - Attempt 1's unconditional write did not have this problem. The PetHearts layout effect repaired it.
  - Reduced motion is not affected, because no `WalkLayer` draw happens in that commit.
- **Fix instruction**:
  - Base the skip on what the element actually shows, not on `prev`. For example, skip only when `el.style.left === \`${b.left}px\`` and the same holds for top, width and height. Alternatively, drop the skip, as in attempt 1.
  - Optionally make the ref callback stable, but the skip must still be correct when an element is attached after `store.boxes` was updated.
  - Add a case to `PetHearts.test.tsx` using its existing fake-element harness: call `applyPetBoxes` with `store.els` empty and `store.live` = box B, then add the element and call `applyPetBoxes` again. The element's style must equal B. Also: change `live` from A to B on the same element, and the style must update.
  - Re-run the browser check with motion on: zoom 2 → 1, and the button style must match the box. Record it in impl-log.

### Rules (CLAUDE.md)
- R1: `pnpm check:layers` is green. `pet-hit.ts` imports lib only (`./pet`, `./types`).
- R2, R3, R6, R7: not touched.
- R4: the rework touches only the files named in the attempt 1 fix instruction, and `placement.ts` is untouched. The skip-unchanged change in `applyPetBoxes` came from an attempt 1 💭 nit, and it is the source of Issue 1.
- R5: checks are green and the new pure logic has tests, but AC1 and AC3 fail in the browser (Issue 1).
- D36 and D78: unchanged and fine.

### Blockers from review agents
None (no trigger paths changed).

### Nits (do not block)
- 💭 `RoomMap.tsx:678-682`: `statics` is written to a ref during render. That works here, but rendering is not meant to have side effects. A `useMemo` keyed on `list`, `drawn`, `idleEnabled`, `effective` and `atlas` (assigned in a layout effect before `PetHearts`'s) would avoid recomputing `petOps` on every render.
- 💭 `PetHearts.tsx:108`: a stable ref callback per seat would avoid detaching and re-attaching on every render.

### Follow-ups (out of scope)
- These are carried over from attempt 1: a repeatable dev page with `RoomMap`, `presenceView`, pets, a `move` handle and an `ApiFetchProvider` stub, and a DOM test environment (Ming decides).

## Attempt 3 — 2026-12-17
Verdict: PASS

Scope reviewed: rework commit e6d11432 (`src/ui/roomlayout/PetHearts.tsx`, `src/ui/roomlayout/PetHearts.test.tsx`), on top of ccdafd7f, 2af7180b and GAME-041.1 (PR #506).

### Checks (run by reviewer, after the browser run and cleanup)
- `pnpm format:check`: exit 0, "All matched files use the correct format".
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "2488 files, no violations".
- `pnpm test` (full): exit 0, "Test Files 983 passed | 1 skipped (984)", "Tests 10339 passed | 7 skipped (10346)" (one more than attempt 2: the new case).
- `pnpm build`: exit 0.
- These match the impl-log "Rework 2" claims.

### Attempt 2 blocker (motion on: buttons stay at the old place after a zoom change): fixed
- Code path: in the zoom commit, `WalkLayer`'s layout effect (`WalkLayer.tsx:254`) draws and calls `onPets` (`WalkLayer.tsx:223`), which sets `store.live` and calls `applyPetBoxes` (`RoomMap.tsx:683-686`), possibly while the `PetHearts` refs are detached (`PetHearts.tsx:113-116`). `PetHearts`'s own layout effect (`PetHearts.tsx:85-87`) runs after it in the same commit (later sibling, `RoomMap.tsx:783`) and calls `applyPetBoxes` again. The skip now compares the box to the element's own inline `left/top/width/height` (`PetHearts.tsx:34-42`), not to the previous `store.boxes`, so a re-attached element that still shows the old box is always rewritten. The stale-`prev` comparison is gone.
- Regression test: `PetHearts.test.tsx:54-67` (`› applyPetBoxes positions a button attached after the same boxes were applied`). The reviewer ran this case against ccdafd7f's `PetHearts.tsx` (temporary copy, removed afterwards): it FAILS there (style `{}`), and passes on e6d11432.
- Browser (below): with motion on, after 2 → 1, 1 → 2, a rapid 1 → 2 pair and 15 s idle at zoom 1, every visible button's inline style equals the store's merged box (6 of 6, 0 mismatches each time), and the centres scale by exactly 0.50.

### Attempt 1 fix (static pets clickable with reduced motion): still holds
- `staticPetTargets` / `mergePetBoxes` (`pet-hit.ts`) and `RoomMap.tsx:682` are unchanged by e6d11432. In the browser with `reducedMotion: reduce`, all 6 pets have visible 32x32 buttons at zoom 2 and 24x24 at zoom 1; a click shows 1 still heart.

### Browser check (reviewer)
Setup: temporary page `src/app/dev/pettmp42` (`RoomMap` + `presenceView` + 6 seated pets on `DEMO_LAYOUT`, `move` handle with own seat A2, `ApiFetchProvider` stub, zoom 2), `next dev` on 127.0.0.1:3998, Playwright headless Chromium, deviceScaleFactor 1, script `rv3.mjs` in the session scratchpad. Afterwards the page and `.next/dev/types` were deleted and the server stopped; `git status` is clean.

Both modes (motion on and `reducedMotion: reduce`) gave the same results:
- Zoom 2 → 1: buttons 32 → 24 px, A1 at `16,224` → `4,108`; style equals store on 6 of 6. The screenshot at zoom 1 shows the A1, A2 and B2 buttons centred on the drawn pets. Clicking A1 at the new place shows hearts (motion: 3 with `.pet-heart`; reduced: 1, no animation class), status "Lan's pet is happy", no marker, no `onAwayChange`, no `onSelect`, 0 API calls. The old place now hits the canvas (no pet button).
- Zoom 1 → 2: the styles return to exactly the zoom-2 load values. A rapid 1 → 2 pair and 15 s at zoom 1: 0 mismatches.
- Keyboard: Enter and Space on the focused B2 pet each show hearts (3 / 1) and "Chi's pet is happy". Tab order: zoom buttons, region, then the 6 pet buttons.
- Seat wins on overlap: there is no natural overlap in this layout, so the B3 pet button was moved over seat A1. `elementFromPoint` returns the seat; the click calls `onSelect("A1")` with 0 hearts. A later zoom round trip moved the forced button back to its box (the element-based skip also repairs drift).
- A floor click beside the A1 pet walks: marker shown, `onAwayChange(true)`. After the walk the own pet's button is at its new place (A2 `208,224` → `16,288`), style equals store, 6 buttons in total.
- 0 non-Next network requests.

### Acceptance criteria
- [x] 1. Click, tap or keyboard on a pet shows hearts above it for a short time. Evidence: browser run above in both modes, including after zoom changes; `PetHearts.test.tsx`, `pet-hearts.test.ts` green.
- [x] 2. Reduced motion respected; no data stored (D78). Evidence: 1 still heart without `.pet-heart` in the browser; 0 requests; e6d11432 adds no fetch or storage.
- [x] 3. Seat clicks and walking still work as before. Evidence: seat wins on overlap, floor click beside a pet walks, a pet click never walks, in both modes; `RoomMap.test.tsx` and `RoomMapSection.test.tsx` green in the full run.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `pnpm check:layers` green. R4: e6d11432 touches only `PetHearts.tsx`, its test and the impl-log, as the attempt 2 fix instruction asked. R5: checks green; the fix has a regression test that fails on the previous code. R2, R3, R6, R7: not touched.

### Blockers from review agents
None (no trigger paths changed).

### Nits (do not block)
- 💭 `PetHearts.tsx:16,29`: `store.boxes` is still written on every call but is no longer read anywhere (`grep` finds no reader). It can be dropped, or its doc comment should say it is for debugging only.
- 💭 `PetHearts.test.tsx:54-67`: the new case fails on the old code only because the fake `style` is `{}` (`width` is `undefined`, not `""`). A case where the element already shows a stale box A and the store moves to B (the real browser failure) would pin the behaviour more directly.
- 💭 Carried over from attempt 2: `RoomMap.tsx:682` writes `statics` during render; `PetHearts.tsx:113` ref callback is not stable.

### Follow-ups (out of scope)
- Carried over: a repeatable dev page with `RoomMap`, `presenceView`, pets, a `move` handle and an `ApiFetchProvider` stub (this review rebuilt one again), and a DOM test environment (Ming decides).
