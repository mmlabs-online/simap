# Implementation log — SIM-303

## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/sit-spots.ts` | The seven chairs of the large set are sit spots with their index and facing |
| `src/server/realtime/positions.ts` | `PositionEntry.chair` (index and age of the claim) |
| `src/server/xidach/chair-owner.ts` (new) | One org-scoped query for the caller's chair in the room's current round |
| `src/server/positions/positions.ts` | Owner check, newer-claim check, freeing a held chair, chair identity in both re-checks |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Code `not_your_chair` and its text |
| `docs/spec-v1.md` | The two clarifications of the plan and a change log row |

### Decisions
- The set does not go through `SIT_RULES`: its chairs face different ways, so `sitSpotsOf` handles the key first.
- The stored entry and the "newer claim" list are read after the owner query. No await lies between that read and the write.
- A moved sitter keeps their check-in and work date; `updatedAt` and `heldSince` restart.
- `placement.ts` is unchanged. Its fallback picture (atlas without the set's part frames) now takes the set's top chair row as depth line, so sitters draw in front of it (the BUG-045 rule). Existing tests pass.

### Deviations from the plan
None. In the DB test "a new round over old sitters" both rounds are `finished` (added directly), because a round with bets cannot be cancelled. Cancel has its own test.

### Tests added / changed
- `sit-spots.test.ts` › large set gives the seven chairs; old table none
- `walk-path.test.ts` › chairs are sit spots and still block; a set partly outside gives only inside chairs
- `positions.unit.test.ts` › `xì dách chairs (SIM-303)`: owner rule, identical refusal with no write or signal, no owner query elsewhere, failed query, round over, entry gone during the query, late older claim, displacement, checked-out holder, top wall, lobby member, four table moves/removals
- `positions.db.test.ts` › `xì dách chairs (db, SIM-303)`: two parallel bets, newer round over sitters, cancel, reveal at 9 s and 11 s, other room and org, check-out/move/removal with round, hands and ledger unchanged
- `route.test.ts` › 409 `not_your_chair`; every refusal body is now compared whole (`{ error: { code } }`)

### Proof that the tests catch the mistake
Each change below was made temporarily, the tests were run, and the file restored. All failed:

| Temporary break | Failing test |
|---|---|
| Stored entry read before the owner query | entry goes while the query runs |
| No newer-claim check | late write with an older claim |
| Free tile judged from the chair, not from home | top wall; lobby member |
| No chair identity in the re-check | moved two tiles left; replaced by a sofa |
| Held chair answers `spot_taken` | identical refusal (and two others) |
| Owner query on any sit | only a chair asks for the owner |
| Caller looked up before picking the current round | DB: newer round over old sitters |

### Checks (actual output summary)
- format:check: exit 0, all matched files formatted
- check:layers: exit 0, 3009 files, no violations
- typecheck: exit 0
- test: exit 0, 1184 files passed, 1 skipped; 13166 tests passed, 7 skipped
- build: exit 0
- test:db (`src/server/positions src/server/xidach src/server/layout`): exit 0, 16 files, 362 tests passed

### Out-of-plan files
None.

### Not verified
- Nothing in a browser: the large set cannot be placed until SIM-304, and no screen changes here.
- The full `pnpm test:db` suite (CI runs it); only the three folders above.
- Behaviour across two server processes during a deploy.

### Follow-ups (noticed, not done)
- Bug ticket (from the plan): `checkKioskReach` ignores a position with an older layout version until a positions read; re-check the entry against the current grid.
- SIM-304: `not_your_chair` handling in `usePositions.ts` / `position-answers.ts`.
- SIM-302's review says a layout save drops stored positions; it keeps those still valid (the old review file is not edited).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat`; about 130 changed lines of product code, the rest tests.
