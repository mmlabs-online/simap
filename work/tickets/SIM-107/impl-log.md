# Impl log — SIM-107

## Attempt 1

No 107a/107b split needed (product diff about 600 lines incl. markup, within the plan's single-ticket estimate).

### Files touched
| File | Required because |
|---|---|
| `src/ui/mapItems/map-items-api.ts` | Hoisted `call` to exported `apiCall` (plan 1); behaviour unchanged |
| `src/ui/mapItems/seat-sets-api.ts` (new) | Client for GET/POST /api/seat-sets, PATCH /api/seat-sets/{id} |
| `src/ui/mapItems/seat-sets-state.ts` (new) | Pure helpers (options, form, submitPlan, error message, settle, hide toggle) |
| `src/ui/mapItems/SeatSetsSection.tsx` (new) | List view and container (AC1, AC3, AC4, AC5) |
| `src/ui/mapItems/SeatSetDialog.tsx` (new) | Create/edit dialog on `EntityFormDialog` (AC2, AC3, AC5) |
| `src/ui/mapItems/MapItemsView.tsx` | `seatSets` slot after the header when access is ok |
| `src/ui/mapItems/MapItemsPage.tsx` | Mounts `SeatSetsSection` (Admin only; forbidden branch unchanged) |
| `src/ui/mapItems/test-items.ts` | `seatSet()` fixture |
| `src/ui/copy/mapItems.ts` | `seatSets` copy block (own `item_in_use` text using `rooms`, per SIM-106 review note) |
| Tests: `seat-sets-api.test.ts`, `seat-sets-state.test.ts`, `SeatSetsSection.test.tsx`, `SeatSetDialog.test.tsx`, `MapItemsView.test.tsx` | R5 |

### Deviations
- Added copy `seatSets.submitCreate` ("Create") for the create submit button and `edit`, `loading` labels; not in the plan's list, copy-only.
- Tests match HTML-escaped apostrophes by asserting on substrings without them.

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: 1331 files, no violations.
- `pnpm test`: Test Files 517 passed | 1 skipped; Tests 5102 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db`: not run (no server/db code touched).

### Out-of-plan files
None.

### Follow-ups
- None.

### Scope self-check
Only files in the plan list changed; no art, palette or seat-switch work.
