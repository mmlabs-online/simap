## Attempt 1 — 2026-12-29

### Regression test before the fix
`src/lib/sprites/placement.test.ts` › `BUG-046: a tall item in front of a seated character covers it (idle off and on)`,
written first and run on the unchanged product code (`npx vitest run src/lib/sprites/placement.test.ts -t BUG-046`):

```
FAIL  src/lib/sprites/placement.test.ts > BUG-046 seated characters behind tall items > BUG-046: a tall item in front of a seated character covers it (idle off and on)
AssertionError: expected 6 to be less than 5
 ❯ src/lib/sprites/placement.test.ts:2258:20
    expect(avatar).toBeLessThan(off.ops.findIndex(keyed("decor.tet.mai")));
Tests  1 failed | 136 skipped (137)
```

### DEVIATION from plan step 3 (needs the reviewer's and Ming's eye)
The plan says every op in front covers a sitter except the seat's own, and assumes a neighbour's desk hides "a few
pixels". That premise is false. The default layout (`default-layout.ts`, 3 x 2 pitch, any room with no saved layout)
puts the next desk row directly under the chair row: built as planned, 8 of 12 seated members shrank to a sliver of hair
(`screenshots/rejected-default-layout-plan-step-3.png`).

Implemented instead: **no seat's desk, chair, devices or desk goods cover a seated character** (own or neighbour's).
Fixtures, walls, the Tết scene, custom items and static pets cover by the walkers' depth rule. All ticket criteria still
hold and desk layouts look as before. Consequence: a neighbour seat's desk no longer "partly hides" a seated person
(PRE-09 read literally); it did not before this ticket either, except behind the own desk and by row order for south
sitters, both unchanged. The rule lives in `splitStanding` (`seated-cover.ts`).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/seated-cover.ts` (new) | Which ops cover a sitter and where they sort, one rule for idle off and on |
| `src/lib/sprites/placement.ts` | Records furniture, wall and static pet ops with their depth line; idle mask; static order |
| `src/lib/sprites/placement.test.ts` | Tests |
| `src/app/dev/tet-scene/TetSceneDemo.tsx` | Comment about BUG-046 became false |
| `work/tickets/BUG-046/screenshots/` | UI PR screenshots |

### Tests added / changed
All in `placement.test.ts` › `BUG-046 seated characters behind tall items`: the regression test above; all four facings
(mai, đào, Christmas tree, tall plant); `scene.tet`; two rows behind; item behind; own things; east-facing tie; vertical
sofa and side by side; order between sitters; resting pet; walls and door; custom image and placeholder; default layout
desk rows do not cover (new, for the deviation); room with nothing in front.

Test setup notes: a 48 px `plant.tall` cannot reach a south sitter over a 1-row desk, so that one case uses a chair-only
seat. The placeholder case uses a 1x2 item starting on the chair tile (a placeholder has no overhang).

The golden snapshot is unchanged.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: 2888 files, no violations
- format:check: all matched files use the correct format
- test: 12305 passed, 7 skipped
- build: exit 0
- db integration: not run (CI-only, no DB change)

### Performance (VIS-05)
- Masks are built once in `buildDrawList`, not per frame.
- `/dev/roommap-busy` (`next dev`, headless Chromium, three 12 s readings): after p50 16.7 ms, p95 16.7-16.8 ms,
  0.0% over 20 ms; before (old `placement.ts`) p50 16.7 ms, p95 16.7-16.8 ms, 0.0%.
- `buildDrawList` on the busy room (105 seats, median of 60 in Vitest): idle on 4.2 -> 5.3 ms, idle off 3.8 -> 5.7 ms;
  idle mask ops 90 before and after. Measured with the same `seated-cover.ts`; "before" is `placement.ts` at HEAD.

### Screenshots (deviceScaleFactor 2)
`before-` / `after-dev-tet-decor.png`, `before-` / `after-dev-tet-scene.png`, `after-default-layout-tall-items.png`
(default layout with a mai and a Christmas tree; idle off above, on below), `rejected-default-layout-plan-step-3.png`.
Looked at: tall items cover the people behind them; own chairs, desks and desk goods look unchanged; side-by-side and
front/back desk rows (temporary dev page, removed) show no cut-offs. In the walled Tết scene demo the seated member
behind the scene is now completely hidden.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Should a neighbour's desk partly hide a seated person? It needs art-aware masking or wider default row spacing.
- Walkers are still hidden by the next desk row in the default layout (existing behaviour, not changed).
- The ticket cites `docs/spec-v1.md:2277`; the *Drawing* paragraph is now at `:2327`.

### Scope self-check
- Could the diff be smaller? No: one new helper file, small edits in `placement.ts`, tests.
- Diff size: see `git show --stat` of the `BUG-046` commit.
