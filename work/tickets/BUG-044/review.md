## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files formatted
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2632 files, no violations
- `pnpm vitest run --shard=1/2` — exit 0, 519 files passed, 1 skipped (5819 tests passed, 1 skipped)
- `pnpm vitest run --shard=2/2` — exit 0, 520 files passed (5444 tests passed, 6 skipped)
- `pnpm build` (run alone, after the tests) — exit 0
- `pnpm test:db` — not run (CI-only, needs Postgres); no DB or `src/server/**` file changed
- `risk_tier.py --files` on the branch's files — `medium`; no High path

The counts match impl-log.md.

### Regression evidence (bug ticket)
With `origin/main`'s `src/lib/presence/spawn.ts` in place of the fix, `spawn.test.ts` gives 5 failed, 6 passed. R1 fails with
`expected [ Array(3) ] to deep equally contain { x: +0, y: +0 }`, which is a spawn in the pocket. R2 (today's tiles) and
the 5 existing cases pass on the old code. The file was restored: 11 passed, clean tree.

### Acceptance criteria
- [x] A closed-off door entry is never a spawn, and the member can walk to any free tile of the region — evidence: R1 (200 ids, real `walkGrid` and `pathTo`); demo "Pocketed door": click on tile (7,2) gives 0 `[data-move-cue]`, 1 `[data-move-marker]`, and the member arrives.
- [x] Lobbies with every entry connected keep today's tiles, where possible — evidence: R2 passes on old and new code; one-off old/new comparison on 60,000 random grids: all 26,495 grids with one free region give the same tile.
- [x] A lobby with no door spawns in the largest free region — evidence: R3.
- [x] Seat rooms are unchanged — evidence: no change to `walk-path.ts`, `walk.ts`, `move.ts`, `remote.ts` or `src/server/**`; each call that can see a seat room is guarded by a null seat (callers below); full suite green.

### Behaviour checked
- **Callers** (read): `home.ts:23` (used by `ownMove.ts:230`), `remote.ts:134`, `walk.ts:270`, `move.ts:389`, `move.ts:435` and `lottery/near.ts:61` run it only for a null seat; `server/presence/spawn.ts:23` serves lobby check-in. All share the function, so client and server agree. `walk.ts:272` falls back to the existing fade when no door path reaches the spawn.
- **Null result**: null on the same grids as the old code in the 60,000-grid comparison, so 409 `lobby_no_space` is unchanged.
- **Tie-break**: largest, then a region with a door entry, then first in row-major order. R5 covers all three cases, and an independent flood fill agreed on the 7,676 random grids with a tie.
- **Cost**: about 1 ms per call on an empty 64 x 64 room (the size cap).
- **Demo**: no page or console errors; the default view returns after the toggle is switched off.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R4: every source file is in the plan; `work/ming-todo.md` is workflow bookkeeping (the plan-approval step), not implementation.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `src/app/dev/roommap-lobby/LobbyDemo.tsx:68,76,84`: the check-in/out buttons are disabled in pocket mode but look the same as enabled ones (dev page only).

### Ming verification after merge
- In the production lobby from the report: reload, check in as the member who reported it, and click a free floor tile. The character walks, with no red X.

### Follow-ups (out of scope)
- A layout edit can still wall in a member who is already standing or sitting (from the plan).
- The layout editor has no warning for a closed-off door entry (from the plan).
