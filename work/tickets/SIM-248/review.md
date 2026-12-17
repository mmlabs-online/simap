## Attempt 1 — 2026-12-17
Verdict: REWORK

### Checks (run by reviewer)
Run on `claude/zen-newton-sm297o` @ 70adffd0, clean tree.
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2692 files)
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 2567 files, no violations"
- `pnpm test` (full): exit 0, "Test Files 1011 passed | 1 skipped (1012)", "Tests 10819 passed | 7 skipped (10826)". These numbers match impl-log.
- `pnpm build`: exit 0
- `pnpm test:db src/server/presence/lobby-read.db.test.ts` (local Postgres, `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap`): exit 0, "Tests 15 passed (15)"
- Golden: `git diff --stat origin/main...HEAD -- '**/__snapshots__/**'` is empty.

### Acceptance criteria
- [ ] A lobby member with a pet has it drawn next to them and it follows their walk. The code and unit evidence are sound:
  `pet-follow.test.ts` › "SIM-248 lobby home pet rest" (4 cases), `move.test.ts` › "SIM-248 a lobby walk from spawn and back
  carries the pet…", `depth.test.ts` › "SIM-248 a remote lobby character at home draws its pet; the Butterfly circles
  its head", `home.test.ts` › H6, and DB test L14 all pass. The visual evidence that plan.md's verification table requires
  is missing, and the CLAUDE.md UI PR rule needs it too. FAILED, see Issue 1.
- [x] A lobby member without a pet draws as today. Evidence: `home.test.ts` › H4 and H6 (no `pet` key when there is no pet or
  it is malformed), `pet-follow.test.ts` (a `bare` owner gives `petRestTile`/`petRestFrame` null), and
  `src/server/presence/read.ts:22-26` spreads `pet` only when it is non-null.
- [x] Seated rooms render exactly as before. Evidence: the full `pnpm test` passes `placement.golden.test.ts` with no
  snapshot change in the diff. `petRestOf` (`src/lib/sprites/pet-follow.ts:20-23`) returns `o.rest` unchanged whenever
  `seatId !== null`. L2 and L14 assert that seated rows have no `pet` key.
- [x] The pet field is org-scoped (R6) and optional. Evidence: L14 ("another org's pet id has no pet key") passes. There is no
  new query, and `pet` resolves from the existing org-scoped `lookOpts` (`src/server/presence/read.ts:67`).
  `src/lib/presence/types.ts:36` adds `pet?: string`. H6 shows that an absent pet gives a `Who` without `pet`.

### Issues
#### Issue 1 — 🔴 blocker — screenshots do not show the change (CLAUDE.md UI PR rule; plan AC1 verification)
- **Where**: `work/tickets/SIM-248/screenshots/lobby-pets.png`, `lobby-pets-2x.png`, `lobby-pet-walk.gif`; fixture
  `src/app/dev/roommap-lobby/LobbyDemo.tsx:23-31,75-76`.
- **Expected**: plan.md AC1 and Approach step 7 call for "cat beside the standing member, Butterfly over member 2 at spawn" in
  the PNGs. They also call for a GIF in which "member 3 walks in from the door with the shiba one tile behind, then the shiba
  sits beside it". A reader of the PR must be able to see pets drawn next to lobby members and following a walk.
- **Actual** (reviewer looked at all three files and at GIF frames 0, 13, 26 and 39 of 40):
  - `lobby-pets.png` and `lobby-pets-2x.png` show only two members.
  - Nguyễn Thị Hằng's cat is fully hidden behind her name label. A standing owner faces "s", so the pet takes the tile behind
    it, where the label is drawn.
  - The Butterfly over Trần Đức Anh is a tiny blue speck in the 1x shot and is barely visible in the 2x shot.
  - In the 2x shot, Trần Đức Anh is clipped at the left edge of the canvas.
  - No shiba is visible anywhere.
  - The GIF's first frame already shows member 3 standing near the door under the chat bubble, so no walk-in is captured.
    No frame shows a pet walking behind its owner, and the shiba is not visible in any frame.
  - impl-log's own follow-up admits that the cat and the shiba are "mostly hidden".
  - Net result: no image shows a ground pet next to a lobby member, and none shows a pet following a walk.
- **Fix instruction**: retake the screenshots so each one plainly shows the change. Only change the dev demo's fixture
  (`LobbyDemo.tsx` / `lobby-fixture.ts`). Product code stays as it is.
  1. Make the ground pets visible. Use the `positions` fixture to spread the pet owners onto open floor where the pet does not
     land under a label or bubble. For example, put a standing member on a tile whose north tile is blocked (directly below
     the sofa at `x: 6-7, y: 4`), so the allocator places the pet left or right of the owner. Or give the shiba owner and
     the cat owner separate standing positions away from the door and the bubble. Keep the bubble on a member without a
     ground pet, or move it so it does not cover the spawn cluster.
  2. Have at least three members visible in the still shot: cat, shiba and Butterfly. Crop the screenshot (element clip
     around the canvas, or a higher `deviceScaleFactor`) so the Butterfly is clearly recognisable. Add a zoomed crop if
     needed. Make sure no member is clipped at the canvas edge.
  3. Record the GIF from just before clicking "Check in one more" (or "Check out"), so the frames show the owner walking with
     its ground pet one tile behind and then the pet settling beside the owner. Make sure no label or bubble covers the pet
     during the walk.
  4. Update impl-log: drop the "mostly hidden" note and describe what each file shows. Then re-run `pnpm test` (page.test.tsx
     and no-literals cover the demo) and `pnpm format:check`.

### Rules (CLAUDE.md)
- R1: `read.ts` imports only lib, `home.ts` and `pet-follow.ts` are lib-only, and RoomMap imports lib only. `check:layers` is clean.
- R6: no new query, and `petOfStored` resolves against the org-scoped `readLookOptions(db, scope)`. L14 covers another org's id.
- R7: there is no new error path. R2: no schema change. R3: no config. R4: every changed file is in the plan's file list.
- CLAUDE.md UI PR rule (screenshots must show the changed screen): violated, see Issue 1.

### Blockers from review agents
None. The security trigger (`src/server/`) is the orchestrator's call. The change to `read.ts` is a read-only projection with
no new query.

### Nits (do not block)
- `src/lib/sprites/pet-follow.test.ts:686-688`: `expect(petRestTile(atSeat("a", who), …)).toEqual(petRestTile({ ...atSeat("a", who) }, …))`
  compares the function with itself, so it proves nothing about the seat path being unchanged. Compare against
  `seatRestTile(rests, "a")`, or drop it.
- `src/app/dev/roommap-lobby/LobbyDemo.tsx:12`: the doc comment line is now longer than the surrounding wrap width
  (formatter-clean, cosmetic only).
- `src/ui/roomlayout/RoomMap.tsx:46`: `petRestOf` is placed out of alphabetical order in the import list (cosmetic).

### Follow-ups (out of scope)
- FU-1 (plan): stamp lobby door walk-in/out with the pet's rest tile so the pet bridges smoothly to its rest beside the spawn.
- A standing owner who faces "s" puts its pet on the tile behind, under the name label. This is the GAME-041.1 rule and applies
  in seat rooms too. Consider a "behind" order that prefers the side tiles when a label is drawn, or draw the label above the
  pet's tile (a UX decision for Ming).

### Ming verification after merge (carry into the PR)
- On the hosted app, check in to a real lobby with a member who wears a pet (bundled, and an uploaded pet if one is available).
  The pet should be drawn beside the character and follow a walk.
