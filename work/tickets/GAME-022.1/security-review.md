# Security review — GAME-022.1

## Attempt 1

## Security review: GAME-022.1 attempt 1 (`PUT /api/wardrobe-items/[id]/sheet`)

**Verdict: no blockers. The change is safe to merge from a security view.** I read the three focus files, the plan, `readBytes`, `inTx`/`Abort`, `mapDriveFailure` and every `update`/`delete` of `wardrobe_items` under `src/server`. I had no shell, so I ran no checks and no `git diff`. R5 (checks green) is still the orchestrator's to confirm.

### Findings

🟢 **Admin tier.** `route.ts:87` uses `withAuth(..., { tier: "admin" })`. GET stays `tier: "user"`, as before.

🟢 **R7 (refusal order).** In `route.ts:70-82` the checks run in this order, all before `getPool()`: uuid → 404, query → 400/422, `readBytes` → 400/422, `parsePng` → 422, `isWardrobeTemplateSize` → 422. Inside `replaceWardrobeSheet` (`sheet.ts:229-235`), the 404, the builtin 422 `not_allowed`, the "no file" 404 and the `checkSheetBytes` 422 are all decided with one read-only SELECT, before any Drive call or write. Nothing in the new code returns 401 or 403. `mapDriveFailure` only returns 502/503 and rethrows anything else (500 from the wrapper).

🟢 **R6 (org scoping).**
- The read (`sheet.ts:211`) and the compare-and-set update (`sheet.ts:256-258`) both go through `orgQuery` with `org_id = $1`.
- The update also requires `builtin_key is null` and `image_drive_file_id = $4` (the old file id).
- An id from another org finds no row, so it gets 404 with no Drive call.
- The upload uses `uploadOrgFile(scope.orgId, …)` (`sheet.ts:239`).
- `inTx` takes the org lock.
- The stored slot and `recolourable` can't change between the read and the compare-and-set: the only other update, `edit.ts:40`, changes only `name` and `hidden`. So checking the sheet against the row read outside the lock is sound.

🟢 **Body cap and PNG header check before the DB.**
- `readBytes` requires exactly `image/png`.
- A declared Content-Length over `WARDROBE_LIMITS.sheetBytes` is refused without reading the body, and the size is capped again while streaming.
- `parsePng` and the template-size check run before the pool.
- `decodePng` only runs after the width and height match the template, so a "decompression bomb" PNG can't make it decode a huge image.

🟢 **Lost race.**
- If the compare-and-set matches no row, the transaction returns `null`, nothing is written and `applied` stays false.
- `sheet.ts:285-288` then deletes the new file and re-reads the row: 409 `image_changed` if it still exists, 404 if it is gone.
- If the transaction throws before the update, the new file is deleted. If it throws after the update, the outcome is unknown, so the file is kept and an orphan is logged. This matches `createWardrobeItem`.
- Drive file ids are unique, so a value changing and changing back can't fool the compare-and-set.
- A database-conflict refusal that `inTx` returns after the update means the transaction rolled back, so deleting the new file there is also correct.

🟢 **Old file deleted only after commit.** `discardSheetFile(drive, old, id)` (`sheet.ts:290`) runs only after `inTx` returned ok with a row. It never throws; a failure logs `wardrobe_drive_orphan`. The old id came from this org's row, and the compare-and-set guarantees that row no longer points to it.

🟢 **Audit meta.** The action is `wardrobe_item.sheet_replace` and it is written in the same transaction as the update. Meta is `{slot, recolourable, version (from RETURNING), bytes, licenceConfirmed: true}`. No Drive file id, no image bytes, no secrets. The log lines carry only `itemId` and the event name.

🟢 **`cells` passthrough.** `cells` holds only template cell labels from the server (`wardrobe-sheet.ts:54,61`, `s.cell.label`). Nothing the user sends ends up in it, and the response has `Cache-Control: no-store`.

💭 **Note: query validator.** `validateWardrobeReplaceQuery` (`wardrobe-upload.ts:65-72`) refuses any key other than `licence`, a repeated `licence` (`keys.length > 1`), and any value other than `confirmed`. That is correct for D-J and D-E.

💭 **Note: `refusal` helper cast.** In `route.ts:55-61`, `apiError(status as 422, code)` is only a cast for the type checker. The service never returns 401 or 403, so it has no security effect.

No 🔴 or 🟡 findings.

### Follow-ups (outside this ticket)
- The `wardrobe_drive_orphan` log has only `itemId`, not the Drive file id, so finding and removing an orphan by hand means searching Drive by name (`wardrobe-<id>-*`). Adding the file id to the log (it is not a secret) would make cleanup easier. This applies to create as well.
- There is no endpoint that deletes a wardrobe item yet. When one is added, it should use the same compare-and-set and delete the file only after commit, so it can't leave a file orphaned while a replace is running.

### Summary
Admin tier, R7 order, R6 scoping, body cap and header check, the lost race, deleting the old file after commit, audit meta and `cells` are all correctly handled.

Files reviewed:
- /home/user/simap/src/app/api/wardrobe-items/[id]/sheet/route.ts
- /home/user/simap/src/server/wardrobe/sheet.ts
- /home/user/simap/src/lib/validate/wardrobe-upload.ts
- /home/user/simap/src/server/request/read-bytes.ts
- /home/user/simap/src/server/character-options/edit.ts
- /home/user/simap/src/server/drive/image-flow.ts
- /home/user/simap/work/tickets/GAME-022.1/plan.md
