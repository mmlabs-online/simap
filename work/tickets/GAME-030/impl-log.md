# Implementation log — GAME-030

## Attempt 1

### Files touched
| File | Required because |
|---|---|
| `src/lib/api/error.ts` | New codes `position_invalid`, `too_many_moves` |
| `src/ui/copy/api.ts` | `apiErrorMessage` covers every code |
| `src/lib/validate/position.ts` + `.test.ts` (new) | Strict body parser |
| `src/lib/realtime/position-rate.ts` + `.test.ts` (new) | OQ-125 limits and pure decider |
| `src/lib/realtime/positions.ts` (new) | Response DTO types |
| `src/server/realtime/positions.ts` + `positions.test.ts` (new) | In-memory store, limiter, grid cache, singleton |
| `src/server/realtime/hub.ts` + `hub.test.ts` | Additive `callerStreams` / closedAt (60 s rule) |
| `src/server/positions/positions.ts` (new) | Service: checks, grid, validation, lazy filter |
| `src/server/positions/positions.unit.test.ts` (new) | Service tests with fake db/clock |
| `src/server/positions/positions.db.test.ts` (new) | Real-DB tests |
| `src/app/api/rooms/[id]/position/route.ts` + `route.test.ts` (new) | POST own position |
| `src/app/api/rooms/[id]/positions/route.ts` + `route.test.ts` (new) | GET room positions |
| `work/tickets/GAME-030/impl-log.md` | This log |

### Tests added
Validator, rate decider, store/limiter/grid cache, hub callerStreams (4 cases), service unit (13), both routes, DB suite (7 cases).

### Check results
- `pnpm format:check`: all matched files use the correct format
- `pnpm typecheck`: clean
- `pnpm check:layers`: 1643 files, no violations
- `pnpm test`: 6729 passed | 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db`: NOT RUN. Docker daemon unavailable here (`docker compose up` failed: no docker.sock) and no local postgres. `positions.db.test.ts` is typechecked and formatted but never executed; CI must run it. Likely fragile points: the layout-save case (body shape, `sofa` fixture) and tile choice from the default layout.

### Out-of-plan files
None.

### Follow-ups
- `listRoomPositions` takes an extra `sub` argument (plan signature omitted it; `getRoomLayout` needs it for the uuid cast).
- `positions.unit.test.ts` mocks `@/server/layout/layout`.
- Record the single-instance decision (plan question 3) in `work/decisions.md` (orchestrator).
- GAME-031 should treat `hub.callerStreams` as done.

### Scope self-check
No migration, no `writeAudit`, no `console.*`, no `src/server/http/**`, no env names, no file with `auth`/`config` in its name. Layout save clears only invalid positions (spec), per plan.
