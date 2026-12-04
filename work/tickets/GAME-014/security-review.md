# Security review: GAME-014

## Attempt 1

**Summary: PASS from a security view.** I found no blockers and no should-fix items. There are three small notes, none of which affects authorization, org isolation or injection safety.

Reviewed read-only. I had no shell, so I did not run `git diff` or the checks. I reviewed all six route files, the three server files, the validator, the types file, `src/lib/api/error.ts`, the GAME-013 migration `db/migrations/20261204180000_character_options.sql`, and the shared helpers they call (`withAuth`, `orgQuery`, `readJson`, `writeAudit`, `text()`).

### Findings

🟢 **Auth tiers are right.** `GET /api/character-options` uses `{ tier: "user" }` (`src/app/api/character-options/route.ts:16`). All five write routes use `{ tier: "admin" }`:
- `colours/route.ts:23` (POST)
- `colours/[id]/route.ts:26` (PATCH)
- `hair-styles/[id]/route.ts:26` (PATCH)
- `colours/order/route.ts:23` (PUT)
- `hair-styles/order/route.ts:23` (PUT)

`character-options-routes.test.ts:97` and `:109` cover user/manager → 403, no token → 401 and deactivated member → 403, each with "nothing called".

🟢 **R7 holds.** 401 and 403 come only from `with-auth.ts:73-95`, before the handler runs. Handlers answer 404 (bad uuid, before any DB access), 400, 422, 409 and 503, and `EditRefusal.status` is typed `404 | 409 | 422` (`edit.ts:29`). No path returns 401 or 403 after a write.

🟢 **R6 org isolation holds.**
- Every query goes through `orgQuery` with `org_id = $1`, and the org comes from `ctx.scope`, which the verified token builds.
- Lookups by id are also scoped: `edit.ts:151` and `edit.ts:205` (select … for update), `edit.ts:175` and `edit.ts:228` (update).
- Another org's id gets the same 404 `not_found` as an id that doesn't exist, so it can't be used to probe whether a row exists.
- Reorder (`edit.ts:264-276`, `304-316`) compares the submitted ids to the org's own id set with `sameSet`. A foreign, made-up or duplicate id all give the same 422 `invalid_order`, so nothing leaks.
- The bulk update is also scoped by org (`edit.ts:283`, `323`).
- The read path is scoped too (`character-options.ts:54`, `65`, `79`).
- `character-options-edit.db.test.ts:258` tests this.

🟢 **Input validation is solid.**
- **Body caps:** 1 KiB for create/patch and 8 KiB for reorder (`types.ts:8-9`). `readJson` enforces them while streaming, checks Content-Type and fails on bad UTF-8. 100 UUIDs fit in about 4 KB, so 8 KiB is a sensible limit.
- **Unknown keys:** refused through `onlyKeys` (`validate/character-options.ts:39`, `50`, `84`, `93`).
- **No mass assignment:**
  - Create accepts only `kind`, `name` and `hex`.
  - PATCH accepts only `name` and `hidden`, so `kind`, `hex`, `org_id`, `builtin_key` and `sort` can't be set.
  - Reorder takes `kind` only to choose which list to reorder.
- **Hex:** checked by `^#[0-9a-f]{6}$/i`, then lowercased (`:29-33`). The DB check at migration `:29` backs it up.
- **Names:** `text()` normalises to NFC, collapses whitespace, refuses control and format characters, and enforces ≤ 40 code points. The DB check at migration `:28` backs it up.
- **Reorder ids:** must be canonical UUIDs, non-empty, ≤ 100 and unique (`:70-81`).

🟢 **No SQL injection.** All values are bound parameters. The only interpolation is the constant column lists `COLOUR_COLS` and `STYLE_COLS` (`character-options.ts:24-25`). `unnest($n::uuid[])` takes a bound array.

🟢 **Audit rows hold no secrets.** `meta` carries kind, field names, name from/to, hex, count and ids (`edit.ts:134`, `183-188`, `236-241`, `291`, `331`). `actorSub` comes from the token. Names in meta are already used elsewhere (`src/server/map-items/edit.ts:212`, `src/server/groups/groups.ts:88`).

🟢 **Race conditions are handled.**
- `inTx` (`edit.ts:64-73`) runs the seed safety net, then `select … from character_option_catalogs where org_id = $1 for update`. That serialises all option writes for an org.
- The 100 cap, `max(sort)+1`, the `last_option` count, the name check and the reorder set check all run under that lock.
- First-time use is safe. The marker insert uses `on conflict do nothing`, so a concurrent first write waits on the uncommitted insert and then blocks on the lock.
- The unique index `character_colours_org_kind_name_key` (migration `:35-36`) is the DB backstop for duplicate names. `pg-error.ts:18` maps it to a 409.

🟢 **Errors don't leak internals.**
- `characterOptionConflict` maps only the listed constraint names to 409 or 422 (`pg-error.ts:7-24`).
- Any other error is rethrown, and the wrapper returns a generic 500 `internal` and logs only the pg code (`with-auth.ts:115-118`).
- Responses use `apiError(status, code)` only.
- The new codes are registered in `src/lib/api/error.ts:89-93`.

💭 **Note: the reorder audit stores the full id list.** `meta.order` at `edit.ts:291` and `:331` holds up to 100 UUIDs, about 4 KB per row. This is not a secret, only audit-table growth. Fix if wanted: keep `count`, or store only the ids that moved.

💭 **Note: hair-style names are not unique (scope, not security).** The ticket scope says "Name ≤ 40 chars, unique per list", but `validate/character-options.ts:67-68` reads VIS-06 as requiring uniqueness only for colour lists. That matches the schema: hair styles have no name index. CLAUDE.md says the spec wins, so this is not a defect, but the conflict between ticket and spec should be noted in the review so Ming sees it.

💭 **Note: `invalid_request` returns 400.** The ticket's acceptance line says "Validation refusals are 409/422". The routes answer 400 for a malformed body or wrong JSON types and 422 for semantic errors, which matches the existing routes. This is consistent and not a security issue, just worth noting against the acceptance wording.

### Follow-ups (out of scope)
- None needed for security.

Files: `/home/user/simap/src/server/character-options/edit.ts`, `/home/user/simap/src/server/character-options/character-options.ts`, `/home/user/simap/src/server/character-options/pg-error.ts`, `/home/user/simap/src/lib/validate/character-options.ts`, `/home/user/simap/src/app/api/character-options/` (6 route.ts), `/home/user/simap/db/migrations/20261204180000_character_options.sql`.
