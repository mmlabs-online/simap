## Attempt 1 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
On HEAD `16074a19`, with `origin/main` (SIM-301, xì dách spec) merged in.
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "2973 files, no violations".
- `pnpm test` — first run exit 1: 1 failed, 12822 passed, 7 skipped. The failure is a 5 s timeout in `src/lib/tug/runner.test.ts` ("cat, tap mode, 50 seeds"). Second full run exit 0: 12823 passed, 7 skipped. Run alone, the same file timed out once more on another case (dragon, hold, 5142 ms). This ticket does not touch the file, and impl-log reports the same flake. Not counted against this ticket; see Follow-ups.
- `pnpm build` — exit 0.
- `pnpm schema:check` (throwaway PostgreSQL 16, C.UTF-8) — exit 0, "schema check ok".
- `pnpm test:db` (same server, stopped and deleted afterwards) — exit 0, 117 files, 2077 tests passed.

### Acceptance criteria
- [x] Click walks to the nearest free spot, standing and facing the viewer; a click on a free spot goes there — `scene-spots.test.ts`, `move.test.ts`, `ownMove.test.ts` ("enter a given scene place"); Playwright on `/dev/tet-scene`: a backdrop click goes to the middle place, a click on the right place goes to the right one.
- [ ] One member per spot, then the next free one; when full, the text shows and nobody moves — FAILED, see Issues 1 and 2. The server part is met (`scene-hold.test.ts`, `positions.db.test.ts`), and the plain "full" case works in the browser (one ask, no movement, text shown).
- [x] Takeover only above 10 minutes, longest-held first — `scene-hold.test.ts` (600,000 ms no, 600,001 ms yes, tie leftmost); `positions.db.test.ts` for both scenes. Decision, clearing and storing run in one block without `await` (`src/server/positions/positions.ts:197-254`).
- [x] Characters and pets in front of the backdrop, pet at the feet — `depth.test.ts`, `pet-follow.test.ts`, and all screenshots opened (`tet-three-with-pets.png`, `tet-lobby.png`).
- [x] Leaving, check-out, and a removed or moved scene free the spot — `positions.db.test.ts` ("a checked-out holder counts as free; a removed or moved scene frees the places"), `move.test.ts` and `remote.test.ts` for the return to the seat or spawn tile.
- [x] Keyboard, and the check-in text — Playwright: Enter and Space each send one ask; without a check-in the text shows and no ask is sent. `SceneOverlay.test.tsx`, `RoomMap.test.tsx`.

### Issues
#### Issue 1 — 🔴 blocker — correctness: a refused ask overrides a newer walk
- **Where**: `src/ui/checkin/usePositions.ts:116-126`, with `src/ui/checkin/CheckinPage.tsx:424-430` and `sceneRefused` in `src/ui/roomlayout/RoomMap.tsx:553-557`.
- **Expected**: the newest intention wins (plan, *Approach* 5: "the newest write still wins"). A member who clicks the scene and then walks elsewhere, or back to their seat, before the answer keeps that walk.
- **Actual**: `onRefused` is called even when a newer write is queued. `sceneRefused` then asks again with `any`, and that ask replaces the queued walk. If the second ask is accepted, the character is pulled into the scene. If it is refused, "The Tết corner is full" shows to someone who has left. A newer ask for another place is replaced in the same way.
  Reproduced twice:
  - `createPositionsSync` with the page's refusal handler: ask (3,5), walk to (9,9), 409. The next write is `{x:4,y:5,ask:"any"}`, then "WALK to 4,5"; (9,9) is never sent.
  - Real `RoomMap` in the demo, mode "refused-once": click the scene, then the floor below within 300 ms. The character ends on the right-hand place.
- **Fix instruction**: when an ask is refused and `c.queue.queued !== null`, do not report it to the map: no second ask, no cue, no text. Keep the resync, keep `battleRef.refused` correct, and let the queued write go out. Leave ordinary refusals as they are. In `usePositions.test.ts`, use an `onRefused` that asks again, as the page does, and cover: a queued walk, a queued `reset`, and a queued ask for another place each survive a refused ask.

#### Issue 2 — 🔴 blocker — tests (R5): the ask flow in the map is untested
- **Where**: `askScene`, `spotTaken`, `sceneAccepted`, `sceneRefused`, `onScene` and the click order in `src/ui/roomlayout/RoomMap.tsx:499-562` and `:953-969`; the plan's `RoomMap.test.tsx` row.
- **Expected**: the plan names these tests as the evidence for AC2: one ask per activation, no walk before the answer, 409 then a second ask, final 409 shows "full" without movement, no ask when not checked in, a control behind the backdrop keeps its click.
- **Actual**: only the presence of the control is tested. The missing DOM environment does not prevent the rest: this is plain logic over the motion store, and `createOwnMove` / `ownMove.test.ts` and `clickAction` in `move-input.ts` already test such logic without a DOM. Issue 1 sits in this untested path. My browser run confirmed the simple cases, but it is not a regression test.
- **Fix instruction**: move the flow out of the component into a plain function or small controller with its dependencies passed in (own store, grid, taken spots, `onAsk`, show cue, show text), and the click order (control, scene, normal tile action) into a pure function. `RoomMap` only wires them. Test every case listed under *Expected*, plus: a refusal other than `spot_taken` shows the cue and does not ask again; an arrow step refused on a scene place steps back and asks for the next one. No new dependency is needed.

#### Issue 3 — 🟡 should-fix — correctness: a given place can be lost after a second click
- **Where**: `src/ui/checkin/usePositions.ts:104-115`.
- **Expected**: the member's own map and the server agree on where the character is.
- **Actual**: two clicks on the scene while the first ask is in flight. The first is accepted, but `onAccepted` is skipped because the second ask is queued. If the second then fails with a code other than `spot_taken` (for example a network error), nothing walks. `ack` already holds the given tile, so `ownForeign` sees no difference and never corrects it. Colleagues see the member in the scene; the member sees themselves elsewhere until their next move. Reproduced on `createPositionsSync` up to the missing `onAccepted`; the missing correction is read from `own-entry.ts`.
- **Fix instruction**: skip `onAccepted` only when the queued write is not an ask, or remember the given tile and report it when the later ask fails. Add a test: first ask accepted, second ask fails with a network code, the character still goes to the given tile.

#### Issue 4 — 🟡 should-fix — tests: `anySpot` on other sit spots
- **Where**: `src/server/positions/positions.db.test.ts:447` onwards.
- **Expected**: the plan lists "bench yes, sofa and `chair.public` never" and a lobby case.
- **Actual**: neither exists, and impl-log does not mention it. The code is right (`isScenePlace` guards the takeover, `positions.ts:222`), but nothing protects that rule.
- **Fix instruction**: add a case where a sofa spot and a `chair.public` are held for more than 10 minutes and `anySpot: true` gives 409 `spot_taken` with the store unchanged; add a takeover in a lobby.

### Rules (CLAUDE.md)
- R5: see Issue 2.
- No other violation found. R1 passes `check:layers`. R6: no new query, and the store is read by the token's org. R7: no new 401/403. `heldSince` is not returned (asserted in the DB test).
- Out-of-plan files are justified: four test files need the new required field. The `no-literals.test.ts` exemption is accepted: the texts are fixed by PRE-17 and G1 (D268), it matches whole strings in `scene.ts` only, and it has a stale check.

### Examined, no issue
- Slow answer: the character had not moved 120 ms after activation, with the answer at 300 ms, in all eight first asks measured in the demo (fake server); it walks to the tile the server returns.
- 429: the ask is kept and sent after `Retry-After` (`usePositions.test.ts`). Two quick clicks cost four asks at most in the "refused once" case, under the limit of 5 per second.
- Clicks: the seat behind the backdrop keeps its own click. Pets, tags, tables, kiosk and jukebox controls are excluded by the `closest("button, a, [role=button]")` test (read in the code; the demo has no such controls over the scene).
- Two takers at once never share a place (DB test).

### Blockers from review agents

None: `security-review.md` attempt 1 has no 🔴 and no 🟡 findings.

### Nits (do not block)
- 💭 While an ask waits (slow network, or up to the `Retry-After` of a 429) nothing on the map shows that the click was received.
- 💭 `move` is also missing while the own presence is still loading, so a checked-in member who clicks very early sees the check-in text.

### Follow-ups (out of scope)
- `src/lib/tug/runner.test.ts` (last changed by SIM-294) runs close to the 5 s limit and times out at random, even alone. Worth a bug ticket, since it can turn CI red on any PR.
- Name tags of neighbours in the scene cover each other; at 390 px only one of three names is readable. Already in impl-log. It matters for SIM-299 if tags appear in the picture.
- An ordinary refused sit step (GAME-033, `spotTaken`) also replaces a newer queued walk; this is older behaviour with the same cause as Issue 1.

### Ming verification after merge
- Two real members in a seat room and a lobby; four members, or three who stay 10 minutes; tapping and panning on a phone (plan, *Ming verification after merge*).

## Attempt 2 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
On HEAD `a0caa488`.
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "2977 files, no violations".
- `pnpm test` — exit 0 on the first run, 12865 passed, 7 skipped.
- `pnpm build` — exit 0.
- `pnpm schema:check` (throwaway PostgreSQL 16, C.UTF-8, run as `postgres`) — exit 0, "schema check ok".
- `pnpm test:db` (same server, stopped and deleted afterwards) — exit 0, 117 files, 2079 tests passed.

The numbers in impl-log.md match.

### Issues of attempt 1
- Issue 1 — fixed. `answered` marks a refusal `superseded` when a newer write waits (`usePositions.ts:198-204`), and `position-answers.ts` then leaves the map alone. The three requested cases exist and fail on the attempt 1 code (re-run by me).
- Issue 2 — fixed. The flow is in `sceneMove.ts`, the click order in `stageTarget`. `sceneMove.test.ts` covers every case listed; `RoomMap` only wires them.
- Issue 3 — fixed. The given place is remembered and used if the later ask fails; the test fails on the attempt 1 code (re-run by me).
- Issue 4 — fixed. `positions.db.test.ts` has the sofa and `chair.public` case (409, store unchanged) and the lobby takeover.

### Acceptance criteria
- [x] Click walks to the nearest free spot, standing and facing the viewer; a click on a free spot goes there — evidence as in attempt 1; `sceneMove.test.ts`; browser: a click on the right place while an ask for the middle one waits ends on the right one.
- [x] One member per spot, then the next free one; when full, the text shows and nobody moves — `sceneMove.test.ts` ("409, then a second ask…"), `positions.db.test.ts`; browser: two asks, "The Tết corner is full", character still at the entrance.
- [x] Takeover only above 10 minutes, longest-held first — `scene-hold.test.ts`, `positions.db.test.ts` (both scenes, now a lobby too).
- [x] Characters and pets in front of the backdrop, pet at the feet — `depth.test.ts`, `pet-follow.test.ts`; my own screenshots agree. Drawing code unchanged since attempt 1.
- [x] Leaving, check-out, and a removed or moved scene free the spot — `positions.db.test.ts`, `move.test.ts`, `remote.test.ts`; the reset after a presence change in `usePositions.test.ts`.
- [x] Keyboard, and the check-in text — browser: Enter and Space each start one ask flow; `sceneMove.test.ts` ("not checked in: the text, and no ask").

### Regression checks on the shared queue
All of this ran in a throwaway copy, now unused; nothing was added to the repo.
- **Same behaviour without the scene.** `createPositionsSync` from `origin/main` and from HEAD received the same 20,000 random runs of walks, sits, resets, answers (accepted, taken, 429, network), reads and `stay`. Writes, reads, acknowledgements and refusals were identical, in the same order. The only difference is the new `superseded` flag.
- **That flag improves ordinary walks.** A refused sofa or chair no longer replaces a newer walk. This closes the GAME-033 follow-up of attempt 1.
- **Scene flow at random.** The real queue, store, controller and routing (the harness of `position-flow.test.ts`), 30,000 random runs of 3 to 8 actions per group: 0 wrong ends with accepted, refused and 429 answers; 0 with plain walks only; 4 with network failures added (see *Cases not fully met*).
- **Browser** (Chromium, real `RoomMap`, `usePositions` and `positionAnswers`, fake API answering after 800 ms), no page errors:
  - scene click, then a walk elsewhere before the 409: the walk is kept, no second ask, no text;
  - the same, then "back to seat" (the entrance in this lobby): the reset is kept;
  - scene click, then a walk before a 200: the walk is kept;
  - plain walk, sofa, public chair, refused sofa (stands beside it), refused sofa or chair with a newer walk or scene click: all correct.
- **Pet battle**: by reading, `moved`, `written` and `refused` still reach it for every ordinary write, superseded or not; its tests pass. Not run in a browser.
- **Check-out and seat change**: `interrupt` writes only when a write is pending, so a normal check-in, check-out or seat change sends nothing extra. Its effect in `CheckinPage.tsx:510-513` was checked by reading only: `usePositions` opens the room first, so a room change finds an empty queue.

### Cases not fully met (from impl-log)
- **A walk whose write fails on the network leaves map and server apart until the next move.** Older behaviour, not new: `origin/main` does exactly the same in the comparison above. It now also applies to walking out of the scene, as it does for a sofa. Accepted, see Follow-ups.
- **"Newest action" is not judged after a refused arrow step.** Accepted: the refusal itself steps the character back (GAME-033), and a separate test covers that case.
- **New, but very rare: 4 of 30,000 runs with network failures.** All four need a presence change while an ask is in flight, plus a write whose answer is lost and further failures. The map shows the member at home while the server holds a scene place until their next move. The effect is the same as in the older case, so it does not block.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. The two new modules, `position-answers.ts` and `sceneMove.ts`, are the extraction Issue 2 asked for and are listed in impl-log.

### Blockers from review agents
None: `security-review.md` attempt 2 has no 🔴 and no 🟡 findings.

### Nits (do not block)
- 💭 `src/ui/checkin/position-flow.test.ts:255-260`: a leftover debug `console.log` prints on every test run. Remove it; the `expect` below already reports the failing orders.
- 💭 `src/app/dev/tet-scene/StandDemo.tsx`: the interactive demo calls the map handle directly and skips the real queue, so "click the scene, then walk away" still pulls the character in there. Only the dev page is affected; do not use it to judge Issue 1.

### Follow-ups (out of scope)
- A walk whose write fails on the network is not corrected until the next move (GAME-035, older).
- `src/lib/tug/runner.test.ts` (5 s limit) and `src/server/identity/verify.test.ts` (second boundary, reported in impl-log) are flaky; neither failed in my run.

### Ming verification after merge
- Two real members in a seat room and a lobby; four members, or three who stay 10 minutes; tapping and panning on a phone (plan, *Ming verification after merge*).

## Merge of main (SIM-295) — 2026-12-29
Verdict: PASS

Scope: merge `84f570d7` and log `81353b76` only. During this review PR #628 was squash-merged into `main` (`b6807695`). Outside `work/`, `main` is identical to the HEAD reviewed here.

### Checks (run by reviewer)
On HEAD `81353b76`.
- `pnpm typecheck`, `pnpm check:layers` ("2997 files, no violations"), `pnpm format:check` — exit 0.
- `pnpm test`, run alone — exit 0, 1178 files passed, 1 skipped; 13000 tests passed, 7 skipped.
- `build`, `schema:check` and `test:db` not repeated, as instructed; impl-log records them green on the merged code.

### Nothing lost
- The ticket's diff against `main` (`work/` excluded) was compared line by line with its diff before the merge, and main's changes with the diff the merge brought in. The only differences are the merge's own edits: a comment in `RoomMap.tsx`, the additions to the two test files, and the removed debug `console.log` (nit of attempt 2).
- `RoomMap.tsx`: both overlays are kept, `TugMachines` then `SceneOverlay`. `CheckinPage.tsx` and the overlay components merged without a manual edit.

### Both features together
Browser (Chromium, throwaway copy; real `RoomMap`, `usePositions` and `positionAnswers`, fake API answering after 800 ms), with a busy machine directly in front of the scene and a second one showing a win. No page errors.
- Drawn together: scene, member in it, opponent on the screen, name pill, win bubble, player facing the machine, "The Tết corner is full" text.
- A click on the name pill over the scene asks for a scene place; a click on the win bubble outside it walks. A click on the machine itself sends nothing.
- Scene click, then a walk beside the machine before the answer (accepted or refused): the walk is kept, no second ask.
- Walk to the machine, then Enter on the scene control: one ask, accepted. Full scene: two asks, then the text, no movement.

### Do the new tests test the interplay
Each mutation was applied alone in a throwaway copy.
- Caught: scene overlay removed; machine overlay removed; overlay order swapped; pills catching the pointer; a superseded refusal or acceptance reaching the map; `stay` ignored.
- Not caught: see the first nit.

### Issues
None.

### Nits (do not block)
- 💭 `src/ui/roomlayout/RoomMap.tug.test.tsx`, "does not turn a player who stands on a place of the scene": it cannot fail. The machine is south of the member, who already faces south, so turning would change nothing. `tug-board.test.ts` does catch the fault. Put the machine beside the scene to make this test count.
- 💭 With a machine directly in front of the scene, its name pill can cover part of a member standing there. This depends on the room layout.

### Follow-ups (out of scope)
- SIM-295.1 must check click order and focus order against the scene when it adds the Play button (already in impl-log).
