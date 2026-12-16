# Security review — GAME-036

## Attempt 1

**Verdict: no blockers and no should-fix items.** R6, R7 and R3 are unaffected. Validating saved looks is still strict.

The reviewer could only read files (no shell): it worked from the current files and a grep, did not run `git diff` or the checks, and took the changed-file list in its brief as the scope.

### Findings

🟢 **`src/lib/character-look/refs.ts:18-31`: the tolerant parse is safe.**
- `parseStoredLookV2` only loops over the known keys (`LOOK_V2_KEYS`) and reads them with `Object.hasOwn`. An unknown key, including `__proto__` or `constructor`, is never copied into `out`, so nothing it receives can change object prototypes.
- Every value it keeps must still pass `isCanonicalUuid`.
- A missing required key still returns null, and so does a broken optional value (test at `refs.test.ts:38-39`).
- The output is a fresh object in a fixed key order, so extra keys cannot leak into a save.

🟢 **The save path is still strict (acceptance criterion 3).**
- PUT `/api/me/look` validates with `validatePixelLookV2` (`src/app/api/me/look/route.ts:28`), not with the tolerant parser.
- The tolerant parser only appears in read paths: `src/lib/character-look/resolve.ts:114`, `src/server/members/look.ts:70` (`wornRefs`) and `:94` (`getOwnLook`), `src/ui/portal/pixel-look-api.ts:24`.
- So a request body with an unknown key is still refused with 422.

🟢 **`src/server/members/look.ts:70`: no new authorization bypass.**
- `worn` now drops unknown stored keys.
- `refusedKey` (`refs.ts:82-96`) only checks the known keys and uses `worn` only to allow a hidden item the member already wears, under the same key.
- Dropping a key can only shrink what is allowed. It cannot let a member use a hidden or another org's row.

🟢 **`src/server/wardrobe/wardrobe.ts:57-73`: R6 and R7 are kept.**
- The query is still `orgQuery` with `where org_id = $1`.
- The unknown-slot guard (line 70) runs after the read, has no side effects, and does not return a 401/403.
- `items` is built only from `WARDROBE_SLOTS`, and the guard checks `includes` before indexing, so a row's slot value cannot reach object-prototype keys such as `__proto__`.

🟢 **`src/ui/portal/pixel-look-api.ts:79-86`: the browser reader accepts extra slots.**
- `loadItems` checks that every known slot is present and ignores the rest.
- `lookOptionsOf` (`refs.ts:103`) flattens only the known slots, so an unknown-slot item from a newer server never enters `LookOptions`.
- No secrets and no new server imports in UI code (R1, R3).

### Follow-ups (outside this ticket)
- 💭 **Look data can be lost on rollback.** If a newer image stores a `pet` key and the old image is running, a save from the old image rewrites the look without `pet`. Data loss, not a security problem; worth writing down in the GAME-037 / M-G7 release notes.
- 💭 **Other code that reads `wardrobe_items` by slot** (shop or purchase, admin item edit, `listSlotItems` callers) is outside this diff. GAME-037 should check that they also tolerate a `pet` slot when an older image is running.
