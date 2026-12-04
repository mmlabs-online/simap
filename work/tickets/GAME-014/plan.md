Status: READY

# Plan — GAME-014: Character options API

Track: GAME (D136). Branch `ticket/GAME-014` from `origin/feature/change-game-ui`; diff base
`origin/feature/change-game-ui`; one PR into `feature/change-game-ui`.
**Gate: none.** No file in this plan matches a High path (`loop.config.md` → High paths): no migration, no `*.sql`,
nothing under `src/server/http/**`, `src/server/identity/**` or `src/server/**/auth*`, no config or `.env.example`.
The security review trigger still runs (Areas `security`, changed paths under `src/server/`).

## Scope summary
- VIS-06 (docs/spec-v1.md:1353-1355): "Any member reads the org's options (the map needs them); only an Admin changes
  them. Every change is audited (SYS-03) and refused for any org but the token's (R6)."
- VIS-06 (1356-1358): "**Colours.** Four lists: skin, hair, shirt, pants and shoes. The Admin adds a colour (name at
  most 40 characters, unique within the list, case- and space-insensitive; colour input: OQ-96), renames, reorders,
  hides or shows it. The three tones are derived from the colour and previewed on a sample character."
- VIS-06 (1359-1360): "**Hair styles.** The built-in styles (VIS-03). The Admin chooses which are offered (hide/show),
  their names and order. Hair styles are not uploaded."
- VIS-06 (1368-1370): "**Hidden, never deleted** (as D107). Hiding removes an option or item from the member picker;
  members who already wear it keep it until they change their look, and maps keep drawing it. Hiding the last visible
  option of a colour list or of hair styles is refused (409 `last_option`)."
- OQ-96 (1750-1751), answered by D137: "a free `#rrggbb` colour, with the light and dark tones derived and a live
  preview on a sample character; no contrast rule."
- POR-06 (820-822) and VIS-06 (1377-1378): the member write accepts "only the org's visible options and items, or a
  hidden one the member already wears (422 otherwise)" and "A reference to another org's row is refused (422
  `not_allowed`, R6, R7)". That is the member save (GAME-018), not this ticket (see A8).
- D130 (work/decisions.md:137): "Admins set up every character option of their org ... Users and Managers only pick
  from what the Admin set up ... Options are hidden, never deleted (as D107), so stored looks keep rendering."
- D136 (decisions.md:143): GAME tickets branch from and PR into `feature/change-game-ui`.
- D137 (decisions.md:144): "OQ-96 (free `#rrggbb`, tones derived, preview)"; the reference look is stored in
  `members.pixel_look_v2`.
- Ticket Scope: "Read endpoint for any member; Admin write endpoints. Colour input free `#rrggbb`; tones derived.
  Name ≤ 40 chars, unique per list (case- and space-insensitive). Hiding the last visible option → 409 `last_option`.
  Every change audited; org from the token only." Out of scope: UI (GAME-015).
- CLAUDE.md R1 (layers), R3 (no config/secrets), R6 (org-scoped queries), R7 (401/403 only from the wrapper, domain
  refusals 409/422).
- GAME-013 security review follow-up 2 (work/tickets/GAME-013/security-review.md:50): "every API query on
  `character_colours` and `character_hair_styles` must filter by the token's `org` claim (`where org_id = $org`).
  Lookups by `id` alone must not be used". Follow-up 1 (line 49) is carried to GAME-018 (A8).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Non-Admin writes are refused by the auth wrapper (403) before any side effect. | `pnpm test` › `character-options-routes.test.ts` › "every write as simap:user and simap:manager -> 403 forbidden; no service and no getPool call" and "no token -> 401". `src/app/api/routes-guarded.test.ts` (existing) passes with the 6 new `route.ts` files (every method carries `WITH_AUTH_MARK`). Diff review: every write export is `withAuth(..., { tier: "admin" })`; no handler returns 401/403. |
| 2 | Validation refusals are 409/422. | Route test › "domain refusals map to their status" (409 `last_option`/`option_name_taken`/`option_limit`, 422 `invalid_option`/`invalid_order`, 404 `not_found`). Unit `src/lib/validate/character-options.test.ts` (field rules give 422 codes; shape errors give 400 `invalid_request`, A2). DB test › `last_option`, name-taken, cap and order cases return the stated `{status, code}`. |
| 3 | Another org's option id is never readable or writable. | `pnpm test:db` › `character-options-edit.db.test.ts` › "org isolation" block: org B's colour and hair-style ids in PATCH → 404 and in order lists (alone, swapped into A's list) → 422 `invalid_order`; B's rows (name, hidden, sort, updated_at) unchanged; no audit row in A or B; A's `listCharacterOptions` never contains a B id. Diff review: every SQL string goes through `orgQuery` with `org_id = $1`; no lookup by `id` alone. |
| 4 | Audit rows are written for each change. | DB test: create, rename, hide, show, reorder each write exactly one `audit_log` row in the token org with the action, entity, entity id and meta listed under API contract; no-op requests and every refusal write none. |
| 5 | (Ticket test plan) Unit: validators, tone derivation. | `pnpm test` › `src/lib/validate/character-options.test.ts`, `src/lib/character-options/tones.test.ts`. |
| 6 | (Ticket test plan) DB tests for org scope; `last_option` holds under concurrency. | `pnpm test:db` › "two Admins hide the last two visible options at once on two connections: one 200, one 409 `last_option`, one row still visible" (two pool connections queued on the marker lock, proved by `pg_stat_activity`, see Tests). |
| 7 | (Ticket test plan) Manual: API calls as Admin and User. | Implementer records in impl-log: with `pnpm dev` + local Postgres + `pnpm dev:token`, GET as the dev user, then POST/PATCH/PUT as an Admin and as a User (403). If no Admin dev token is available, impl-log says so and AC 1/2 rest on the route tests. |

## Ming verification after merge
None. `feature/change-game-ui` is not deployed; the API has no UI until GAME-015.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/character-options/types.ts` | Create (lib): `CHARACTER_OPTION_LIMITS = { name: 40, perList: 100, bodyBytes: 1024, orderBodyBytes: 8192 }`; `ColourDto`, `HairStyleDto`, `CharacterOptionsDto`, `ColourTones`, value types for create/patch/order. Re-export `COLOUR_KINDS`, `ColourKind` from `./seed`. | Shared contract for server, routes and GAME-015 | No |
| `src/lib/character-options/tones.ts` | Create (lib): `colourTones(hex): ColourTones \| null` = `rampFor(hex)` from `@/lib/sprites/palette` (src/lib/sprites/palette.ts:17-26) as lowercase `#rrggbb` `{ light, mid, dark }`. | VIS-06 "three tones are derived"; one formula with the map paint (A5) | No |
| `src/lib/character-options/tones.test.ts` | Create: unit tests. | R5, ticket test plan | No |
| `src/lib/validate/character-options.ts` | Create (lib): `normaliseHex`, `validateColourCreate`, `validateColourPatch`, `validateHairStylePatch`, `validateColourOrder`, `validateHairStyleOrder`. Reuses `text` (src/lib/validate/map-item.ts:25), `isCanonicalUuid` (src/lib/validate/uuid.ts:4), `COLOUR_KINDS`. | Input validation at the boundary; A2 codes | No |
| `src/lib/validate/character-options.test.ts` | Create: unit tests. | R5 | No |
| `src/server/character-options/character-options.ts` | Create (server, `import "server-only"` first): `COLOUR_COLS`, `STYLE_COLS`, row types, `colourToDto`, `styleToDto`, `listCharacterOptions(db, scope)`, `listColours(db, scope, kind)`, `listHairStyles(db, scope)`. | GET; DTO mapping shared with edit | No |
| `src/server/character-options/edit.ts` | Create (server): `createColour`, `updateColour`, `updateHairStyle`, `reorderColours`, `reorderHairStyles` (withTx, `Abort`, `inTx` as src/server/seat-sets/edit.ts:41-57). | Admin writes, `last_option`, audit | No |
| `src/server/character-options/pg-error.ts` | Create (server): `characterOptionConflict(err)` (template src/server/seat-sets/pg-error.ts). | DB backstop → domain code | No |
| `src/server/character-options/pg-error.test.ts` | Create: unit test of the mapping. | R5 | No |
| `src/server/character-options/character-options-edit.db.test.ts` | Create: DB integration tests (next to the GAME-013 `character-options.db.test.ts`, which is not modified). | AC 2-4, 6 | No |
| `src/app/api/character-options/route.ts` | Create: `GET` (tier user). | Read endpoint | No |
| `src/app/api/character-options/colours/route.ts` | Create: `POST` (tier admin). | Add colour | No |
| `src/app/api/character-options/colours/[id]/route.ts` | Create: `PATCH` (tier admin). | Rename, hide, show | No |
| `src/app/api/character-options/colours/order/route.ts` | Create: `PUT` (tier admin). | Reorder | No |
| `src/app/api/character-options/hair-styles/[id]/route.ts` | Create: `PATCH` (tier admin). | Rename, hide, show | No |
| `src/app/api/character-options/hair-styles/order/route.ts` | Create: `PUT` (tier admin). | Reorder | No |
| `src/app/api/character-options/character-options-routes.test.ts` | Create: route tests (template src/app/api/seat-sets/seat-sets-routes.test.ts:1-90). | AC 1-2 | No |
| `src/lib/api/error.ts` | Append `"last_option"`, `"option_name_taken"`, `"option_limit"`, `"invalid_option"`, `"invalid_order"` at the end of `API_ERROR_CODES` (after line 88). | `apiError` accepts only listed codes | No |
| `src/ui/copy/api.ts` | Add the 5 messages before line 99 (the map is `satisfies Record<ApiErrorCode, string>`, and `src/ui/copy/auth.test.ts:78` requires non-empty text). Text in API contract. | Typecheck; one error shape | No |
| `work/tickets/GAME-018/ticket.md` | Ticket-file change (allowed by the orchestrator): add the GAME-013 security follow-up 1 note (text under Approach step 9) and one Handoff line. | A8; the follow-up must not be lost | No |

No other file changes. Not touched: `src/server/members/pixel-look.ts`, `src/app/api/me/**`, `src/lib/sprites/**`,
`src/server/http/**`, the GAME-013 migration and its db test, `src/test/db/fixtures.ts`.

## Data model / migration
None. Uses the GAME-013 tables as they are (`db/migrations/20261204180000_character_options.sql`):
`character_option_catalogs (org_id pk)`, `character_colours (id, org_id, kind, builtin_key, name, hex, hidden, sort,
created_at, updated_at)` with `character_colours_org_kind_name_key` on `(org_id, kind, device_type_key(name))`, and
`character_hair_styles (id, org_id, style_key, name, hidden, sort, created_at, updated_at)`. No new index, no cap in the
DB (the cap is app code, A6). Functions used: `device_type_key(text)`, `character_options_seed(uuid)`.

## API contract
All responses: `Cache-Control: no-store`; every route file has `export const dynamic = "force-dynamic"`; 503
`unavailable` when `getPool()` is null; error body `{ error: { code } }` via `apiError`. 401 `unauthenticated`,
403 `forbidden` / `member_deactivated` / `org_required` come only from `withAuth` (R7). A super-admin grant (D86) is
Admin in the token org; the wrapper writes its own `access.super_admin` row, this module writes only its own row.

DTOs (`src/lib/character-options/types.ts`):
- `ColourDto = { id: string; kind: "skin"|"hair"|"shirt"|"pants"; builtinKey: string | null; name: string; hex: string; tones: { light: string; mid: string; dark: string }; hidden: boolean }`
- `HairStyleDto = { id: string; styleKey: number; name: string; hidden: boolean }`
- `CharacterOptionsDto = { colours: Record<ColourKind, ColourDto[]>; hairStyles: HairStyleDto[] }`
- Arrays are in display order (`sort, name, id`); `sort` itself and `org_id` are not exposed (A9).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/character-options` | — | 200 `CharacterOptionsDto` (hidden rows included, flagged) | 503 | `withAuth` tier `user` |
| POST | `/api/character-options/colours` | `{ kind, name, hex }`, all required, no other key; body ≤ 1024 bytes | 201 `ColourDto` (visible, sort = max+1 of the kind) | 400 `invalid_request`; 422 `invalid_option`; 409 `option_name_taken`, `option_limit`; 503 | tier `admin` |
| PATCH | `/api/character-options/colours/[id]` | non-empty `{ name?, hidden? }`, no other key (`hex`, `kind`, `builtinKey`, `sort`, `orgId` → 400, A1); ≤ 1024 bytes | 200 `ColourDto` (no-op → current row, no write, no audit) | 404 `not_found` (non-uuid, missing, other org, a hair-style id); 400; 422 `invalid_option`; 409 `option_name_taken`, `last_option`; 503 | tier `admin` |
| PUT | `/api/character-options/colours/order` | `{ kind, ids: uuid[] }`, `ids` = exactly the kind's ids (hidden included) in the new order; ≤ 8192 bytes | 200 `{ colours: ColourDto[] }` (that kind) | 400; 422 `invalid_option` (kind), `invalid_order`; 503 | tier `admin` |
| PATCH | `/api/character-options/hair-styles/[id]` | non-empty `{ name?, hidden? }`, no other key; ≤ 1024 bytes | 200 `HairStyleDto` | 404; 400; 422 `invalid_option`; 409 `last_option`; 503 | tier `admin` |
| PUT | `/api/character-options/hair-styles/order` | `{ ids: uuid[] }` = exactly the org's style ids; ≤ 8192 bytes | 200 `{ hairStyles: HairStyleDto[] }` | 400; 422 `invalid_order`; 503 | tier `admin` |

No DELETE (D130 hidden, never deleted). No POST for hair styles (VIS-06 "not uploaded"). No hex edit (A1).

Status rules (A2):
- 400 `invalid_request`: `readJson` fails (wrong content type, over the byte cap, bad JSON), body not a plain object,
  empty PATCH, unknown key, missing required key, or wrong JSON type (`name`/`hex`/`kind` not a string, `hidden` not a
  boolean, `ids` not an array).
- 422 `invalid_option`: `name` fails `text(name, 40)` (blank after trim, > 40 code points, control/format chars);
  `hex` is not `#rrggbb` after trim (case-insensitive; `#fff`, `ffffff`, 8 digits, `#gggggg` refused), stored
  lowercase; `kind` not one of `COLOUR_KINDS`.
- 422 `invalid_order`: an element of `ids` not a canonical uuid, a duplicate, an empty list, more than 100 ids, or a
  set that is not exactly the list's ids (missing, extra, unknown or other-org id; not distinguished, A4).
- 409 `option_name_taken`: colour name equal to another colour of the same kind under `device_type_key`
  (pre-check, plus 23505 on `character_colours_org_kind_name_key` as the race backstop).
- 409 `option_limit`: POST when the kind already has 100 rows (hidden included).
- 409 `last_option`: the request hides a visible row and no other row of the same list (same colour kind, or hair
  styles) is visible.

Audit rows (`writeAudit` inside the tx, `actorSub: ctx.sub`; meta holds names, codes, ids and counts only):
| Action | entity | entityId | meta |
|---|---|---|---|
| `character_colour.create` | `character_colour` | new id | `{ kind, name, hex }` |
| `character_colour.update` | `character_colour` | id | `{ kind, fields: ["name"?, "hidden"?], name?: { from, to }, hidden?: boolean }` |
| `character_colour.reorder` | `character_colour` | null | `{ kind, count, order: ids }` |
| `character_hair_style.update` | `character_hair_style` | id | `{ styleKey, fields, name?: { from, to }, hidden?: boolean }` |
| `character_hair_style.reorder` | `character_hair_style` | null | `{ count, order: ids }` |

Copy for `src/ui/copy/api.ts` (English, D36):
- `last_option`: "At least one option in this list must stay visible."
- `option_name_taken`: "Another colour in this list already has this name."
- `option_limit`: "This list has reached the limit of 100 colours."
- `invalid_option`: "Check the name and the colour."
- `invalid_order`: "The list changed. Reload and try again."

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/character-options/tones.test.ts` › "colourTones(#ffffff) is the index greys `#e6e6e6 #bdbdbd #8f8f8f`; #000000 is all `#000000`" | tone derivation |
| › "equals rampFor (src/lib/sprites/palette.ts) as hex for every SEED_COLOURS hex and a few free colours, so API tones match the map paint" | A5, one formula |
| › "pads channels (`#101010` → dark `#090909`), output lowercase; `#ABCDEF` gives the same tones as `#abcdef`; invalid input (`#fff`, `ffffff`, `#gggggg`, 8 digits, `""`) → null" | edge cases |
| `src/lib/validate/character-options.test.ts` › "normaliseHex: `#FFFFFF` and ` #A1b2C3 ` → lowercase; `#fff`, `ffffff`, `#gggggg`, `#ffffffff`, 123 → null" | OQ-96 input |
| › "create: valid `{kind,name,hex}` normalises name (NFC, whitespace collapsed, trimmed) and hex; missing key / unknown key (`hidden`, `orgId`, `builtinKey`) / non-string → 400 invalid_request; kind `shoes`, blank name, 41 code points, control char, bad hex → 422 invalid_option; 40 code points and a Vietnamese NFD name (`Da nâu` decomposed) pass and come out NFC" | A2, name rule, Domain focus diacritics |
| › "colour patch: `{}`, array, `{hex}`, `{kind}`, `{sort}`, `{name: 1}`, `{hidden: "true"}` → 400; `{name: "  "}` → 422; `{hidden:false}` and `{name, hidden}` ok" | A1, A2 |
| › "hair-style patch: same rules; no uniqueness concept (comment)" | A3 |
| › "colour order: `ids` not an array → 400; non-uuid element, duplicate, `[]`, 101 ids → 422 invalid_order; bad kind → 422 invalid_option; 100 distinct uuids ok" | A4, cap |
| › "hair-style order: same id rules; `{ids, kind}` → 400 (unknown key)" | A4 |
| `src/server/character-options/pg-error.test.ts` › "23505 character_colours_org_kind_name_key → 409 option_name_taken; 23514 on character_colours_name_check / _hex_check / _kind_check / character_hair_styles_name_check → 422 invalid_option; other errors and null → null" | backstop |
| `src/app/api/character-options/character-options-routes.test.ts` › "GET as simap:user → 200 CharacterOptionsDto, no-store" | read endpoint |
| › "every write (POST colours, PATCH colours/[id], PUT colours/order, PATCH hair-styles/[id], PUT hair-styles/order) as simap:user and as simap:manager → 403 forbidden; no service function and no getPool called" | AC 1 |
| › "every route without a token → 401 unauthenticated; member_deactivated → 403; services not called" | AC 1, R7 |
| › "super_admin grant (D86): a write reaches the service with the token org scope" | D86 |
| › "bad body (not JSON content type, malformed JSON, unknown key) → 400 invalid_request; service not called" | A2 |
| › "non-uuid `[id]` → 404 not_found before getPool" | routing |
| › "service refusals map to their status: 404 not_found, 409 last_option / option_name_taken / option_limit, 422 invalid_option / invalid_order" | AC 2 |
| › "POST → 201; PATCH/PUT → 200; all no-store" | contract |
| › "getPool null → 503 unavailable on every route" | contract |
| `src/server/character-options/character-options-edit.db.test.ts` (uses `testPool`, `assertTestDb`, `newOrg`, `addMember`, `waitForLockWait` from `src/test/db/fixtures.ts`; local `auditRows(org, action)` helper) › "list: a seeded org returns 4/6/7/6 colours and 7 styles in sort order with tones; hidden rows are returned with hidden: true" | GET |
| › "create: row returned with lowercase hex, builtinKey null, visible, last in its kind; one character_colour.create audit row" | AC 4 |
| › "create: `\" red \"` then `\"RED\"` in one kind → 409 option_name_taken, no second row, no second audit; the same name in another kind and in another org is allowed" | uniqueness, R6 |
| › "create: the 101st colour of a kind → 409 option_limit (other kinds unaffected)" | A6 |
| › "rename: own name in another case is allowed (one audit with name from/to); to another colour's name in the same kind → 409, row unchanged, no audit; hair styles may share a name" | uniqueness, A3 |
| › "hide/show: hide writes one audit `{fields:[\"hidden\"], hidden:true}`; repeating it is a no-op (200, no audit); show is always allowed; a hidden row still appears in the list" | VIS-06, AC 4 |
| › "last_option: hiding the only visible row of each colour kind and of hair styles → 409 last_option, row unchanged, no audit; renaming that row is allowed; after showing a sibling the hide succeeds" | VIS-06 1369-1370 |
| › "last_option under concurrency (two real connections): in a skin list with exactly two visible rows, a holder client takes `select org_id from character_option_catalogs where org_id = $1 for update`; `Promise.all([updateColour(pool,…,x,{hidden:true}), updateColour(pool,…,y,{hidden:true})])` each run on their own pool connection; a local poll on `pg_stat_activity` (wait_event_type = 'Lock', datname = current_database()) sees at least 2 distinct waiting pids before the holder commits; result: exactly one ok and one `{ ok:false, status:409, code:\"last_option\" }`; exactly one of x, y is hidden; one audit row" | ticket Scope, consult risk 1 |
| › "reorder colours: full list (hidden rows included) reversed → 200 in the new order, sort 0..n-1, one reorder audit with count and order; the same order again is a no-op (no audit); missing id, extra id, duplicate → 422 invalid_order, sort unchanged, no audit" | reorder, A4 |
| › "reorder hair styles: same cases" | reorder |
| › "org isolation: org B's colour id and hair-style id via updateColour/updateHairStyle with A's scope → 404 not_found; B's id alone and swapped into A's full list via reorder → 422 invalid_order; B's rows (name, hidden, sort, updated_at) unchanged; no audit row in A or B; A's list contains no B id" | AC 3, R6 |
| › "a colour id used as a hair-style id (same org) → 404" | contract |
| › "org without a marker row: createColour first seeds it (safety net), then inserts; no error" | lock path |

## Approach
1. **Lib types and tones.** Write `src/lib/character-options/types.ts` and `tones.ts` + test. `colourTones` wraps
   `rampFor` and formats each `Rgb` as lowercase, zero-padded `#rrggbb` (A5). lib → lib only (R1).
2. **Validators** in `src/lib/validate/character-options.ts` + test. Result type
   `{ ok: true; value } | { ok: false; status: 400; code: "invalid_request" } | { ok: false; status: 422; code: "invalid_option" | "invalid_order" }`.
   Shape checks first (400), then field rules (422). Name via `text(v, 40)`; hex via `normaliseHex` (trim,
   `/^#[0-9a-f]{6}$/i`, lowercase). Comment in the hair-style validator: VIS-06 states name uniqueness only for
   colour lists, so styles have none (A3).
3. **Read module** `src/server/character-options/character-options.ts`: two org-scoped selects
   (`... where org_id = $1 order by kind, sort, name, id` and `... where org_id = $1 order by sort, name, id`),
   grouped into `CharacterOptionsDto`; `colourToDto` adds `tones` from `colourTones(hex)`.
4. **pg-error.ts** as src/server/seat-sets/pg-error.ts.
5. **edit.ts.** Every write runs in one tx (`withTx`) and starts with the org lock (A7):
   - `select character_options_seed(o.org_id) from (select $1::uuid as org_id) o where o.org_id = $1::uuid`
     (safety net, no-op when seeded; same as src/server/device-types/device-types.ts:96-101), then
     `select org_id from character_option_catalogs where org_id = $1 for update` (as device-types.ts:102-106).
   - `createColour`: count rows of the kind (≥ 100 → `option_limit`); name pre-check
     `select 1 from character_colours where org_id = $1 and kind = $2 and device_type_key(name) = device_type_key($3)`;
     insert with `sort = coalesce(max(sort), -1) + 1` of the kind, in the `select o.org_id ... from (select $1::uuid as
     org_id) o where o.org_id = $1::uuid` form (src/server/seat-sets/edit.ts:113-120); audit.
   - `updateColour` / `updateHairStyle`: `select ... where org_id = $1 and id = $2 for update` → 404; compute changed
     fields (name compared after normalisation; `hidden`); none → return the current DTO (no write, no audit). If the
     row is visible and `hidden: true` is requested: `select count(*)::int from character_colours where org_id = $1
     and kind = $2 and not hidden and id <> $3` (styles: without kind) = 0 → `Abort(409, "last_option")`. Colour
     rename: name pre-check excluding own id → `option_name_taken`. Update `name`, `hidden`, `updated_at = now()`;
     audit.
   - `reorderColours` / `reorderHairStyles`: select the list's ids (`where org_id = $1 [and kind = $2]`); if the
     sets differ → `Abort(422, "invalid_order")`; if the current `sort, name, id` order already equals `ids` and
     `sort` is already 0..n-1 → no-op; else
     `update character_colours c set sort = o.ord - 1, updated_at = now() from unnest($3::uuid[]) with ordinality as o(id, ord) where c.org_id = $1 and c.kind = $2 and c.id = o.id`;
     audit; return the re-read list.
   - Every SQL string goes through `orgQuery` (R6, GAME-013 security follow-up 2); `scope` comes only from
     `ctx.scope`; no request field names an org.
6. **Routes** (6 files, template src/app/api/seat-sets/route.ts and [id]/route.ts): `isCanonicalUuid(id)` → 404
   before `getPool()`; `getPool()` null → 503; `readJson(req, bytes)` → 400; validator → its status/code; service
   refusal → `apiError(r.status, r.code)`; success → `Response.json(..., { status, headers: NO_STORE })`. The static
   `order` segment sits next to `[id]`; Next.js matches static segments first, and the methods differ (PUT vs PATCH).
   R7: handlers only return 400/404/409/422/503; 401/403 come from `withAuth` before the handler runs.
7. **Codes and copy**: append the 5 codes to `src/lib/api/error.ts` and their text to `src/ui/copy/api.ts`.
8. **Tests**: route tests, pg-error test, DB tests (above). For `pnpm test:db` locally: `pg_ctlcluster 16 main start`;
   the test role must be a superuser (GAME-013 Handoff); record the setup in impl-log.
9. **GAME-018 note** (ticket-file change, A8). In `work/tickets/GAME-018/ticket.md`, under `## Technical notes`, add:
   "- Security follow-up from GAME-013 (security-review.md follow-up 1, carried by GAME-014's plan): the
   `pixel_look_v2` write must (a) confirm every referenced colour, hair-style and item id belongs to the verified
   token's org (`orgQuery`, `org_id = $1`, never by id alone), (b) accept only visible rows or a hidden row the member
   already wears, (c) allow only the known keys (skin, hair, style, shirt, pants, top/outfit, headwear, face) and
   refuse extra fields, (d) cap the JSON size; foreign, unknown or hidden-not-worn refs → 422 `not_allowed` (POR-06,
   VIS-06). GAME-014 provides the org-scoped option rows (`src/server/character-options/character-options.ts`); lock
   order if the save locks options: `character_option_catalogs` row before option rows." Append a Handoff line:
   "2026-12-04 — Claude Code — note added from GAME-014 (GAME-013 security follow-up 1)."
10. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`,
    `pnpm test:db`. Manual API run (AC 7) in impl-log.

Rules: R1 (lib pure; server files start with `import "server-only"`; routes are the only importers of
`src/server/character-options/**`; `pnpm check:layers`), R3 (no env, no secrets; audit meta has no tokens), R4 (no
member write, no UI), R5 (unit, route and DB tests), R6 (every query `org_id = $1` via `orgQuery`; org only from the
token), R7 (above). R2 not affected (no schema change).

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: seat-sets pattern (withAuth tiers, `Abort`/`inTx`, `orgQuery`, pg-error backstop, no-op writes nothing,
  route tests with mocked services and fake `__simapAuth`, separate `*.db.test.ts`); endpoint set and paths (§1); GET
  includes hidden rows; no DELETE, no style POST; PATCH only `name`/`hidden`; full-list PUT reorder with
  `unnest ... with ordinality`; 400 for shape and 422 for field rules; codes `last_option`, `option_name_taken`,
  `option_limit`, `invalid_option`, `invalid_order`; 404 for other-org ids; audit shapes (§4); tests (§6), including
  real concurrency for `last_option`; hair styles have no name uniqueness; carry security follow-up 1 to GAME-018.
- Changed: the lock. The consult's primary choice locks the list rows; this plan uses its named alternative, the
  `character_option_catalogs` marker row `for update` (A7), because row locks do not cover inserts (the cap and
  `max(sort)+1` on POST would race), and the repo already uses this exact pattern (device-types.ts:96-106).
- Changed: tone formula. Not a new HSL shift: the map paint already derives the three tones by multiplying the index
  greys into the colour (`rampFor`, src/lib/sprites/palette.ts:16-26; used by src/ui/roomlayout/paint.ts:52; style
  guide §5 lines 107-108). The API reuses it, so `mid` is not equal to `hex` (A5). Tones live in
  `src/lib/character-options/tones.ts`, not `src/lib/color/` (it wraps a sprites function).
- Changed: set mismatch on reorder is 422 `invalid_order` (orchestrator default), not 409 `list_changed`. Under the
  marker lock a concurrent change cannot interleave, so a mismatch is always a stale or bad client list.
- Rejected: `getOptionsByIds` for GAME-018. It would ship without a caller (R4); GAME-018 designs its lookup
  (visible-or-worn) with its own tests. The note in GAME-018 points to the read module.
- Rejected: exposing `sort` in the DTO (A9).

## Assumptions
For Ming to confirm (consult open questions 1-7):
- **A1 No recolour.** A colour's hex is fixed after creation; PATCH accepts only `name` and `hidden` (VIS-06 lists
  "adds ..., renames, reorders, hides or shows", no recolour). A hex change would recolour every member wearing it.
  To change a colour, the Admin adds a new one and hides the old.
- **A2 Status codes.** 400 `invalid_request` for a malformed body (content type, JSON, not an object, unknown or
  missing key, wrong type), 422 for field rules (`invalid_option`, `invalid_order`), 409 for state conflicts. Same as
  seat-sets; the AC "validation refusals are 409/422" holds for every rule check.
- **A3 Code names.** `option_name_taken` (not the device-type `name_taken`). Hair-style names are not unique: VIS-06
  states uniqueness only for colour lists, and GAME-013 (approved) has no index for it. Adding it later is a small app
  check (safe under the marker lock).
- **A4 Reorder mismatch** (missing, extra, duplicate, unknown or other-org id) is one 422 `invalid_order`, not
  distinguished, so another org's ids are not probed.
- **A5 Tone formula** = today's renderer multiply (`rampFor`): light/mid/dark = colour × `#e6e6e6`/`#bdbdbd`/`#8f8f8f`
  (style guide §5 "Recolourable layers are drawn in the three index greys"). For the seeded colours this is exactly
  what the map draws today, so nothing changes. DTO field names `{ light, mid, dark }` (the palette's terms).
  GAME-015 must import `colourTones` from `@/lib/character-options/tones`, not copy the formula.
- **A6 Cap** 100 colours per kind (hidden included), 409 `option_limit`; body caps 1024 bytes (create/patch) and
  8192 bytes (order: 100 uuids ≈ 4 KB). No cap in the DB.
- **A7 Lock.** Every write locks the org's `character_option_catalogs` row `for update` (after the seed safety net),
  which serialises all option writes of one org: `last_option`, the cap, `max(sort)+1`, the name pre-check and the
  reorder set check are race-free; the unique index stays the name backstop. GET takes no lock. The member save
  (GAME-018) is not blocked by it unless it locks the marker too.
- **A8 `pixel_look_v2` writes stay in GAME-018.** No member route here (ticket Scope, R4). GAME-013 security
  follow-up 1 ("GAME-014, cross-org references ... when the API writes it") is carried into GAME-018's ticket
  (Approach step 9).
- **A9 GET exposes `builtinKey`** (nullable; seeded rows only) for GAME-018's index-look mapping, and not `sort` or
  `org_id`; array order is the display order.
- **A10 Seeded names** are editable like any other; seeded rows can be hidden but not deleted.
- **Size.** About 450 non-test lines (validators ~110, edit ~200, read ~60, routes ~130, rest ~50), a little over the
  ~400 guide; most is copied pattern, one PR as instructed, so no split.
- **Hotspots.** No GAME ticket is IN_PROGRESS/REVIEW/DONE (board lines 237-257). GAME-017 (BACKLOG) will also append to
  `src/lib/api/error.ts` and `src/ui/copy/api.ts`; SIM tickets on `main` append there too, so expect a trivial
  conflict when the track merges into `main`.
- **DB tests** need a local Postgres 16 (`pg_ctlcluster 16 main start`) with a superuser test role (GAME-013
  Handoff); CI runs `pnpm test:db`.

## Blocking questions
None.

## Split proposal
None.
