## Attempt 1 — 2026-12-05

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/wardrobe-upload.ts` | `validateWardrobeReplaceQuery` (D-J, D-E) |
| `src/lib/validate/wardrobe-upload.test.ts` | tests for the replace query |
| `src/server/wardrobe/sheet.ts` | `replaceWardrobeSheet` service |
| `src/server/wardrobe/sheet.test.ts` | unit tests with call-order fakes |
| `src/server/wardrobe/sheet.db.test.ts` | real-Postgres tests (version, cross-org, builtin, CAS loss, audit) |
| `src/app/api/wardrobe-items/[id]/sheet/route.ts` | `PUT` (tier admin) |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts` | PUT route tests |

### Tests added / changed
- wardrobe-upload.test.ts › validateWardrobeReplaceQuery (accepts licence only; 400 / 422 cases)
- sheet.test.ts › replaceWardrobeSheet (refusals before upload, slot/recolourable check, call order, CAS loss, item gone, Drive failure, tx throw before/after update, old-file delete failure)
- sheet.db.test.ts › replace wardrobe sheet (db) (version bump + old file delete, keeps fields, cross-org 404, builtin 422, CAS loss 409, audit row)
- wardrobe-sheet-routes.test.ts › PUT (tier, bad uuid, query/body refusals, no body read without licence, service refusal mapping incl. cells, 200 no-store)

### Checks (actual output summary)
- typecheck + check:layers: exit 0 ("no violations")
- format:check: all files formatted
- test: exit 0 (contact-sheet flake did not occur)
- test:db (throwaway superuser role and DB, dropped afterwards): 43 files, 667 tests passed
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `Abort` / `refuse` / `inTx` in `character-options/edit.ts` only accept `EditRefusal` codes (no `image_changed` / `not_allowed`), so replace returns `null` from the tx on a lost CAS (an empty tx commits, no rollback) and maps it to 409 afterwards, as `setDeviceTypeImage` does.
- The POST route drops `cells` from service refusals (it has none today); PUT forwards them via a local helper.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +120 production lines, +400 test lines.
