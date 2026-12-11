# Consult: api-platform-engineer (SIM-119.4c)

Consult for SIM-119.4c (PUT size). I read the plan's Size save step 9 and A6, the API contract row, the impl-log "moved" list, the merged POST route and `save.ts`. The SIM-119.4 consult and plan settle most of the contract, and I only add what they leave open.

## Findings
- Settled by SIM-119.4 (no change needed):
  - Body is `{w, h, baseVersion}` with only those keys.
  - The 200 body is `{w, h, layoutVersion, changed}`.
  - The transaction order is: lock the room (`for update`), check version, read the resolved layout, compute `min`, check bounds, no-op on same size, apply the floor rule plus the rules guard, update with `layout_version + 1`, then write the `room.layout_resize` audit row.
  - No occupancy, AI-setting or lease check (A6).
  - `min` is carried on `layout_out_of_bounds`.
- The plan's PUT has no `runId`. Only `generate` requires an `ok` size-step `runId` (Q3, D115). Your brief mentions "runId validation", but the PUT contract has no such field.
- Gaps left open:
  1. A PUT that lands while a generate holds the lease bumps `layout_version`. Generate re-reads the version at recording and returns it as `baseVersion`, so a draft built for the old size would carry a fresh version and slip past `layout_stale`.
  2. After a lost response, the client's retry of a successful PUT gets `layout_stale`. The plan checks stale before the same-size no-op.
  3. The plan caps the POST body at `AI_PROMPT_MAX*4+256`. The PUT needs a much smaller cap.
  4. The plan doesn't say which `field` is reported for a bad `baseVersion` or for a body of the wrong shape.
  5. The `min` on `layout_out_of_bounds` has two sources: items that don't fit, and the rules guard failing.

## Recommendations
1. **No `runId` on the PUT (default).** The PUT is a plain Admin room resize (D116, A6). It must work after the Admin edits `w` and `h` in the dialog, and it must not depend on the AI feature being on. `ai_layout_runs` already links the size run to the later `generate`. If Ming wants the link in the audit, accept an optional `runId` and put it in audit `meta` only, with no lookup. If it is present, only check the uuid format. Never require it, and never return 422 for it.
2. **Lease interaction.** Keep A6, with no lease check in `saveRoomSize`. Put the guard in SIM-119.4b instead. Its recording transaction should lock the room, compare `grid_w`/`grid_h` and the version with the values read at the start, and refuse with 409 `layout_stale` if either changed. This keeps the PUT's R7 surface minimal. Add one DB test in 4b: PUT during a held lease succeeds, and the later generate recording gets `layout_stale`.
3. **Stale versus same-size order.** Keep the plan's order (stale check first). The 200 body carries no layout, so a client with a stale version should reload anyway, and SIM-119.5 reloads after the PUT. The 409 body should stay `{error:{code:"layout_stale"}}` (as in `save.ts`), with no extra fields. Add a test that the retry after a successful PUT gets `layout_stale`, and that the same size with the current version returns `changed:false` with no audit row and no version bump.
4. **Validation (`parseAiSizeSaveBody`).**
   - `w` and `h` are integers from 1 to 64 (`LAYOUT_LIMITS`), and `baseVersion` is an integer from 0 to 2^31-1.
   - A non-object body, an array, an extra key or a `__proto__` key gives `field:"body"`.
   - The `field` for a bad value is the offending key.
   - The route validates the uuid id first (404), then reads the body with `readJson(req, 1024)` (400 `invalid_request`), then parses (400 plus `field`), then calls `getPool()` (503), then `saveRoomSize`.
5. **Error codes.** Keep the plan's table.
   - Add `min` to `layout_out_of_bounds` only when the item minimum is the cause.
   - Always add `min` for the item-minimum case, and test that it equals the `minimumGridSize` the POST returned as `room.minW/minH`.
   - If the rules guard fails with the size at or above the item minimum, answer 409 `layout_out_of_bounds` without `min`.
   - 404 covers a room outside the org (R6). Foreign and missing rooms are indistinguishable.
   - Nothing in `saveRoomSize` returns 401/403. The route test "PUT carries WITH_AUTH_MARK" and the Manager 403 test come from `withAuth` (R7).
6. **R6 and audit.** Every query goes through `orgQuery` with the scope's `org_id`. The audit row has `actorSub`, `action:"room.layout_resize"` and meta `{code, from, to, version}`. It must carry no prompt or key, since the PUT never sees them. Test that the audit row and the room update roll back together (force the audit insert to fail, then assert `grid_w`, `grid_h` and `layout_version` are unchanged). Add `room.layout_resize` to the audit action labels or copy, if audit actions are enumerated. Grep for where `ai_layout.generated` is registered.
7. **Headers.** `Cache-Control: no-store` on every PUT answer, as for the POST.

## Risks
- Without rec. 2, a draft can be generated for a room size the Admin has since changed.
- The PUT bumps `layout_version`, so any other open editor gets `layout_stale` on its next save. This is expected, but state it in the UI copy for 119.5.
- If the `resizeFloors` extraction from `draft.ts` changes behaviour, `editor.golden.test.ts` catches it. Keep that refactor in the same commit as the new server code.
- An unsaved room (`grid` null) has a 1x1 minimum and keeps its floor zones as stored. Cover this with a DB test.

## Open questions (default)
1. Should the PUT take an optional `runId` for the audit link? Default: no.
2. Should the PUT refuse while an AI lease is live (409 `ai_run_in_progress`)? Default: no; 4b guards at recording instead.
3. Should a same-size PUT with a stale `baseVersion` return 200 `changed:false` instead of `layout_stale`? Default: no; stale wins.

Files: /home/user/wt-SIM-119.4c/work/tickets/SIM-119.4/plan.md (lines 365-385, 481-483), /home/user/wt-SIM-119.4c/src/server/layout/save.ts, /home/user/wt-SIM-119.4c/src/app/api/rooms/[id]/layout/ai/size/route.ts.
