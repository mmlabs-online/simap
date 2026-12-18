## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — green
- `pnpm typecheck && pnpm check:layers` — green ("2572 files, no violations")
- `pnpm test` — 10876 passed | 7 skipped, exit 0 (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only, no DB or schema change; not run

### Acceptance criteria
- [x] Regression test fails before fix, passes after — evidence: `placement.test.ts` "BUG-045" describe (4 tests); impl-log records 2 failing before the fix (baseY 7*32 vs 6*32; masksFor returned sofa ops at feet 6*32). Consistent with the old code `(row+1)*TILE` with row = bottom row. All pass now.
- [x] Sitters on both tiles of east/west vertical sofa in front; bottom tile, horizontal sofa unchanged; walker behind still masked — evidence: tests for rotations 90 and 270 (feet 6*32 and 7*32), rotation 0 baseY 6*32, desk.single rotation 90 stays 7*32, walker feet 5*32 masked. `sortRow` untouched, so draw order is unchanged.
- [x] Lobby demo seats members on top tiles (5,5) and (8,5) — LobbyDemo.tsx diff; screenshot `work/tickets/BUG-045/screenshots/lobby-sofa-sitters.png` viewed: both top-tile sitters fully drawn in front of their sofas.
- [x] All checks pass — see above.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: change is in `src/lib` (lib imports lib only) and a dev page. R4: only plan files changed; no High paths touched. R5: new logic has tests.

### Blockers from review agents
None

### Nits (do not block)
- I did not re-run the new tests against the pre-fix code; the failing-before result rests on impl-log plus the code reading (old baseY = bottom row).
- `sitLineRow` is keyed by fixture id and only covers `layout.fixtures`; fine today since only fixtures are sittable occluders.
- The screenshot is 2200 px wide, 137 KB; acceptable.

### Follow-ups (out of scope)
- None

### Ming verification after merge
None (plan lists none). PR should link the screenshot with a `?raw=true` URL (CLAUDE.md UI PR rule).
