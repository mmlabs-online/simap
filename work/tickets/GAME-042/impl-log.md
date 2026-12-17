## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/pet-hit.ts` (new) | `petTargets` / `petHitBox`: pet box from the drawn frames, min 24 px, clamped |
| `src/lib/sprites/pet-hearts.ts` (new) | `HEART_MS`, `startBurst`, `liveBursts`, `heartSpecs`, plus `createHearts` (click/timer controller, see Adaptations) |
| `src/ui/roomlayout/PetHearts.tsx` (new) | One button per pet, `applyPetBoxes`, hearts, `role="status"` |
| `src/ui/roomlayout/WalkLayer.tsx` | `onPets` prop, called per draw (and `[]` when it cannot paint or unmounts) |
| `src/ui/roomlayout/RoomMap.tsx` | `petStore`, `onPets`, `<PetHearts>` before `SeatOverlay`, only with `presenceView` |
| `src/ui/copy/pets.ts` (new) | Copy (D36) |
| `src/app/globals.css` | `.pet-heart` keyframes under `no-preference` |
| tests: `pet-hit.test.ts`, `pet-hearts.test.ts`, `PetHearts.test.tsx` (new), `RoomMap.test.tsx` (edit) | R5 |

### Adaptations to GAME-041.1 (read before wiring)
- `depth.ts` painter ids are unchanged by 041.1: off-seat resting pets are drawn by `followPetPainter` as `petw:own` / `petw:remote:<seat>` (the same ids as walking pets), seat rests and off-seat sleepers as `pet:<seat>`. So `pet-hit.ts` maps exactly the three planned id forms; no new id needed. `zzz:<seat>` is `kind: "ambient"` and ignored. Not edited: `depth.ts`, `pet-follow.ts`.
- Pets are drawn only while `WalkLayer` is mounted, so the pet boxes are cleared on its unmount.

### Deviations from the plan
- No DOM test environment exists (vitest `node`, no jsdom, no testing-library), and I added none (stack rule). The click/timer behaviour is therefore a pure `createHearts(env, onChange)` controller in `pet-hearts.ts`, tested with fake timers (click, restart, expiry, dispose clears timers, `fetch` spy not called). `PetHearts.test.tsx` and `RoomMap.test.tsx` check markup (SSR): buttons, hidden until positioned, aria-label, DOM order pet layer before seat overlay, canvas `aria-hidden`, no layer without `presenceView` or without a pet, CSS under `no-preference`, reduced-motion code path.
- Not tested in unit tests (no DOM): "a click on a pet does not start a walk", "a click on the floor beside a pet still walks", keyboard Enter/Space, reduced-motion render. The first two rely on the existing `insideControl` check (`closest("button")`) and no stage change; the walk path was not touched. Keyboard is the native button.
- Heart colour uses `currentColor` + `text-danger` (the token check rejects raw hex).
- `RoomMap.test.tsx` change is additive (new describe); existing cases unchanged.

### Tests added / changed
- `pet-hit.test.ts`: id mapping, shadow/non-pet/unknown walker skipped, no ops, `petHitBox` min 24 at zoom 1 and 2, edge clamp
- `pet-hearts.test.ts`: startBurst, liveBursts boundary, heartSpecs; createHearts click/expiry, restart, dispose, no `fetch`
- `PetHearts.test.tsx`: markup, copy, `applyPetBoxes`, CSS/reduced guard
- `RoomMap.test.tsx`: pet layer before seat overlay, absent without presenceView / pet

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2488 files, no violations
- test: full run after the final change set run in parts: `scripts/check-tokens` + `src/ui/roomlayout` 41 files / 468 tests pass; the earlier full run was 982 files pass, only `check-tokens` failed (raw hex, fixed)
- build: exit 0
- Playwright (temporary page, removed): 3 pet buttons visible at 24x24, click and Enter show 3 hearts and "<Name>'s pet is happy" in the status region, hearts gone after 1.8 s, 0 network requests on click. Floor-walk and seat-click not exercised in a browser (needs a signed-in move handle); code untouched.

### Out-of-plan files
None (a temporary dev page was created and deleted, not committed).

### Follow-ups (noticed, not done)
- No dev page shows `RoomMap` with pets and a move handle; `/dev/roommap-busy` uses `WalkLayer` directly, so it has no pet buttons.
- A DOM test environment (jsdom plus testing-library) would let the click and keyboard cases be tested in the component.

### Scope self-check
- Could the diff be smaller? No.
