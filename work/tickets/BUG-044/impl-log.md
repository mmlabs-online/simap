# Implementation log — BUG-044

## Attempt 1

### Regression test first
Added the four "BUG-044" tests to `src/lib/sprites/placement.test.ts` and ran `pnpm test src/lib/sprites/placement.test.ts -t BUG-044` before the fix: 2 failed (occluder line 7*32 instead of 6*32; `masksFor` returned the sofa ops for feet 6*32), 2 passed (walker masked, horizontal/non-sittable unchanged). After the fix all 4 pass.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/placement.ts` | Fix: `sitLineRow` map (fixture id -> top sit row); occluder `baseY` uses it. `sortRow` untouched. |
| `src/lib/sprites/placement.test.ts` | The four BUG-044 tests (plus a `masksFor` import) |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | Sitters moved to the top tiles (5,5) and (8,5); comment updated |
| `work/tickets/BUG-044/screenshots/lobby-sofa-sitters.png` | UI PR screenshot |

### Checks
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers` ("2572 files, no violations"): green
- `pnpm test`: Test Files 1014 passed | 1 skipped; Tests 10876 passed | 7 skipped
- `pnpm build`: exit 0

### Screenshot
Lobby demo after two "Check in one more" clicks: the sitters on the top tile of both the east and west vertical sofas are fully drawn in front of the sofa (checked by eye).

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only the plan's files changed; no refactors.
