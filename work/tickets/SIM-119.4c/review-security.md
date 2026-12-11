# Security review: security-ai-generated-code-auditor (SIM-119.4c)

## Security review: SIM-119.4c (PUT /api/rooms/[id]/layout/ai/size)

**Verdict: no blockers, no should-fix items.** I read the route, the service, the validator, `withAuth`, `orgQuery`, `writeAudit`, `readJson`, `apiError`, `withTx`, `save.ts` (to compare locking), `lease.ts` and `visibleRoomSql`. I did not run any checks. The impl-log says all checks are green, including `test:db`, but I have not re-run them.

### Findings

🔴 Blockers: none.

🟡 Should-fix: none.

🟢 / 💭 Notes:

1. 🟢 **Org scoping (R6) is correct.**
   - Every query in `/home/user/wt-SIM-119.4c/src/server/layout/resize.ts` goes through `orgQuery`, which rejects SQL without `org_id = $1` and binds `$1` to `scope.orgId`. That covers line 48 (select … for update), line 91-93 (update), and indirectly `readLayoutRows`, `listMapItems` and `writeAudit`.
   - A room in another org gets no row, so the answer is 404 and nothing is written.
   - The service reads no roles. The admin gate is `withAuth({tier:"admin"})`.

2. 🟢 **401/403 only from `withAuth` (R7).**
   - The PUT handler (`/home/user/wt-SIM-119.4c/src/app/api/rooms/[id]/layout/ai/size/route.ts:45-63`) can only answer 400, 404, 409, 503 or 200.
   - `SizeSaveRefusal` (resize.ts:12-15) is typed to 404 and 409, so the compiler blocks a late 401/403.
   - Every refusal is thrown inside the transaction before the update, or rolled back with it.

3. 🟢 **Locking and lost updates.**
   - The room row is locked with `select … for update` (resize.ts:48), then `layout_version` is checked against `baseVersion`. This is the same order `saveRoomLayout` uses (`save.ts:66-70`), so the PUT, layout saves and other PUTs are serialised.
   - The update bumps `layout_version` while the lock is held. A retried PUT therefore gets `layout_stale`.
   - `save.ts:237` and resize.ts:91 are the only writers of `grid_w`/`floor_zones`, and both lock the room and bump the version.
   - The audit row is written in the same transaction (atomic, AC8).

4. 💭 **Race with the AI lease (deferred to SIM-119.4b, not a 4c defect).**
   - The PUT does not check the lease, by design (plan A6/Q2, approved). An Admin can resize a room while a generate run holds the lease, and that run would then work from the old grid.
   - The guard is assigned to SIM-119.4b's recording transaction (plan A1): lock the room, compare `grid_w`/`grid_h`/`layout_version` with the values read at the start, and refuse with 409 `layout_stale`.
   - Follow-up: make sure that requirement and its DB test ("PUT during held lease → 200, then the generate recording gets `layout_stale`") are written into the SIM-119.4b ticket before 4b is planned. Otherwise a generate run can write a layout built for a stale size.

5. 🟢 **Input validation and body cap.**
   - `parseAiSizeSaveBody` (`/home/user/wt-SIM-119.4c/src/lib/validate/layout-ai-run.ts:34-43`) requires exactly the keys `w`, `h`, `baseVersion`, with integer bounds (`w`/`h` 1..64, `baseVersion` 0..maxVersion).
   - `readJson(req, 1024)` enforces the content-type, the declared length and a cap on the bytes actually streamed.
   - A non-canonical uuid answers 404 before the body is read.

6. 💭 **Misplaced comment (cosmetic).** At route.ts:15-16, the comment "2,000 code points of up to 4 UTF-8 bytes each, plus the JSON wrapper" sits above `SAVE_BODY_MAX = 1024`, but it describes `BODY_MAX` on line 17. Fix: move the comment down to line 17 and give `SAVE_BODY_MAX` its own, e.g. `/** {w,h,baseVersion} is about 60 bytes; 1 KiB cap. */`.

7. 🟢 **no-store on every answer.**
   - The 200 answer (line 56) sets it, `withBody` sets it (lines 19-21), and `apiError` always sets it (`respond.ts:6`).
   - Unhandled errors also go through `apiError` (500) in `withAuth` (`with-auth.ts:115-122`).

8. 🟢 **Audit content.** The meta is `{code, from, to, version}` (resize.ts:102-108): room code, grid sizes and version. It contains no secrets, no PII and no prompt text. `actor_sub` is the verified token subject.

9. 🟢 **Error leakage.**
   - DB and other errors are re-thrown (resize.ts:115) and become a generic `500 internal` in `withAuth`, which logs only the event plus `err.code`.
   - `readLayoutRows` loads occupant display names and looks, but they are used only to compute the minimum and are never returned.
   - The `min` field in the 409 answer reveals only the item minimum to an Admin of the same org.

10. 💭 **Edge case (correctness, not security).** The same-size check (resize.ts:64) compares against the raw `room.grid_w`/`grid_h`. If the stored grid is invalid, `readLayoutRows` reports the room as unsaved (`read.saved === false`, plan A2), yet a PUT with the same numbers returns `changed:false` and leaves it unsaved. This is unlikely if a DB check constraint keeps the grid in range. Possible fix: `if (read.saved && w === room.grid_w && h === room.grid_h)`.

### Follow-ups (out of scope)
- SIM-119.4b: put the lease/size race guard and its DB test into the ticket (see note 4).
- The flaky SIM-112 audit test in `layout.db.test.ts` reads rows without `order by` (already in the impl-log).
