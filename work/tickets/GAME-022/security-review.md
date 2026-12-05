# Security review — GAME-022

## Attempt 1

## Security review: GAME-022, attempt 1 (read-only)

I reviewed the files by reading them only. I had no Bash tool, so I did not run any checks or `git diff`.

### Findings

No 🔴 blockers and no 🟡 should-fix items.

**🟢 PNG decoder is safe against malformed input and decompression bombs.** File: /home/user/simap/src/server/sprites/decode.ts
- **Bomb:** the IHDR size must equal the slot template before any inflate (:59). The largest template is 160x336, so raw output is at most about 216 KB. `inflateSync(..., { maxOutputLength: size })` (:85) throws when the output would be larger, the outer try/catch (:27-31) turns that into `FAIL`, and an exact-length check follows (:86). The input is at most 64 KB, from the body cap.
- **Bounds:** chunk length is checked against the buffer before slicing (:53), and the loop stops when there is no room for a chunk header (:50). A missing or empty IDAT, a truncated zlib stream, an unknown filter (>4, :91), a palette index at or past the entry count (:120), interlace and non-zero compression or filter methods (:62), and unsupported colour type or bit depth combinations (:73-75) all return `FAIL`.
- **Palette and tRNS:** PLTE is required, must be non-empty and must be a multiple of 3. tRNS may not have more entries than the palette. tRNS on grey or RGB images is refused. tRNS on types 4 and 6 is ignored, which does no harm. Sub-byte unpacking (:118-119) stays inside `stride`, and `bpp` is clamped to 1. Output allocation depends only on the expected size. `parsePng` runs first and checks CRC, IHDR first, no APNG, at least one IDAT, and IEND last with nothing after it.
- **CPU:** everything runs synchronously, but the work is bounded and small (one inflate of 64 KB in, about 216 KB out, plus one filter pass).

**🟢 Body cap and content type.** `readBytes(req, 65536, "image/png")` takes the exact media type, refuses a declared over-cap `content-length` without reading, and enforces the cap again while streaming (/home/user/simap/src/server/request/read-bytes.ts:16-37). Its outcomes map to the route like this:
- wrong type or empty body: 422 `image_not_png`
- over the cap: 422 `image_too_large`
- stream error: 400 `invalid_request`

**🟢 R7.** In /home/user/simap/src/app/api/wardrobe-items/route.ts:31-48, the order is: strict query validation (unknown or duplicate keys give 400, bad values give 422, licence is checked last), then reading the body, then `checkSheetBytes`. `checkSheetBytes` is pure and touches no DB or Drive. All of this happens before `getPool()`.
- 409 `option_limit` comes from a read-only count, before Drive.
- After the upload, refusals are 409, 502 or 503 only. `mapDriveFailure` never returns 401/403 (/home/user/simap/src/server/drive/image-flow.ts:28-45), and unexpected errors are rethrown, so they surface as 500.
- 401/403 come only from `withAuth` (/home/user/simap/src/server/http/with-auth.ts:73-95), before the handler runs.

**🟢 R6.**
- Every query goes through `orgQuery`, which requires `org_id = $1` and binds `scope.orgId` from the verified token.
- The upload calls `uploadOrgFile(scope.orgId, …)` (/home/user/simap/src/server/wardrobe/sheet.ts:113).
- The INSERT takes `org_id` from `$1` (:133-139).
- GET looks up the file id with `org_id = $1 and id = $2` (:177-182) before calling `getFile`, as `OrgDrive` requires (/home/user/simap/src/server/drive/drive.ts:9-10). Another org's id finds no row and returns 404 `not_found`, as do built-in items with no file id. A non-canonical UUID also returns 404 before any DB call.
- The Drive file id is never sent to the client.

**🟢 Tiers.** POST is `{ tier: "admin" }` and GET (list and sheet) is `{ tier: "user" }`. Tiers come from the token through `accessFromToken`, so `members.tier` is not used (R6/D127 respected).

**🟢 GET headers.**
- The 200 sends `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Content-Type: image/png`, `Content-Disposition: inline`, `ETag` and `Content-Length`.
- The 304 keeps cache-control and nosniff.
- Bytes from Drive are re-checked with `parsePng` before serving (sheet.ts:189), which helps if the stored file was tampered with.

**🟢 Drive orphans.**
- If the transaction refuses (Abort or a mapped conflict) or fails before the insert, `discardSheetFile` runs. It never throws, and a failure is logged.
- If it fails after the insert, the file is kept and `wardrobe_drive_orphan` is logged, as the plan specifies (plan.md:131, :186).
- 💭 That path is more cautious than needed: if the audit insert throws, `withTx` rolls back, so the outcome is actually known and the file could be deleted. Only a failed COMMIT has an unknown outcome. The cost is an extra logged orphan, not a security risk.
- 💭 The orphan log has `itemId` but not `fileId`. Operators can still find the file because its Drive name starts `wardrobe-<itemId>-`.

**🟢 Audit meta holds no secrets.** It contains only `{slot, recolourable, hairMode, version: 1, bytes, licenceConfirmed: true}` (sheet.ts:147-154): no file id, no token, no image bytes.

**🟢 `cells` leaks nothing.** The labels are fixed strings built from the template (`stand.s`, `walk.e.2`, `s`, …; /home/user/simap/src/lib/sprites/wardrobe-template.ts:51-54) and contain nothing from the user. The response sends `no-store`, and `ApiErrorBody.cells?: string[]` is typed (/home/user/simap/src/lib/api/error.ts:113).

**🟢 Name input.** `text()` normalises to NFC, collapses whitespace, refuses control and format characters, and caps at 40 code points.

### Follow-ups (out of scope)
- Delete the Drive file when the audit insert fails, since the rollback is known, and keep the orphan log only for a COMMIT failure. This would need a plan change.
- Add `fileId` to `wardrobe_drive_orphan` log entries so orphans are easier to clean up. Drive ids are not secret.
- Optionally add `Cross-Origin-Resource-Policy: same-origin` to the sheet GET as defence in depth. The bearer-token auth already blocks cross-origin reads.

### Summary
No blockers or should-fix items. From a security point of view this is ready to pass, provided the R5 check commands (`pnpm typecheck`, `pnpm test`, `pnpm check:layers`, `pnpm test:db`) come back green; I could not run them here. Coverage was these files and the helpers they call: `read-bytes.ts`, `png.ts`, `image-flow.ts`, `drive.ts`, `org-scope.ts`, `with-auth.ts`, `character-options/edit.ts` (`inTx`), `wardrobe-template.ts`, `map-item.ts` (`text`). I did not read `validateWardrobeSheet`'s pixel logic beyond where `cells` comes from, and I did not read `writeAudit`'s internals.
