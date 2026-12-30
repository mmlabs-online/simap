# Review — SIM-308

## Attempt 1 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all matched files use the correct format
- `pnpm typecheck`: exit 0; `pnpm check:layers`: 3050 files, no violations
- `pnpm test`: 1202 files passed, 1 skipped; 13435 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0, compiled successfully
- `pnpm test:db` (throwaway PostgreSQL 16, C.UTF-8): 119 files, 2121 tests passed
- `pnpm migrate`, then `pnpm schema:check`: `schema check ok`
- Trial merge with `origin/main` (SIM-306 is in it), outside the repo: one text conflict, two new rows in the spec change log. `RoomMap.tsx` merges by itself; typecheck is clean and the 2700 tests of `src/ui/roomlayout`, `src/ui/checkin`, `src/ui/xidach` and `src/lib/sprites` pass on the merged code.

### Acceptance criteria
- [x] 1 Several scenes save in a room and a lobby — `validate/layout.test.ts` (corner + corner, corner + bench, bench + bench ok; overlap gives `layout_overlap`), `place-tool.test.ts`, `route.test.ts`, `layout.db.test.ts › SIM-308`. Outside `work/`, `scene_limit` is left only in two applied migrations' comments and the spec change log.
- [x] 2 A click leads only to a place of its scene; a place wins, then the front scene — `scene-spots.ts:50` (`sceneAt`), `scene-spots.test.ts › several scenes`. In a scratch copy, reversing the front rule fails 1 test, and using the places of all scenes fails 12.
- [x] 3 Own "full" text, no redirect, takeover inside the scene — `sceneMove.test.ts › a full scene says its own text`; server `positions.ts:285-294`; `positions.db.test.ts › with two scenes`, 409 at exactly 10 minutes, takeover 1 ms later although a holder in B is older. `full-desktop.png` and `full-390.png` show the text over the upper corner only.
- [x] 4 From one scene to another, the old place is freed — `position-flow.test.ts › two scenes`, `positions.db.test.ts` (member 0 gets the freed place).
- [x] 5 One labelled control per scene — `copy/scene.test.ts`, `RoomMap.test.tsx › has one control per scene`; `focus-desktop.png` and `focus-390.png` show the ring on the lower corner.
- [x] 6 The picture has only the member's scene — `useSceneCast.test.ts` (same kind and other kind; removing the filter fails 2 tests), `cast.test.ts` (place key differs); `picture-desktop.png` and `picture-390.png` show only the lower corner, its two people and their pets. The place key changes with the scene, so the existing countdown rule stops it.
- [x] 7 No scene or one scene as before; changing one scene keeps the other's people — existing one-scene tests keep their expected results; `positions.db.test.ts` moves, then removes A and keeps B's holders and held times.

G1 to G6 (D274) are followed. The spec wording matches the plan.

### Deviations from the plan
- **`useSceneCast.ts`: with exactly one scene, it is still read when the own character is in none — accepted.** This is what the code did before, `PictureDemo.tsx` relies on it (its composed pictures have no own character), and the place key stays null, so no picture button appears. With two or more scenes the result is null, as planned and tested.
- **On A, ask B, back to A, with the answer for B lost and the "stay" write failed: the member ends on B — accepted.** It takes two failures in a row, and map and server agree. I ran the same case between two places of a one-scene room: same outcome, so it is existing behaviour. The test names the exception instead of hiding it.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. No High path changed; every changed file is in the plan or is a ticket work file (`work/ming-todo.md` is the approval row). R6 and R7: same org-scoped store and same 409, before any write.

### Blockers from review agents
None: `security-review.md` has no blocker and no should-fix.

### Nits (do not block)
- `RoomMap.tsx:1491`: no test fails when the message is given to every scene's overlay (tried in a scratch copy). The code is right, and the screenshots show it.
- `useSceneCast.ts:92`: no test fails when the one-scene fallback (first deviation) is removed; a one-line case would pin it.
- `scene-spots.ts:74-78` and `sit-spots.ts:12`: comment lines far longer than the text around them.

### Ming verification after merge
- Two scenes in one real room with two accounts, also on a phone: walk from one to the other, fill one, take a picture in each.

### Follow-ups (out of scope)
- Before the PR: merge `origin/main` and keep both new rows in the spec change log.
- Name tags of neighbouring members cover each other, also at desktop width and not only at 390 px (existing tag layout).
