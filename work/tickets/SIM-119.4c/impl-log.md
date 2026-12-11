# Implementation log — SIM-119.4c

## Attempt 1
Files touched (each required by plan.md):
- `src/lib/layout-editor/resize.ts` (+`resizeFloors`, `savedLayoutMinimum`), `resize.test.ts`
- `src/lib/layout-editor/draft.ts` (`resizeRoom` uses `resizeFloors`; private `resizeFloor` removed)
- `src/server/layout-ai/context.ts` (uses `savedLayoutMinimum`)
- `src/lib/layout-ai/api.ts` + `api.test.ts` (`AiSizeSaveResponse`, `readAiSizeSaveResponse`)
- `src/lib/validate/layout-ai-run.ts` + `.test.ts` (`parseAiSizeSaveBody`)
- `src/lib/api/error.ts` (`min?` on `ApiErrorBody`)
- `src/server/layout/resize.ts` (new, `saveRoomSize`), `resize.db.test.ts` (new)
- `src/app/api/rooms/[id]/layout/ai/size/route.ts` (PUT), `size-routes.test.ts`

Tests added: all listed in the plan (lib, validator, reader, route, 11 DB tests).

Checks: format:check clean; typecheck clean; check:layers no violations (2244 files); `pnpm test` 9078+ passed; `pnpm build` ok;
`pnpm test:db` 74 files, 1176 tests passed (one earlier run hit a flaky ordering assertion in the existing
`layout.db.test.ts` SIM-112 audit test; rerun green).

Out-of-plan files: none.
Follow-ups: the existing SIM-112 audit test in `layout.db.test.ts` reads audit rows without `order by` (flaky).
Scope self-check: only plan files changed; no migration; no 401/403 outside withAuth.

## Post-PASS polish

Review nits and review-security note 10:
- `src/lib/layout-editor/draft.ts`: removed the unused `FloorZone` import.
- `size/route.ts`: the "2,000 code points" comment now sits above `BODY_MAX`; `SAVE_BODY_MAX` has its own comment.
- `size-routes.test.ts`: the over-cap PUT body is valid JSON padded by a string field, so only the size cap rejects it.
- `src/server/layout/resize.ts`: the same-size no-op now needs `read.saved`.
- `resize.db.test.ts`: new test. A stored grid of 100x100 (over the 64 limit, allowed by the DB checks) reads as unsaved. A same-size PUT is now refused with 409 `layout_out_of_bounds` and nothing is written. A write that makes such a room read as saved is not reachable, because any size that passes the rules also differs from an invalid stored size.
