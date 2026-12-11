## Attempt 1 — 2026-12-11
Verdict: PASS

Reviewed head `ba83c5c7` on `ticket/SIM-119.4c` against `origin/main`.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 2244 files, no violations".
- `pnpm test`: exit 0, "Test Files 883 passed | 1 skipped (884); Tests 9078 passed | 7 skipped (9085)".
- `pnpm build`: exit 0, compiled successfully.
- `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap pnpm test:db` (throwaway DB): exit 0, "Test Files 74 passed (74); Tests 1176 passed (1176)". Same counts as impl-log.

### Acceptance criteria
- [x] 1 (AC1 / D116) Grid saved at once, version +1, one `room.layout_resize` audit row with meta `{code, from, to, version}`. Evidence: `src/server/layout/resize.ts:88-109` (update, then `writeAudit` in the same `withTx`); `src/server/layout/resize.db.test.ts:91-102` ("grow ...") and `:104-129` (shrink to exactly the minimum gives 200, version 4). Both green.
- [x] 2 Below the minimum gives 409 `layout_out_of_bounds` with `min`, and nothing is written. `min` equals the POST's minimum. Evidence: `resize.ts:59-63`; `resize.db.test.ts:104-129` (w-1 and h-1 refused separately; state and audit count unchanged); `:131-136` (`min` equals `loadAiRoomContext(...).min` for a room with a seat at rotation 90, a chair-only seat and a fixture). Structurally shared through `savedLayoutMinimum` (`src/lib/layout-editor/resize.ts:46-58`, used at `src/server/layout-ai/context.ts:76` and `resize.ts:59`).
- [x] 3 Stale `baseVersion` gives `layout_stale` with no extra fields and writes nothing. A retry after success is stale. Evidence: `resize.ts:53-55` (checked before same-size, D194); `resize.db.test.ts:138-147`.
- [x] 4 Same size gives `changed:false`; version, `updated_at` and audit count are unchanged. Evidence: `resize.ts:64-66`; `resize.db.test.ts:149-158`.
- [x] 5 Floor rule matches the editor; going over the cap gives 409 without `min`. Evidence: `resizeFloors` at `src/lib/layout-editor/resize.ts:35-43`, used by `draft.ts:300` and `resize.ts:70`; `resize.test.ts` `resizeFloors` cases; `resize.db.test.ts:160-179` (stretch/clip/drop) and `:181-197` (cap: no `min` key, nothing written). The existing `draft.test.ts` / `editor.golden.test.ts` stay green in `pnpm test`.
- [x] 6 Unsaved room: grid saved, `floor_zones` kept, then reads as saved. Evidence: `resize.ts:68,84-85,91` (`coalesce($5::jsonb, floor_zones)` with null); `resize.db.test.ts:199-221`. Stored zones are re-sanitised on read by `resolveLayout` (`src/lib/sprites/resolve-layout.ts`), so keeping them is safe.
- [x] 7 (R6) A foreign or unknown room gives 404 and nothing is written. Evidence: every query goes through `orgQuery` with `org_id = $1` (`resize.ts:44-49, 88-95`); `resize.db.test.ts:223-234`.
- [x] 8 The audit insert and the room update are atomic. Evidence: `resize.db.test.ts:236-256` (failing pool; state unchanged).
- [x] 9 (AC3, R7) PUT is wrapped by `withAuth({tier:"admin"})`, and a Manager gets 403 without the service running. Evidence: `src/app/api/rooms/[id]/layout/ai/size/route.ts:45,62`; `size-routes.test.ts:51-70` (WITH_AUTH_MARK for POST and PUT; Manager 403 for both; `saveRoomSize` not called); `:183-214` (no mapped result is 401/403).
- [x] 10 Route boundary: 404, 400 (+`field`), 503, no-store. Evidence: `route.ts:47-61` (order uuid, `readJson(req, 1024)`, parse, pool, service); `apiError` sets no-store (`src/server/http/respond.ts:6`), and so does `withBody` (`route.ts:18-20`); `size-routes.test.ts:150-181`.
- [x] 11 `parseAiSizeSaveBody` checks exact keys and bounds. Evidence: `src/lib/validate/layout-ai-run.ts:30-43`; `layout-ai-run.test.ts` `parseAiSizeSaveBody` cases.
- [x] 12 `readAiSizeSaveResponse` contract. Evidence: `src/lib/layout-ai/api.ts:50-60`; `api.test.ts` `readAiSizeSaveResponse` cases.
- [x] 13 Checks green: see above.
- [x] Ticket AC "Tests per the SIM-119.4 plan": all are present (too small with `min`, stale, same-size no-op, floor zones, audit row, version bump), plus the lease test (`resize.db.test.ts:258-266`, D194 "no lease check").

Ming verification after merge: none for this ticket. The SIM-119.4 item still applies: after SIM-119.5, confirm on production that a confirmed size changes the room size in the editor.

### Scope
Every changed file is in the plan's file list. `ticket.md` has only workflow edits (state, claim, approval notes), and impl-log/plan/consult are ticket files. No migration. No High path changed: `src/server/http/**` is imported but not edited, and `route.ts` does not match `.github/risk-tiers.yml` high. D194 defaults are honoured: no `runId`, no lease check, stale wins over same size, 1 KB body cap.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/server/layout/resize.ts:1` has `import "server-only"`. Lib files stay pure. `check:layers` is clean.
- R6: the scope comes from the verified token on every query.
- R7: 401/403 come only from `withAuth`. Domain refusals are 404/409, and each one is thrown inside the transaction before the write, or the transaction rolls back.
- R2: no schema change. R3: no env or secrets. R4/R5: in scope, with tests.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/layout-editor/draft.ts:2`: `FloorZone` is now unused. Plan step "Drop the now-unused `FloorZone` import" was not done, and tsc does not flag it because there is no `noUnusedLocals`.
- `src/app/api/rooms/[id]/layout/ai/size/route.ts:15-16`: the comment "2,000 code points ... plus the JSON wrapper" now sits on `SAVE_BODY_MAX` instead of `BODY_MAX` (l.17). Move `SAVE_BODY_MAX` below `BODY_MAX`, or give it its own comment.
- `size-routes.test.ts:157`: the 1,025-byte body is `"x".repeat(1025)`, which is invalid JSON anyway. The test passes even without the size cap. A valid JSON body over 1,024 bytes would actually exercise `SAVE_BODY_MAX`.

### Follow-ups (out of scope)
- From impl-log: the existing SIM-112 audit test in `src/server/layout/layout.db.test.ts` reads audit rows without `order by`, which makes it flaky. It was green in this review run.
- A1 (cross-ticket): the SIM-119.4b recording transaction must refuse with `layout_stale` when the grid or version changed during the run (already in D194).

## Addendum (orchestrator, 2026-12-11): post-PASS polish 1a59762d
- Reviewer nits 1–3 applied: removed the unused `FloorZone` import, moved the body-cap comments to the right constants, and the over-cap test body is now valid JSON.
- Security note 10: the same-size no-op now needs `read.saved`. A room whose stored grid reads as unsaved (e.g. 100×100) gets a same-size PUT answered by the bounds check (409) instead of `changed:false` (new DB test).
- Checks re-run by the implementer: format:check, typecheck, check:layers, test (9078 passed), build and test:db (1177 passed) are all green. The verdict stays PASS.
