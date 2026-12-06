# Security review — GAME-024

## Attempt 1

## Security review: GAME-024, attempt 1 (read-only)

**Verdict: no blockers and no should-fix items. Nothing here holds up PASS on security.**

Limit on this review: I only had Read, Grep and Glob, so I could not run `git diff`. I reviewed the files impl-log lists in their current state on the branch and did not re-run any checks.

### Findings

**🟢 R6: the reads you asked about are still scoped by org**
- `/home/user/simap/src/server/character-options/look-options.ts:46`: the items select gains only `image_version`, still behind `where org_id = $1` and still through `orgQuery`. `orgQuery` (`/home/user/simap/src/server/http/org-scope.ts:21-24`) rejects SQL without `org_id = $1` and binds `scope.orgId` as `$1`.
- `/home/user/simap/src/server/wardrobe/wardrobe.ts:25-26` now has `ITEM_COLS` = `id, slot, builtin_key, name, hair_mode, recolourable, hidden, image_version`. Every place that uses it is org-scoped:
  - `wardrobe.ts:48` and `:60`
  - `edit.ts:28` and `:41`
  - `sheet.ts:139`: the insert's `returning` (the row's org comes from `$1`)
  - `sheet.ts:259`: the compare-and-set update `where org_id = $1 and id = $2 and builtin_key is null and image_drive_file_id = $4`
- `sheet.ts:253` and `:259`: the duplicate `, image_version` is gone. `rows[0].image_version`, which the audit meta reads at `:272`, still has a source. No change in behaviour.
- `/home/user/simap/src/server/character-options/look-options.db.test.ts:26-40` checks the cross-org case: version 7 from org B never shows up in org A's items.

**🟢 No leak across orgs**
- Uploaded keys are built only from org-scoped options: `keyOf` in `/home/user/simap/src/lib/character-look/resolve.ts:70-71`. A member cannot get another org's item id into their own look.
- If another org's id were sent anyway, the sheet GET would still answer 404. `getWardrobeSheet` (`sheet.ts:178-185`) looks the row up by `org_id = $1 and id = $2`.
- The ETag (`"<id>-<version>"`, `sheet.ts:186`) is compared only after that org-scoped lookup succeeds, so a 304 cannot be used to probe other orgs' items.

**🟢 R7: no auth codes outside the wrapper**
- None of the three server files returns 401 or 403. Their refusals are 404, 422 and 409 results, unchanged from before.
- The sheet GET route (`/home/user/simap/src/app/api/wardrobe-items/[id]/sheet/route.ts:23-53`) is unchanged. It sits behind `withAuth` (`tier: "user"`), checks `isCanonicalUuid` before touching the database (404 if it fails), and has no side effects. So the single re-send `apiFetch` makes on 401/403 is harmless here.

**🟢 No secret or Drive file id reaches clients**
- `ITEM_COLS` and the look-options select do not include `image_drive_file_id`.
- `itemToDto` (`wardrobe.ts:28-37`) and the look-options mapping (`look-options.ts:54-62`) add only `imageVersion`. It is null for builtin rows and the version counter otherwise, which the client can already see in the sheet ETag.
- Drive file ids are still read only on the server: `sheet.ts:181`, `:189`, `:211`.
- No new env vars, config or logged values.

**🟢 New client code: key building and sheet fetch**
- Parsing is strict. `parseUploadedItemKey` (`/home/user/simap/src/lib/sprites/wardrobe.ts:101-107`) accepts only `u-<36 chars>-<version>` where the 36 characters pass the canonical lowercase UUID regex and the version has at most 9 digits.
- `uploadedRefsOf` (`/home/user/simap/src/lib/sprites/worn-sheets.ts:14-16`) makes a ref only from a key that parses. A malformed or hostile key in a layout or chat answer produces no fetch.
- The fetch is built safely. `createWardrobeSheetApi` (`/home/user/simap/src/ui/roomlayout/wardrobe-sheet-api.ts:10`) wraps the id in `encodeURIComponent` on top of the UUID check, so path tricks are not possible.
- The fetch goes through the bearer `apiFetch` to a same-origin route. The response is accepted only if its type is `image/png`.
- `useWornSheets` and `wornLayers` (`/home/user/simap/src/ui/roomlayout/useWornSheets.ts`, `/home/user/simap/src/ui/roomlayout/worn-sheets.ts`) only pass ready `{image, present}` entries on to `sheetLayer`. They make no requests when there are no refs.
- The route's response headers are `private, no-cache`, `nosniff`, `CSP: sandbox` and `inline` (`route.ts:18-21`, `:40-49`), so a sheet is neither cached in a shared cache nor rendered as active content.

**💭 Note, no action needed**
- `itemToDto` relies on the database rule `num_nonnulls(builtin_key, image_drive_file_id) = 1` to return `imageVersion` only for uploaded rows. The rule is enforced in the migration and the client's `imageVersion !== null` check is defensive, so this is fine as it stands.

### Follow-ups (out of scope)
- None on security. The double fetch on the check-in page that impl-log mentions is a performance point. The second request is answered with a 304 after the org-scoped lookup and never reaches Drive.
