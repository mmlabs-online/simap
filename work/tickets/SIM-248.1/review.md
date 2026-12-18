# Review — SIM-248.1

## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed: branch `claude/zen-newton-sm297o`, commits `1202c569` (plan) and `9f5b6d22` (implementation), diffed against
`origin/main`. Risk tier (`.github/scripts/risk_tier.py --base origin/main`): **medium**. No High path is touched.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0 (next typegen and tsc --noEmit).
- `pnpm check:layers`: exit 0, "check-layers: 2572 files, no violations".
- `pnpm test` (full): exit 0, "Test Files 1013 passed | 1 skipped (1014)", "Tests 10858 passed | 7 skipped (10865)".
  This matches impl-log.
- `pnpm build`: exit 0.
- Targeted: `vitest run move.test.ts placement.golden.test.ts -t "SIM-248.1|golden"`: 13 passed.
- `git diff origin/main...HEAD -- src/lib/sprites/walk.ts src/lib/sprites/pet-follow.ts`: 0 lines (empty).
- `git diff --stat origin/main...HEAD -- '**/__snapshots__/**' '*.snap'`: empty. `placement.golden.test.ts` passes
  with no snapshot update.

### Acceptance criteria
- [x] AC1: a lobby walk-in from the door ends with the pet on its rest tile, with no jump. Evidence:
  `src/lib/sprites/move.ts:420-426` (`lobbyPet`) and `move.ts:441-445` (`planned()` applies it only when
  `seat === null`). `move.test.ts:1014` L1 checks that the fade has `petFrom` = rest, that `petFrame` at
  `T + FADE_MS` equals `petRestFrame` of the settled member in x, y, dx and pose (`sit`, `s`), and that alpha is 0 at
  T. `move.test.ts:1048` L3 covers the door-walk branch: `petTo` = rest, and the last pet node is the rest tile. On
  `origin/main`, `planned()` returns the fade without `petFrom`, so `petFrame` returns null (`pet-follow.ts:159-161`)
  and L1 would fail. GIF `walk-in-pet.gif`: I checked frames 7, 9-13, 16, 40 and 77. In frame 7 nobody is there. In
  frames 9-13 the owner and the orange cat fade in together, the cat on the tile to the owner's right. Frames 16, 40
  and 77 show the cat at full opacity on the same pixels. There is no pop at the end, and the cat is clearly visible,
  not under a label or bubble.
- [x] AC2: a lobby walk-out starts with the pet on its rest tile and follows the owner one tile behind to the door.
  Evidence: `move.test.ts:1039` L2 (fade-out from home: `petFrom` = rest, alpha 1 at T, 0 at the end),
  `move.test.ts:1048` L3 (door walk-out: `petFrom` = rest, `petNode(o, 1)` = `path[0]`, so one tile behind, and no
  `petTo`), and `move.test.ts:1068` L4 (a walk-out from away from home is unchanged). GIF `walk-out-pet.gif`: I
  checked frames 8, 9, 11, 12, 14-17 and 77. The cat sits at full opacity on its rest tile at the start, fades out in
  step with its owner (frames 11-16), and both are gone in frame 17. The cat is visible throughout. Note: per PRE-16,
  the spawn in a door lobby is a door tile, so the normal walk-out is a fade. The "one tile behind to the door" walk
  only happens when no entry tile is free, and only the L3 unit test shows it, not a GIF. I accept this.
- [x] AC3: a lobby without a door (fade in/out) and members without a pet behave as before. Evidence:
  `move.test.ts:1076` L5 (no-door lobby: the owner's fade has the same `kind`, `mode`, `path`, `duration`,
  `startPose`, `endPose` and `hideSeat` as `planWalk`) and `move.test.ts:1100` L6 (no pet: the result `toEqual`s
  today's planned walk on the door, no-door and blocked-door grids, with no `petFrom`, `petTo` or `petTailMs` keys;
  the Butterfly does not crash). `lobbyPet` returns `w` untouched when there is no pet (`move.ts:421`).
  **D-3 judgment:** D-3 changes one thing in a no-door lobby. A ground pet now fades in and out on its rest tile
  (`petFrom` set) instead of appearing only after the fade. Read word for word, that is not "as before" for the pet.
  I accept D-3 and do not count it as an AC3 failure, for three reasons:
  1. The criterion protects the fade fallback. The owner's fade is byte-identical (L5), and pet-less members are fully
     identical (L6).
  2. The no-door pop is the same defect the ticket's goal removes. A door lobby and a no-door lobby use the same
     `planWalk` fade branch (`walk.ts:274-284`), so leaving one of them broken would take extra code and be arbitrary.
  3. The seat no-door fade already sets `petFrom` this way (`walk.ts:237-247`).
  The PR should state D-3 plainly so Ming can see the reading.
- [x] AC4: seat walks are unchanged (golden snapshot unchanged). Evidence: `move.ts:444` stamps only when
  `seat === null`. `move.test.ts:1125` L7 checks that seat in, out and move with a pet `toEqual` `planWalk(...)`. The
  diff of `walk.ts` and `pet-follow.ts` is empty, no snapshot file changed, and `placement.golden.test.ts` passes in
  the full run.

Ming verification after merge (from plan.md, not verified here): on the hosted app, check in to and out of a real
lobby with a member who wears a ground pet. The pet should fade in and out on its rest tile beside the owner at the
door, with no pop at the end of a check-in.

### Scope
Changed files: `src/lib/sprites/move.ts`, `src/lib/sprites/move.test.ts`, `src/app/dev/roommap-lobby/LobbyDemo.tsx`,
the two GIFs, and the ticket work files (`plan.md`, `impl-log.md`, and `ticket.md` claim fields). All are in the plan's
file list. The demo id reorder at `LobbyDemo.tsx:22-27` follows plan Approach 4 (fixture-only), and impl-log records
it. No product code was changed for the demo. No out-of-plan files.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `move.ts` adds no imports. `petRestTile` and `stampPet` were already imported. `check:layers` is clean, and no
  import cycle with `walk.ts` was added.
- R4: the change stays within the plan.
- R5: the new logic has tests L1-L7, and the checks are green.
- D36 / no-literals: the dev label is a JSX expression `{"Check out the newest"}` (`LobbyDemo.tsx:75`), and
  `no-literals.test.ts` passes in the full run.
- R2, R3, R6 and R7 do not apply (no schema, config, server or route change).

### Blockers from review agents
None.

### Nits (do not block)
- L2 (`move.test.ts:1039-1046`) does not assert the pet's pose at T. It depends on the fade's `endPose.dir` being `"s"`
  (`walk.ts:276`), which matches `petRestOf` for a lobby member at spawn. L1 covers the same pose for the walk-in
  only.
- The GIFs show only the fade path, which is the real door-lobby case. The door-walk branch (D-4) is covered by unit
  tests only.

### Follow-ups (out of scope)
- From the plan: `startWalks`/`planWalk` do not stamp lobby pets. No caller routes lobby intents there today.
- Open UX question for Ming: a pet that rests behind a south-facing owner sits under the name label. That is why the
  demo order changed.
