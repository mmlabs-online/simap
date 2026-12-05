Status: READY

# Plan — GAME-022: Wardrobe upload API (slice 1: decode, checks, create, serve)

Gate: plan-approval. Ming approves this plan before any code is written. The approval covers the decisions D-A to
D-J below. D-A is the open licence decision. Its default (audit only, no migration) keeps this slice off every High
path. The replace decisions (D-F, D-J) are fixed here so the follow-up slice GAME-022.1 needs no second round.

## Scope summary
Spec VIS-07 (docs/spec-v1.md:1476-1493), quoted:
- "**Upload checks.** PNG only (no APNG: an `acTL` chunk is refused), exactly the template's size, transparent
  background, at most 64 KB; the header is checked on the server before any DB or Drive call. Every required cell must
  contain pixels: a missing required frame is refused with 422 `missing_frame` (naming the cells) [...] A recolourable
  item must use the template's three index colours [...] (422 `no_index_colours`). Refusals are 422, never 401/403 (R7)."
- "**Licence.** The Admin confirms they have the right to use the art (D45 applies to org uploads); without the
  confirmation the upload is refused (422 `licence_not_confirmed`). Who confirmed and when is stored and audited."
- "**Storage.** As map item images (SIM-036.5): Google Drive, server-chosen file name, org-scoped, served behind the
  bearer with ETag and `private, no-cache`. The Admin can replace an item's sheet (same checks); open maps show it at
  the next layout load."
- "Uploaded items belong to their org and are worn only there (D137); they are hidden, never deleted."
- D137 (work/decisions.md:144): "Admins upload wardrobe items (template sheet per slot, validation, preview, licence
  confirmation; storage as map item images, D64/D66/D68). An uploaded item belongs to its org and is worn only there."
- D144: GAME tickets branch from and PR into `main`.
- CLAUDE.md R1, R6, R7. No new dependency (stack rule).

Ticket ACs 1-3 are in this slice. AC 4 ("Replacing a sheet bumps the version and cleans the old file") moves to
GAME-022.1 (see Split proposal).

## Decisions for Ming (each has a default; approving the plan accepts the defaults)

| # | Question | Default | Why |
|---|---|---|---|
| D-A | **Licence: columns or audit only?** (the consultants disagree) | **Audit only, no migration.** The create runs in one transaction that writes the item and an audit row: `action wardrobe_item.create`, `entity wardrobe_item`, `meta {slot, recolourable, hairMode, version, bytes, licenceConfirmed: true}`. "Who" is `audit_log.actor_sub` and "when" is `audit_log.created_at`. Replace (GAME-022.1) writes `wardrobe_item.sheet_replace` with the same `licenceConfirmed: true`. | `audit_log` is append-only: update, delete and truncate are refused (scripts/schema-check.mjs:2552-2561). So the confirmation is stored permanently and cannot be changed. That is stronger than an item column, which would keep only the latest confirmation and could be overwritten. The confirmation is written in the same transaction as the sheet, so a row cannot exist without it. The spec asks for no UI that reads it. This keeps the ticket off the High path, and the ticket itself says "migration [...] if needed". |
|  | Alternative if Ming wants queryable columns | Expand-only migration `db/migrations/<ts>_wardrobe_licence.sql` (**High path**). It starts with `set local lock_timeout = '5s'` and runs `alter table wardrobe_items add column licence_confirmed_by text null, add column licence_confirmed_at timestamptz null, add constraint wardrobe_items_licence_pair_check check ((licence_confirmed_by is null) = (licence_confirmed_at is null))`. `text` is used because `actor_sub` is the Identity `sub`. Create and replace set both columns to `ctx.sub, now()`, and the audit row stays. Extra files: that migration, `db/migrations/README.md`, and `scripts/schema-check.mjs` (a new section after "26 wardrobe items", ~line 2420, plus the "later run applies" list at ~line 203). Checks gain `pnpm schema:check` and `pnpm migrate:smoke`. Size grows by about 60 lines. | Pick this only if someone must list items by who confirmed them without reading the audit log. |
| D-B | Route shape and create endpoint | Create is `POST /api/wardrobe-items`, added to the existing collection route next to its `GET`. Serving is `GET /api/wardrobe-items/[id]/sheet`. Replace is `PUT /api/wardrobe-items/[id]/sheet` (GAME-022.1). | It is the REST create on the collection. An item cannot exist before its file, because `wardrobe_items_source_check` needs exactly one of `builtin_key` and `image_drive_file_id`. A `new/sheet` pseudo-id would be awkward, and a static `sheet` sibling would sit oddly next to `[id]` and `order`. |
| D-C | Transport | Raw `image/png` body (`readBytes`) with the metadata in query parameters. No multipart. | It reuses `readBytes` (src/server/request/read-bytes.ts:11-50) and the device-type flow unchanged, and needs no multipart parser. `URLSearchParams` carries Vietnamese names in UTF-8 and is easy to test. |
| D-D | First `image_version` | An upload starts at **1**. Each replace adds 1. Builtin rows keep the GAME-017 default of 0. | It matches device types, where a first set bumps 0 to 1 (src/server/device-types/image.ts:92). The version never goes down, so the ETag `"<id>-<version>"` is unique per sheet. |
| D-E | Licence parameter | Query `licence=confirmed`, exactly. If it is missing or has any other value, the answer is 422 `licence_not_confirmed`. It is checked right after the query parse, before the body is read. | It is cheap, and it refuses before decode work and before any DB or Drive call. |
| D-F | Replace of a builtin item (GAME-022.1) | Refused with **422 `not_allowed`**. The refusal is decided by an org-scoped read before any Drive call, and the compare-and-set update also requires `builtin_key is null`. | The source check forbids both columns. Overriding a builtin would need another column or table, which is a migration and is not in the spec. |
| D-G | `cells` in the 422 body | **Yes.** `{ "error": { "code": "missing_frame", "cells": ["walk.e.2", …] } }`, and the same for `background_not_transparent`. | The spec says "naming the cells". The labels are fixed template names, not user data. The precedent is `item_in_use` + `rooms` (src/app/api/map-items/[key]/route.ts:17). The body is built in the route with `Response.json(... satisfies ApiErrorBody)`, so the High path `src/server/http/respond.ts` is not touched. `ApiErrorBody` gets an optional `cells?: string[]`. |
| D-H | Can members read hidden items' sheets? | **Yes.** `GET [id]/sheet` serves any uploaded item of the caller's org at tier `user`, hidden or not. | "a reference to a hidden row still draws" (spec:1471), so members who still wear a hidden item must be renderable. |
| D-I | Cap code | **409 `option_limit`**, the code GAME-013/017 already use (src/server/character-options/edit.ts:34,123). The limit is `WARDROBE_LIMITS.perSlot` (100), and hidden items count (they are never deleted, D136). | It reuses an existing code and its copy. |
| D-J | Can replace change `recolourable` or `hairMode`? (GAME-022.1) | **No.** Replace accepts only `licence`; any other parameter is 400. The sheet is checked against the stored slot and `recolourable`. | Replace means "same checks" (VIS-07). Changing the flag changes how every current wearer draws. A follow-up can let `PATCH` change it with a re-check. |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Refusals are 422 and happen before any side effect | `wardrobe-sheet-routes.test.ts` › "POST refusals: no getPool, no service call": every 400/422 case (bad query, missing licence, wrong type, too large, not PNG, APNG, wrong size, decode failure, `missing_frame` with `cells`, `background_not_transparent`, `no_index_colours`) returns its code while `getPool` and `createWardrobeItem` were never called. `sheet.test.ts` › "create: cap pre-check refuses with no Drive call". `routes-guarded.test.ts` stays green, so 401/403 come only from `withAuth`. |
| 2 | Only Admins upload; items stay in their org | Route test › "POST requires admin tier; GET allows user tier" (with-auth mock, as in wardrobe-items-routes.test.ts). `sheet.db.test.ts` › "GET of another org's item is 404 with no Drive call", › "create inserts with the token's org and uploads with uploadOrgFile(scope.orgId)", › "the item is not listed in another org". |
| 3 | Licence confirmation is stored and audited | Default D-A: `sheet.db.test.ts` › "create writes one audit row wardrobe_item.create with actor_sub = caller, created_at set, meta.licenceConfirmed = true". Route test › "missing or wrong licence -> 422 licence_not_confirmed, body never read". |
| 4 | Replacing a sheet bumps the version and cleans the old file | **Moved to GAME-022.1** (Split proposal). |
| 5 | Server decode is hardened (ticket risk) | `decode.test.ts` › bomb, truncated, interlaced, 16-bit, bad filter, palette index out of range, tRNS on type 0/2, trailing inflate data. Each returns `{ok:false}` and none throws. |
| 6 | GET serves with ETag and `private, no-cache` | Route test › "GET 200 headers" (`ETag`, `Cache-Control: private, no-cache`, `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Content-Disposition: inline`, `Content-Length`) and › "matching If-None-Match -> 304 with no Drive call". `sheet.db.test.ts` › "builtin item -> 404", › "hidden uploaded item is served". |
| 7 | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI. |

## Ming verification after merge
- With Drive configured on a real org: create a top through the API (curl with a bearer and the `sprites:template`
  output filled in), then check that the file appears in the org's Drive folder with a server-chosen
  `wardrobe-<id>-<uuid>.png` name and that `GET .../sheet` returns 200, then 304 on a repeat. A full manual run
  waits for the GAME-023 UI.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/sprites/decode.ts` (new) | `import "server-only"`. Exports `decodePng(bytes, {width, height})`, which returns `{ok:true, width, height, data: Uint8Array}` (RGBA8) or `{ok:false}`. It is a port of `scripts/sprites/png.mjs:35-120` on `node:zlib`, with the hardening listed under Approach step 2. | Server decode, no dependency | No |
| `src/server/sprites/decode.test.ts` (new) | Decoder unit tests | R5 | No |
| `src/lib/validate/wardrobe-upload.ts` (new) | Pure `validateWardrobeCreateQuery(params: URLSearchParams)` → `{slot, name, recolourable, hairMode}`, or a refusal of 400 `invalid_request`, 422 `invalid_option` or 422 `licence_not_confirmed`. Also `isWardrobeTemplateSize(w, h)`, true for any slot's template size, so the header check needs no slot (for replace). | Boundary validation; `src/lib` stays pure (R1) | No |
| `src/lib/validate/wardrobe-upload.test.ts` (new) | Query validator tests | R5 | No |
| `src/server/wardrobe/sheet.ts` (new) | `import "server-only"`. `checkSheetBytes(bytes, slot, recolourable)` (parsePng → template size → decode → `validateWardrobeSheet`, pure apart from zlib). `createWardrobeItem(db, drive, scope, actorSub, v, bytes)`. `getWardrobeSheet(db, drive, scope, id, ifNoneMatch)`. `SheetRefusal` type. `discardSheetFile` (event `wardrobe_drive_orphan`). | The service, following the SIM-036.5/device-type flow | No |
| `src/server/wardrobe/sheet.test.ts` (new) | Unit tests with a fake `Db` and a fake `OrgDrive` that record the call order | R5 | No |
| `src/server/wardrobe/sheet.db.test.ts` (new) | Real Postgres with a fake `OrgDrive`, in the style of `src/server/device-types/image.db.test.ts` | R5, R6 | No |
| `src/app/api/wardrobe-items/route.ts` | Add `POST` (tier `admin`) next to `GET` (lines 8-17, unchanged) | Create endpoint (D-B) | No |
| `src/app/api/wardrobe-items/[id]/sheet/route.ts` (new) | `GET` (tier `user`). GAME-022.1 adds `PUT` here. | Serving | No |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts` (new) | Route tests: tiers, order of checks, codes, `cells` body, GET headers and 304 | R5, R7 | No |
| `src/test/wardrobe-sheet-fixtures.ts` (new) | Test helper: `encodeRgba(w, h, data, {type?, interlace?, extraChunks?})` with `deflateSync`, plus `filledSheet(slot, {index?, skip?: label[]})`, which paints every required cell from `wardrobeTemplate` | Shared fixtures for the 3 test files (the existing tests copy a `pngOf` each; one helper keeps this smaller) | No |
| `src/lib/wardrobe/types.ts` | Add `sheetBytes: 65536` to `WARDROBE_LIMITS` (lines 14-20) and fix the `perSlot` comment | 64 KB cap | No |
| `src/lib/api/error.ts` | Add `missing_frame`, `background_not_transparent`, `no_index_colours`, `licence_not_confirmed` to `API_ERROR_CODES`. Add `cells?: string[]` to `ApiErrorBody` (line 108). | One error shape | No |
| `src/ui/copy/api.ts` | Copy for the 4 new codes (the `satisfies Record<ApiErrorCode, string>` at line 114 requires them) | D36 | No |

Not touched: `src/server/http/**` (High), `src/server/character-options/edit.ts` and `pg-error.ts` (reused as they
are), `src/lib/validate/wardrobe-sheet.ts` and `png.ts` (GAME-021 and SIM-036.5, reused unchanged),
`src/server/drive/image-flow.ts`, `src/server/wardrobe/wardrobe.ts` and `edit.ts`, and `db/migrations/**` (default
D-A).

**High paths touched: none** with default D-A. With the D-A alternative: `db/migrations/<ts>_wardrobe_licence.sql`.

## Data model / migration
None (default D-A). The existing GAME-017 columns are used: `image_drive_file_id`, `image_version`, `hair_mode`,
`recolourable` and `sort` (db/migrations/20261204200000_wardrobe_items.sql:11-38). The insert must satisfy:
- `source_check`: `builtin_key = null` and the file id is set;
- `slot_hair_mode_check`: headwear ⇔ `hair_mode`;
- `recolour_check`: only top and outfit can be recolourable;
- `name_check`: the name is not blank and is at most 40 characters.

The validator enforces all four first, so they act only as backstops. A `name_check` violation maps to 422
`invalid_option` through `characterOptionConflict`.

If Ming picks the D-A alternative: the expand-only migration shown in D-A. Rollback is forward-only: a later migration
drops the constraint and the two columns, and nothing else references them.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/wardrobe-items?slot=&name=&recolourable=&hairMode=&licence=confirmed` | Body: raw PNG, `Content-Type: image/png`, ≤ 65536 bytes. `slot` (required): top, outfit, headwear or face. `name` (required): NFC, whitespace collapsed, 1-40 code points. `recolourable`: `true` or `false`, default `false`, and `true` only for top or outfit. `hairMode`: `full`, `trim` or `hidden`, required for headwear and refused for the other slots. `licence`: must be `confirmed`. Unknown or repeated parameters are refused. | 201 `WardrobeItemDto` (unchanged type, src/lib/wardrobe/types.ts:27-35), `Cache-Control: no-store` | 400 `invalid_request` (unknown, repeated or missing parameter, body read error); 422 `invalid_option` (bad slot, name, hairMode or recolourable combination); 422 `licence_not_confirmed`; 422 `image_not_png` (wrong content type, empty body, bad structure, APNG, undecodable); 422 `image_too_large`; 422 `image_bad_size` (not the slot's template size); 422 `missing_frame` + `cells`; 422 `background_not_transparent` + `cells`; 422 `no_index_colours`; 409 `option_limit`; 502 `drive_error`; 503 `images_unavailable` / `unavailable`; 401/403 only from `withAuth` | Admin |
| GET | `/api/wardrobe-items/[id]/sheet` | `If-None-Match` (optional) | 200 PNG with `ETag: "<id>-<image_version>"`, `Cache-Control: private, no-cache`, `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Content-Disposition: inline`, `Content-Length`; or 304 with `ETag` and the cache headers | 404 `not_found` (non-UUID, missing, other org, builtin); 502 `drive_error` (Drive error, or stored bytes fail `parsePng`); 503 | User (any member of the org) |
| PUT | `/api/wardrobe-items/[id]/sheet?licence=confirmed` | **GAME-022.1**, contract fixed now: raw PNG body | 200 `WardrobeItemDto` | Same 4xx as POST minus the create parameters, plus 404 and 422 `not_allowed` (builtin, D-F) and 409 `image_changed` (lost compare-and-set) | Admin |

Mapping from the GAME-021 validator: `wrong_size` → `image_bad_size` (the existing code). `missing_frame`,
`background_not_transparent` and `no_index_colours` pass through unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/sprites/decode.test.ts` › RGBA8 round-trip (filters 0-4) equals the source pixels | Correct unfilter |
| › palette type 3 at 8 bits and at 1/2/4 bits, with tRNS, decodes to RGBA | Artist exports |
| › type 0, 2 and 4 at 8 bits decode; tRNS on type 0 or 2 → `{ok:false}` | Colour-key ambiguity refused |
| › interlaced, 16-bit, compression or filter method ≠ 0, unknown colour type → `{ok:false}` | Unsupported formats |
| › bomb: IHDR 160×48 with an IDAT that inflates past `(stride+1)*h` → `{ok:false}`, no throw | `maxOutputLength` bound |
| › truncated inflate, filter byte > 4, palette index ≥ palette length, type 3 without PLTE → `{ok:false}` | Hardening |
| › IHDR size ≠ the expected `{width, height}` → `{ok:false}` before inflate | Dimensions checked first |
| `src/lib/validate/wardrobe-upload.test.ts` › valid top, outfit, headwear (with hairMode) and face | Happy paths |
| › Vietnamese name `"Áo  dài"` (NFD input) → NFC `"Áo dài"`; 41 code points → `invalid_option`; blank → `invalid_option` | Domain focus: diacritics |
| › hairMode on non-headwear, or missing on headwear → `invalid_option`; `recolourable=true` on headwear or face → `invalid_option`; `recolourable=yes` → `invalid_request` | Constraint mirrors |
| › unknown parameter, repeated parameter, missing slot or name → `invalid_request` | Strict parsing |
| › licence missing, `licence=yes` or `licence=` → `licence_not_confirmed` (only when the other parameters are valid) | D-E |
| › `isWardrobeTemplateSize` true for 160×336 and 160×48, false otherwise | Slot-free header check |
| `src/server/wardrobe/sheet.test.ts` › `checkSheetBytes`: APNG, wrong size, decode failure, missing_frame (cells), background_not_transparent, no_index_colours, OK | The composition |
| › create: every order step is select-count, upload, tx(lock, count, insert, audit), with no delete on success | SIM-036.5 order |
| › create: cap pre-check at `perSlot` → 409 `option_limit`, no Drive call | D-I, cheap refusal |
| › create: in-tx cap hit after upload → 409 `option_limit` and the new file is deleted | Race loser |
| › create: audit insert throws after insert (applied) → file kept, `wardrobe_drive_orphan` logged, error rethrown | Unknown COMMIT outcome |
| › create: insert fails before applied → new file deleted, error rethrown | Cleanup |
| › create: Drive upload DriveError / DriveConfigError / drive off → 502 / 503 / 503, never 401/403, no tx | R7 |
| › get: no file or missing row → 404 with no Drive call; matching If-None-Match → 304 with no Drive call; stored bytes fail `parsePng` → 502 | Serving |
| `src/server/wardrobe/sheet.db.test.ts` › create inserts `image_version = 1`, `builtin_key null`, `sort = max+1`, `hidden false`, scoped to the token's org | D-D, R6 |
| › create writes one `wardrobe_item.create` audit row: actor_sub = caller, meta `{slot, recolourable, hairMode, version: 1, bytes, licenceConfirmed: true}` | AC 3 (D-A) |
| › the cap counts hidden items: at `perSlot` (99 seeded rows + hidden filler) → 409 `option_limit`, the fake drive's upload is deleted | D-I |
| › concurrent creates at `perSlot - 1` → exactly one succeeds | Org lock |
| › headwear create stores hair_mode; the item is not listed in another org | Constraints, R6 |
| › GET: other org's item → 404 with no Drive call; builtin → 404; hidden uploaded item → served | R6, D-H |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts` › POST requires admin; GET allows user (with-auth mock) | AC 2 |
| › POST refusals table: every 400/422 code above, with `getPool` and `createWardrobeItem` never called | AC 1, R7 |
| › licence refusal does not read the body (body stream untouched) | D-E |
| › `missing_frame` body is `{error:{code:"missing_frame", cells:[…]}}` with `no-store` | D-G |
| › POST success → 201 DTO, service called with the parsed values and bytes | Contract |
| › GET 200 headers; 304 on a matching If-None-Match; non-UUID id → 404 | AC 6 |

## Approach
1. **Limits and codes.** Add `WARDROBE_LIMITS.sheetBytes = 65536`. Add the 4 error codes and `cells?` to
   `ApiErrorBody`, and the copy for them.
2. **Decoder** (`src/server/sprites/decode.ts`, `node:zlib` only). Port `decodePng` from `scripts/sprites/png.mjs:35-120`
   with these hardening rules:
   - It takes the expected `{width, height}` and refuses when IHDR differs, so it never inflates for an unexpected
     size.
   - It requires IHDR compression = 0, filter = 0 and interlace = 0. Depth must be 8 for types 0, 2, 4 and 6, and
     1/2/4/8 for type 3.
   - It refuses a PLTE that is missing for type 3 or whose length is not a multiple of 3. It refuses a tRNS longer than
     the palette, and any tRNS on type 0 or 2.
   - It calls `inflateSync(concat(idat), { maxOutputLength: (stride + 1) * h })` inside try/catch, so any RangeError or
     zlib error gives `{ok:false}`. It requires `raw.length === (stride + 1) * h`.
   - It refuses a filter byte > 4 and a palette index ≥ palette entries.
   - Nothing throws to the caller.

   The input is already bounded: 64 KB of input, and template sizes of at most 160×336, about 215 KB of output. It
   runs only after `parsePng` (signature, CRC, APNG `acTL`, IEND).
3. **Query validator** (`src/lib/validate/wardrobe-upload.ts`):
   - Parsing is strict: allowed keys only, each at most once.
   - It reuses `text(name, WARDROBE_LIMITS.name)` from `src/lib/validate/map-item.ts:25` (NFC, collapsed whitespace)
     and `WARDROBE_SLOTS`.
   - Bad values give 422 `invalid_option`, as `validateWardrobeOrder` does (src/lib/validate/wardrobe.ts:22).
   - The licence is checked last, after the other parameters are valid. It gives 422 `licence_not_confirmed`.
4. **Sheet service** (`src/server/wardrobe/sheet.ts`):
   - `checkSheetBytes(bytes, slot, recolourable)`: `parsePng` → `image_not_png`; IHDR ≠ `wardrobeTemplate(slot)` size →
     `image_bad_size`; `decodePng` failure → `image_not_png`; `validateWardrobeSheet` → its code, with `wrong_size`
     mapped to `image_bad_size` and `cells` passed through. It makes no DB or Drive call.
   - `createWardrobeItem` follows SIM-036.5 / `setDeviceTypeImage` (src/server/device-types/image.ts:60-124):
     1. An unlocked org-scoped count of the slot. If it is ≥ `perSlot`, return 409 `option_limit` with no Drive call.
     2. `id = randomUUID()`, then `useDrive(drive).uploadOrgFile(scope.orgId, {name: \`wardrobe-${id}-${randomUUID()}.png\`, mimeType: "image/png", bytes})`.
        Failures go through `mapDriveFailure(err, op, "wardrobe_sheet_drive")`.
     3. `inTx(db, scope, …)` (src/server/character-options/edit.ts:71-90, unchanged), whose lock order is seed, then
        catalog. Inside it: re-count, and `throw new Abort(refuse(409, "option_limit"))` at the cap. Then
        `sort = coalesce(max(sort), -1) + 1`, then
        `insert … (id, org_id, slot, builtin_key, image_drive_file_id, image_version, name, hair_mode, recolourable, sort) values (…, null, $file, 1, …) returning ${ITEM_COLS}`,
        then set `applied = true`, then `writeAudit` (D-A meta).
     4. If `inTx` returns a refusal, call `discardSheetFile(new)` and return the refusal. If it throws, keep the file and
        log `wardrobe_drive_orphan` when `applied` is set; otherwise discard the file. Then rethrow.

     No lock is held across the Drive call. Every query goes through `orgQuery` with `org_id = $1` (R6).
   - `getWardrobeSheet` follows `getDeviceTypeImage` (src/server/device-types/image.ts:166-187):
     `select image_drive_file_id, image_version from wardrobe_items where org_id = $1 and id = $2`. A null file id
     gives 404, which covers builtin items. The ETag is `"<id>-<version>"`. A matching `etagMatches` gives 304 before
     Drive. The fetched bytes are checked with `parsePng` (failure → 502 and a log). The hidden flag is not checked
     (D-H).
   - `SheetRefusal` is its own union (404/409/422/502/503). `EditRefusal` is not widened, so `edit.ts` stays unchanged.
5. **Routes.**
   - `POST /api/wardrobe-items` runs `withAuth({tier:"admin"})`, then these steps in order:
     1. `validateWardrobeCreateQuery(new URL(req.url).searchParams)`;
     2. `readBytes(req, WARDROBE_LIMITS.sheetBytes, "image/png")`: `too_large` → `image_too_large`; `type` or `empty`
        → `image_not_png`; `read` → 400;
     3. `checkSheetBytes`. A refusal that carries `cells` goes out through `Response.json({error:{code, cells}} satisfies ApiErrorBody, {status: 422, headers: no-store})`;
     4. only then `getPool()` (503) and `createWardrobeItem`.

     Every 401/403 comes from `withAuth`, before the body is read (R7). After the Drive upload the only possible
     answers are 201, 409 and 5xx.
   - `GET [id]/sheet` is a copy of the device-type GET (src/app/api/device-types/[id]/image/route.ts:54-84) with the
     same headers.
6. **R1.** `src/lib/validate/wardrobe-upload.ts` is pure. `node:zlib` lives only in `src/server/sprites/decode.ts`,
   which starts with `import "server-only"`. Routes are the only entry into `src/server/**`. `pnpm check:layers`
   confirms this.
7. Run the checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and
   `pnpm test:db` locally if a DB is available (CI runs it anyway).

## Specialist input used
- database-optimizer:
  - Adopted:
    - audit-only licence as the default (D-A);
    - the read → upload → one `inTx` transaction → post-commit order, the `applied` flag and the cap pre-check;
    - hidden items count toward the cap and stay servable;
    - lock order through `inTx`;
    - pure validator in `src/lib` and zlib in server code;
    - the test list.
  - Rejected:
    - the `"wi-<id>-<version>-<orgHash>"` ETag. UUID ids are unique across orgs, and the device-type form is enough.
    - adding `image_version` to the DTO now. GET revalidates by ETag on every layout load, so GAME-023 can add it if a
      client-side cache needs it.
- api-platform-engineer:
  - Adopted:
    - raw PNG plus query metadata (D-C);
    - strict query validator;
    - order of checks with `getPool` after the pure checks;
    - the decoder hardening list (`maxOutputLength`, refuse interlace and tRNS on type 0/2, support type 3);
    - first version 1 (D-D);
    - builtin replace refused (D-F);
    - `cells` in the body (D-G);
    - server-generated id in the file name.
  - Rejected:
    - the licence columns as the default (the reasons are under D-A; they remain the documented alternative);
    - the sibling `POST /api/wardrobe-items/sheet` (D-B);
    - letting replace change `recolourable` (D-J).

## Assumptions
- GAME-021 (validator, template) is MERGED (work/backlog.md:274). Its `WardrobeSheetInput` contract is used unchanged.
- The existing copy for `image_too_large` says "100 KB" (src/ui/copy/api.ts:68), the device-type limit. The sheet
  limit is 64 KB, so GAME-023 shows its own message for that code. The global copy is not changed here (R4).
  `option_limit` copy says "colours" (api.ts:101); GAME-023 overrides it the same way.
- A create retried after a network failure can create a duplicate item. This is accepted: admins can hide it, and there
  is no idempotency key in the spec.
- Orphan Drive files after a crash between upload and commit are logged (`wardrobe_drive_orphan`), as in SIM-036.5. A
  reconcile job is a possible follow-up.
- The cap is `CHARACTER_OPTION_LIMITS.perList` (100) per slot, and hidden items fill it permanently (D136). The
  database consult flagged this. It is not blocking now and can be raised with Ming if an org nears it.
- Hotspots: `src/lib/api/error.ts` and `src/ui/copy/api.ts` are edited by many tickets. No other ticket is currently
  `IN_PROGRESS` or `REVIEW`. SIM-132 is `DONE` (chat UI) and is not expected to touch these files. A rebase conflict
  there would be append-only.
- The decode is synchronous on the request thread. It is bounded (≤ 215 KB output) and admin-only.

## Blocking questions
None. Every open point has a default in the Decisions table. D-A is the one Ming should look at explicitly.

## Split proposal
Production code for the whole ticket is estimated at about 650 lines, plus about 1000 lines of tests. That is more
than one implement/review cycle.
- **Slice 1 (this plan, GAME-022):** decoder, query validator, sheet checks, `POST /api/wardrobe-items` (create with
  licence audit) and `GET /api/wardrobe-items/[id]/sheet`. It covers ACs 1, 2 and 3 and unblocks GAME-023's create
  flow. Estimate: about 430 production lines and about 700 test lines.
- **Slice 2 (GAME-022.1, new ticket for the orchestrator to create; depends on GAME-022):**
  `PUT /api/wardrobe-items/[id]/sheet` replace. The steps:
  1. A header check (`parsePng` + `isWardrobeTemplateSize`) before any DB call.
  2. An org-scoped read: 404 if the row is missing, 422 `not_allowed` for a builtin (D-F).
  3. `checkSheetBytes` against the stored slot and `recolourable` (D-J).
  4. Upload, then `inTx` with a compare-and-set
     `update … set image_drive_file_id = $new, image_version = image_version + 1, updated_at = now() where org_id = $1 and id = $2 and builtin_key is null and image_drive_file_id = $old`,
     then audit `wardrobe_item.sheet_replace` with `licenceConfirmed: true`.
  5. A best-effort delete of the old file after commit. A lost race gives 409 `image_changed` and discards the new
     file.

  It covers AC 4. All its decisions are fixed here, so it needs no second approval round unless Ming changes one.
- Default: split as above. If Ming prefers one PR, the replace is fully specified and the implementer can add it to
  this ticket with the same files plus `PUT` in `[id]/sheet/route.ts`.
