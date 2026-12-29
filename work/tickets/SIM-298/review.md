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
