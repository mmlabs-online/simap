Status: READY

# Plan — GAME-022.1: Wardrobe sheet replace API

## Scope summary
Slice 2 of GAME-022. The design was approved by Ming (2026-12-05) in `work/tickets/GAME-022/plan.md` → *Split proposal*. This plan restates it and changes nothing.

Ticket scope: "`PUT /api/wardrobe-items/[id]/sheet` (admin), raw `image/png` + `licence=confirmed`: 1. header check (`parsePng` + template size) before any DB call; 2. org-scoped read: 404 missing / other org, 422 `not_allowed` for a builtin; 3. sheet checks against the stored slot and `recolourable` (replace cannot change them); 4. upload, then `inTx` compare-and-set (`image_version + 1`, `builtin_key is null`, old file id), audit `wardrobe_item.sheet_replace` with `licenceConfirmed: true`; 5. best-effort delete of the old file after commit; lost race → 409 `image_changed`, new file discarded."

Decisions carried over from the GAME-022 plan:
- D-F: "Replace of a builtin item ... Refused with **422 `not_allowed`**. The refusal is decided by an org-scoped read before any Drive call, and the compare-and-set update also requires `builtin_key is null`."
- D-J: "**No.** Replace accepts only `licence`; any other parameter is 400. The sheet is checked against the stored slot and `recolourable`."
- D-C (raw `image/png` body, `readBytes`), D-E (`licence=confirmed` exactly, else 422 `licence_not_confirmed`, checked before the body is read), D-D (version never goes down; each replace adds 1).

Spec VIS-07 (D137), R6, R7.

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | Replacing a sheet bumps the version and cleans the old file. | `sheet.db.test.ts` › "replace bumps image_version by 1, stores the new file id, and deletes the old file after commit" (fake `OrgDrive` records `deleteFile(old)` after the commit). `sheet.test.ts` › "old-file delete failure is logged as wardrobe_drive_orphan and the replace still succeeds". Route test › "PUT 200 returns the item DTO, no-store". Follow-up GET shows a new ETag `"<id>-<version+1>"`. |
| 2 | Refusals are 422 (or 404/409) and happen before any side effect; 401/403 only from `withAuth`. | Route test › "PUT requires admin tier" (with-auth mock), › "PUT refusal order: bad uuid 404, query 400/422 before body read, body not png/too large/bad size 422 before pool, pool untouched" (pool and drive mocks assert zero calls). `sheet.test.ts` › "refusals before upload: 404 missing, 422 not_allowed for builtin, 422 sheet check failure; drive.uploadOrgFile never called" and › "CAS loss gives 409 image_changed and discards the new file" and › "Drive upload failure maps to 502/503 with no DB write". `sheet.db.test.ts` › "cross-org id is 404 with no Drive call", › "builtin item is 422 not_allowed with no Drive call", › "concurrent change of the file id gives 409 image_changed, version unchanged, new file deleted". Grep: no `apiError(401|403` in the new code. |
| 3 | Replace is audited with the licence confirmation. | `sheet.db.test.ts` › "replace writes one audit row wardrobe_item.sheet_replace with actor_sub, created_at, meta.licenceConfirmed = true and meta.version". Route test › "missing or wrong licence -> 422 licence_not_confirmed, body never read". |
| 4 | Replace cannot change slot or `recolourable`; any extra parameter is 400 (D-J). | `wardrobe-upload.test.ts` › "replace query: only licence accepted; extra key, repeated licence -> 400". `sheet.test.ts` › "checkSheetBytes runs with the stored slot and recolourable" (a sheet valid for a recolourable top but not for a non-recolourable stored row is refused). |
| 5 | Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI. |

## Ming verification after merge
None beyond the GAME-022 note: a full manual run waits for the GAME-023 UI. Optional, with Drive configured on a real org: `curl -X PUT -H 'Content-Type: image/png' --data-binary @sheet.png '<host>/api/wardrobe-items/<id>/sheet?licence=confirmed'` with a bearer, then check the old file is gone from the org's Drive folder and `GET .../sheet` returns a new ETag.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/wardrobe-upload.ts` (lines 52-57 end of file) | Add pure `validateWardrobeReplaceQuery(params)` → `{ok:true}` or 400 `invalid_request` (any key other than `licence`, or `licence` repeated) or 422 `licence_not_confirmed`. Reuse `isWardrobeTemplateSize` (already there). | D-J boundary validation; `src/lib` stays pure (R1) | No |
| `src/lib/validate/wardrobe-upload.test.ts` | Tests for the replace query | R5 | No |
| `src/server/wardrobe/sheet.ts` (append after line 167; reuses `checkSheetBytes`, `discardSheetFile`, `inTx`, `Abort`, `refuse`, `writeAudit`, `mapDriveFailure`, `IMAGE_NOT_FOUND`) | Add `replaceWardrobeSheet(db, drive, scope, actorSub, id, bytes): Promise<SheetResult<WardrobeItemDto>>` following the order in Approach. | The service, mirroring `setDeviceTypeImage` (src/server/device-types/image.ts:60-124) | No |
| `src/server/wardrobe/sheet.test.ts` | Unit tests with the fake `Db` and fake `OrgDrive` that record call order | R5 | No |
| `src/server/wardrobe/sheet.db.test.ts` | Real-Postgres tests for replace, same style as the create tests there | R5, R6 | No |
| `src/app/api/wardrobe-items/[id]/sheet/route.ts` | Add `PUT` (tier `admin`) next to `GET` (lines 15-45, unchanged) | Endpoint | No |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts` | Add PUT route tests (tier, order of checks, codes) | R5, R7 | No |

No High path in `.claude/loop.config.md` is touched (`src/server/http/**` is only imported, not edited). Reused unchanged: `src/server/sprites/decode.ts`, `src/test/wardrobe-sheet-fixtures.ts`, `src/lib/api/error.ts` (`image_changed`, `not_allowed`, `licence_not_confirmed`, `image_bad_size`, `image_not_png` already exist), `src/ui/copy/api.ts`.

## Data model / migration
None. `wardrobe_items` already has `image_drive_file_id`, `image_version`, `builtin_key`, `updated_at` (GAME-017/022). No new dependency.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/wardrobe-items/[id]/sheet` | Query: `licence=confirmed` only. Body: raw `image/png`, at most `WARDROBE_LIMITS.sheetBytes` (64 KB). | 200 `WardrobeItemDto` (`Cache-Control: no-store`) | 400 `invalid_request` (bad query, unreadable body); 404 `not_found` (bad uuid, missing or other-org item, uploaded item with no file); 409 `image_changed` (lost race); 422 `licence_not_confirmed`, `image_too_large`, `image_not_png`, `image_bad_size`, `missing_frame`, `background_not_transparent`, `no_index_colours` (with `cells` where the validator gives them), `not_allowed` (builtin); 502/503 Drive failures via `mapDriveFailure`; 503 `unavailable` (no pool) | Admin (`withAuth` tier `admin`; 401/403 only from there) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `wardrobe-upload.test.ts` › "replace query accepts only licence=confirmed" | D-J |
| `wardrobe-upload.test.ts` › "replace query: extra key or repeated licence is 400; missing or other licence is 422 licence_not_confirmed" | D-E, D-J |
| `sheet.test.ts` › "replace: refusals before upload (missing 404, builtin 422 not_allowed, no file 404, sheet check 422)" | AC 2 |
| `sheet.test.ts` › "replace: sheet is checked against the stored slot and recolourable" | D-J |
| `sheet.test.ts` › "replace: upload, then CAS tx, then delete of the old file (call order)" | AC 1 |
| `sheet.test.ts` › "replace: CAS loss -> 409 image_changed, new file deleted, old kept" | AC 2 |
| `sheet.test.ts` › "replace: item gone during the race -> 404, new file deleted" | AC 2 |
| `sheet.test.ts` › "replace: Drive upload failure maps to 502/503, no tx" | Drive failure mapping |
| `sheet.test.ts` › "replace: tx throws before the update -> new file deleted; throws after the update -> orphan logged, file kept" | Unknown COMMIT outcome, as in create |
| `sheet.test.ts` › "replace: old-file delete failure logs wardrobe_drive_orphan, result still ok" | AC 1 |
| `sheet.db.test.ts` › "replace bumps image_version, swaps file id, deletes old file" | AC 1 |
| `sheet.db.test.ts` › "replace of another org's item is 404, no Drive call, other org's row untouched" | R6 |
| `sheet.db.test.ts` › "replace of a builtin item is 422 not_allowed, no Drive call, row unchanged" | D-F |
| `sheet.db.test.ts` › "replace CAS loses when the file id changed after the read: 409, new file deleted" | AC 2 |
| `sheet.db.test.ts` › "replace writes one wardrobe_item.sheet_replace audit row with licenceConfirmed true" | AC 3 |
| `sheet.db.test.ts` › "replace keeps name, slot, hidden, sort, recolourable, hair_mode" | D-J |
| `wardrobe-sheet-routes.test.ts` › "PUT requires admin tier" | R7 |
| `wardrobe-sheet-routes.test.ts` › "PUT bad uuid -> 404 before pool" | R7 |
| `wardrobe-sheet-routes.test.ts` › "PUT query refusals (400, 422 licence_not_confirmed) never read the body or touch the pool" | D-E, R7 |
| `wardrobe-sheet-routes.test.ts` › "PUT body refusals (too large, not png, bad size at header) never touch the pool" | AC 2 |
| `wardrobe-sheet-routes.test.ts` › "PUT maps service refusals (404, 409 image_changed, 422 not_allowed, 422 with cells) to status and body" | Codes |
| `wardrobe-sheet-routes.test.ts` › "PUT 200 returns the DTO with no-store" | AC 1 |

## Approach
1. `validateWardrobeReplaceQuery` (pure, in `src/lib`): known key set is `["licence"]`, each once, else 400; then `licence === "confirmed"` else 422 `licence_not_confirmed`.
2. `PUT` route, in this order (all before the pool or Drive is touched, R7):
   a. uuid check, 404 `not_found`.
   b. query validator.
   c. `readBytes(req, WARDROBE_LIMITS.sheetBytes, "image/png")`, same mapping as POST (route.ts:33-37 in `wardrobe-items/route.ts`).
   d. header check: `parsePng(bytes)` not ok → 422 `image_not_png`; `!isWardrobeTemplateSize(w, h)` → 422 `image_bad_size`.
   e. pool, then `replaceWardrobeSheet`.
   f. Map `cells` into the body exactly as POST does (extract a small local helper in the route file rather than editing the POST route).
3. `replaceWardrobeSheet`:
   a. Org-scoped read: `select slot, builtin_key, recolourable, image_drive_file_id from wardrobe_items where org_id = $1 and id = $2` (via `orgQuery`, R6). No row → 404 (`IMAGE_NOT_FOUND`). `builtin_key` not null → 422 `not_allowed` (`refuse`). Null file id on an uploaded row (should not exist) → 404.
   b. `checkSheetBytes(bytes, row.slot, row.recolourable)`; a refusal is returned before any Drive call.
   c. `uploadOrgFile(scope.orgId, {name: "wardrobe-<id>-<uuid>.png", ...})`; failure → `mapDriveFailure(err, "upload", "wardrobe_sheet_drive")`.
   d. `inTx`: `update wardrobe_items set image_drive_file_id = $3, image_version = image_version + 1, updated_at = now() where org_id = $1 and id = $2 and builtin_key is null and image_drive_file_id = $4 returning ...`. No row → `Abort(refuse(409, "image_changed"))`. After the update, set `applied = true` and `writeAudit` action `wardrobe_item.sheet_replace`, entity `wardrobe_item`, meta `{slot, recolourable, version, bytes, licenceConfirmed: true}`. Return `itemToDto`. Select the row with `ITEM_COLS` plus `image_version` (the version is only used for audit meta; the DTO is unchanged).
   e. Catch as in `createWardrobeItem`: after the update ran, failure is an unknown outcome, so log `wardrobe_drive_orphan` and keep the file; otherwise `discardSheetFile(new)`. A refused tx (`!res.ok`) discards the new file. A lost race that finds the row gone returns 404 by re-reading, as `setDeviceTypeImage` does (image.ts:116-121); otherwise 409.
   f. On success: `discardSheetFile(drive, oldFileId, id)` (best-effort, never throws), return the DTO.
4. Rules: R1 (validator in `src/lib`, service in `src/server`, route is the only entry); R2 not needed (no schema); R6 (every query via `orgQuery` with `org_id = $1`; `inTx` takes the org lock); R7 (all refusals are domain 404/409/422 from the service or route-level validators, no 401/403 outside `withAuth`); R3 no new config; R4 only the files above.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Default: replace returns 200 with the `WardrobeItemDto` (as device-type PUT returns its DTO); the DTO carries no version, as in GAME-022.
- Default: a replace of a hidden uploaded item is allowed (hidden is a display flag only, D136/D-H).
- Default: the replace does not re-check the per-slot cap (it adds no row).
- Default: header-check failures use `image_not_png` / `image_bad_size`, the same codes the full check would give, so a client sees one set of codes.
- Default: a missing stored file id on a non-builtin row is 404, matching `GET`.
- Hotspots: the GAME-022 files (`sheet.ts`, `[id]/sheet/route.ts`, `wardrobe-sheet-routes.test.ts`, `sheet.test.ts`, `sheet.db.test.ts`, `wardrobe-upload.ts`) are on `main` already; no other open ticket was found editing them. GAME-023 (UI) will import the new endpoint but should not edit these files.
- Size: about 120 production lines and 350 test lines, one cycle.

## Blocking questions
None

## Split proposal
None
