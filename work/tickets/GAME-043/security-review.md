# Security review — GAME-043 (2026-12-17)

Agent: security-ai-generated-code-auditor, attempt 1. Read-only: Read, Grep and Glob only, so no checks were run. The branch `ticket/GAME-043` was reviewed at c8e1d4cf, rebased on main after #500.

**Result: no 🔴 and no 🟡.** Two 🔵 notes follow; neither needs a change.

## Checked
- **Authorization:**
  - Create and replace are admin-only, `{ tier: "admin" }` (`src/app/api/wardrobe-items/route.ts:55`, `[id]/sheet/route.ts:87`). The sheet GET stays `tier: "user"`.
  - Replacing a builtin pet is still refused: 422 `not_allowed` in `src/server/wardrobe/sheet.ts:231`, and the update at `sheet.ts:258` keeps `builtin_key is null`.
  - The removed `isUploadSlot` branch was dead. `UPLOAD_SLOTS`/`isUploadSlot` are not used on the server, so widening them opens no new server path.
- **R6:**
  - Every `wardrobe_items` query in `sheet.ts` goes through `orgQuery` with `org_id = $1` (lines 91, 137, 181, 211, 258).
  - The pet draw key is built from org-scoped `look-options.ts:46` rows (`resolve.ts:150-158`).
  - Replacing another org's pet gives 404 with no Drive call (`sheet.db.test.ts:409`).
- **R7, create:** the query, the byte cap and `checkSheetBytes` (PNG, size, decode, validator including `index_colours_not_allowed`) all run before `getPool` (`route.ts:31-50`). The cap check comes before the Drive upload (`sheet.ts:109`).
- **R7, replace:**
  - The route checks the UUID, the query, the cap, the PNG and the slot-less size before the pool (`[id]/sheet/route.ts:70-80`).
  - The service then checks the row, then the stored slot with `checkSheetBytes`, before `uploadOrgFile` (`sheet.ts:229-235`).
  - No 401/403 is returned after a side effect.
  - Route tests show `getPool` and the service are not called (`wardrobe-sheet-routes.test.ts:107-160`).
- **Upload validation:**
  - Create takes the slot only from the strict `validateWardrobeCreateQuery`, which refuses pet with `recolourable`/`hairMode` (`wardrobe-upload.ts:29-42`). Replace takes the slot from the DB row.
  - `decodePng` refuses any header size other than the template size before inflating (`src/server/sprites/decode.ts:59`). Inflate output is capped at `(stride+1)*height` (`decode.ts:85`), about 65 KB for a 128 × 128 pet.
  - The body cap and the APNG/CRC check are unchanged.
  - The slot-less 128 × 128 route pre-check is harmless, because the service checks the size again for the stored slot (`sheet.ts:52-54`).
- **Draw-key injection:**
  - `isPetDrawKey` accepts `^pet\.[a-z0-9][a-z0-9_-]{0,63}$`.
  - `uploadedRefsOf` → `parseUploadedItemKey` requires a canonical UUID and a version of 0–999 999 999.
  - The sheet URL uses `encodeURIComponent` (`wardrobe-sheet-api.ts:10`), and the GET route checks `isCanonicalUuid` again.
  - Responses carry `nosniff`, `CSP: sandbox` and `inline`.
- **Audit:** `wardrobe_item.create` (`sheet.ts:143-156`) and `wardrobe_item.sheet_replace` (`sheet.ts:264-276`) record `meta.slot = "pet"`. DB tests: `sheet.db.test.ts:367`, `:392`.
- **Secrets and logging:** no secrets. Logs hold only the event name and the item id. Drive file names are chosen by the server. No new env.
- **Defaults:**
  - A new pet is stored with `recolourable` false, `hairMode` null and `price` null.
  - Uploaded pets share the per-slot cap with the 4 starter pets (D5), tested at `sheet.db.test.ts:381`.

## Notes (🔵)
1. **Index-colour check skips semi-transparent pixels.** `src/lib/validate/wardrobe-sheet.ts:45-52` checks index colours only at alpha 255, so semi-transparent index pixels pass. This is intended by the plan, which includes a test for it. It is a visual rule, not a security one. If Ming wants it stricter, drop the alpha condition for `slot === "pet"`.
2. **Same id and version in two slots keeps the last slot.** `src/lib/sprites/worn-sheets.ts:19` dedupes refs on `${id}@${version}`, so an entry with the same key in another slot is overwritten and pets, added last, win. This only matters if a look pointed at a pet's id from another slot, which server-side look validation prevents. It also fails closed, because the store refuses a size that does not match the slot (`wardrobe-sheets.ts:60-61`). Optional follow-up: key on `${id}@${version}:${slot}`.
