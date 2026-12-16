## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2469 files, no violations"
- `pnpm test`: exit 0, "Test Files 974 passed | 1 skipped (975); Tests 10065 passed | 7 skipped (10072)" (matches impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: CI-only, not affected (no server/DB change)

### Acceptance criteria
- [x] Regression (A) fails on `main`, passes after: `src/lib/lottery/panel.test.ts` › `kioskNearFor (BUG-035 A)` (2 tests). `kioskNearFor` does not exist on `origin/main` (`git show origin/main:src/lib/lottery/panel.ts` has no match), so the TypeError failures recorded in impl-log are consistent; green on the branch. The wiring was checked by reading the code: `CheckinPage.tsx:487-514` drops the `kioskNear` flag and derives it from the last reported tile, and the reset effect at `CheckinPage.tsx:522-524` no longer touches it. On check-in, RoomMap's layout effect (`RoomMap.tsx:247-251`) reports the rest tile (seat spot via `listenerRestTile`) when `ownMotion` appears, and nothing resets it afterwards, so the Buy gate shows without a move.
- [x] Regression (B) fails on `main`, passes after: `panel.test.ts` › `kioskFaceDir (BUG-035 B)` (3 tests: fractional tile gives null, rest tile gives a direction, all four sides plus the tie). `move.test.ts:486` pins the contract (face is ignored mid-walk and applies after `settle`). The wiring was checked: the face effect (`CheckinPage.tsx:532-536`) depends on the `ownTile` state. When a walk ends, `WalkLayer.tsx:184-186` calls `onOwnSettle` → the store settles (walk null) → RoomMap's layout effect re-reports the rest tile → `onKioskTile` always stores a new object for an integer tile → the effect re-runs and sends `face` with the walk already settled. This holds for a stand ending. For a sit ending, `listenerRestTile` returns `rest.tile` (integer), and `move.ts:170` lets a sitting rest turn. During the sit tail, integer frames send `face` while the walk still runs, `go()` ignores it, and the settle report then applies it. For a seat ending, `move.ts:170` keeps the seat pose fixed by design (existing GAM-04 rule). No render loop: frames are reported only while `own.walk` is set (`WalkLayer.tsx:184`). After the turn, the motion change triggers one more report, `go()` returns `same()`, and `ownMove.ts:213` does not `set`, so it stops. The impl-log scripted `walkFrame` probe supports the "final report is an exact integer tile" assumption.
- [x] Facing stays local: `ownMove.ts:207-214` (face path: no `write`, no `announce`) and `move.ts` are unchanged in the diff. `buyGate` is still only a display hint.
- [x] All checks pass (above).

The CheckinPage effect itself has no test harness. The regression tests cover the pure decisions, and the wiring was verified by reading the code as described above. The real-browser check is listed below for Ming.

**Ming verification after merge** (from plan.md): in a room with the kiosk, (A) check in at a seat within 2 tiles of the kiosk and open the panel without moving: the Buy area shows. (B) start walking toward the kiosk, open the panel mid-walk: the character turns to the kiosk when it stops (stand or sit tile).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `panel.ts` (lib) imports only lib (`@/lib/sprites/types`, `@/lib/sprites/move-input`); `CheckinPage` imports lib only. R4: only the plan's four source files changed, plus the work files. R5: new helpers have tests.

### Blockers from review agents
None (no review-trigger paths changed).

### Nits (do not block)
- `CheckinPage.tsx:534`: `kioskFaceDir(ownTile, kiosk)` does not check `ownTile.roomId === roomId`. It only matters when the gate shows without `near` (super-admin path in `buyGate`) and the last tile is from another room, which would give a one-off wrong turn. Passing the result through `kioskNear` or a room check would close it.
- `onKioskTile` (`CheckinPage.tsx:494-507`): the dedupe condition is dense. A short named helper (for example `sameMidWalkTile(prev, t, roomId)`) would read more easily.

### Follow-ups (out of scope)
- None.
