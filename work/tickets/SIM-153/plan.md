Status: READY

# Plan — SIM-153: Music schema: tracks, jukebox playlists, lounge mark and the jukebox catalog row

## Scope summary
`docs/spec-v1.md` §4 (l.157):
> MusicTrack (PRE-13, D173) | org, title (1–100 code points, NFC), artist (optional, ≤ 100), format (`mp3` / `mp4`), duration (ms, read by the server from the file), size (bytes), file reference (Drive, server-chosen name), ETag, licence confirmed by and at, uploaded by, uploaded at, hidden (yes/no) | ... Never deleted: removal hides the row (OQ-154, Ming); the Drive file is kept and still counts toward the limit; hiding drops the track's playlist entries and pending queue items.

§4 (l.158):
> JukeboxPlaylistEntry (PRE-14, D173) | org, room, position, track | One ordered playlist per room, at most 100 entries, a track at most once (unique (org, room, track) and (org, room, position)). References include `org_id`; deleted with the room, or when the track is hidden.

§4 Room (l.136):
> music lounge (yes/no, default no; PRE-15) ... Music lounge (D173) is added by an expand migration with phase C.

LAY-07 (l.747-749):
> **Jukebox** (PRE-14, D173). `jukebox` is a new library key seeded as a fixture row per org (like `chair.public`, not an Admin-created kind): shown in palette, group "music", 1 × 1, blocking, not directional, not sittable, resizable.

PRE-14 (l.1768-1770):
> art is a Claude-drawn sprite (D45, D138), the square placeholder until it exists.

PRE-13 (l.1723, l.1725): "at most 1 GB of audio per org in total, hidden tracks included"; "an Admin hides a track instead of deleting it; its row and Drive file are kept."

PRE-15 (l.1799-1800): the lounge mark is "stored on the room by a forward-only expand migration (R2)".

`work/decisions.md` D173 (music in scope, phase B first, tracks from an Admin-uploaded org library in Drive), D174 (MP3 and MP4; 1 GB per org, hidden included; hidden, never deleted). CLAUDE.md R1, R2, R5, R6.

Scope addition (orchestrator, from both consults): the seed sync test `src/server/map-items/sql-sync.test.ts:86` requires the newest `map_items_seed` body to equal `LIBRARY_ITEMS`, which is derived from the sprite registry and `FIXTURE_GROUPS`. So this ticket also adds the `jukebox` registry entry (`keys.json`, group `music`), `music` in `FIXTURE_GROUPS`, a placeholder drawer and the atlas repack. This is the minimum needed for green checks (R5).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The migration applies forward-only on a copy of the current schema and the previous image keeps working (expand only). | `pnpm schema:check` green: the stage 1/2/3 runs apply all earlier files, then the new one, on databases that already have data. Check `1 later run applies music`. The diff of the migration has no `drop`, `alter ... type`, `rename` and no update or delete of existing rows. `rooms.music_lounge` is `not null default false`, and no non-test `src/server` code uses `select *` or `returning *` on `rooms` (grep is clean today: only `src/server/rooms/disable.db.test.ts:102`). The previous image skips unknown builtin keys (`src/server/map-items/map-items.ts:93-94`, `libraryItem` returns null → row dropped). |
| 2 | `music_tracks` checks: title 1–100 code points, artist ≤ 100, format in (`mp3`, `mp4`), duration and size > 0; rows are never deleted (hidden flag instead, OQ-154). | schema:check section `32`: each violation raises 23514 with its named constraint. The title-length cases use an emoji so the test counts code points, not bytes. Boundary passes: 100 code points; artist NULL. A delete raises 55000 `music_tracks_never_deleted`. `src/server/music/sql-sync.test.ts` checks that the CHECK text equals `MUSIC_LIMITS`. |
| 3 | `jukebox_playlist_entries`: unique (org, room, track) and (org, room, position); deleted with the room; FKs carry `org_id` so a row cannot point at another org's room or track. | schema:check `32`: both duplicates raise 23505; a cross-org room or track raises 23503 (both directions); a room delete removes its entries. The generic checks `2 every FK includes org_id on both sides` and `2 every unique key/index ... includes org_id` stay green. A single-statement position swap succeeds; position 100 raises 23514. |
| 4 | Every org has exactly one `jukebox` map item row after the migration, and a newly created org gets one too. **Wording assumption A8:** "every seeded org", meaning every org with a `map_item_catalogs` row. Unseeded orgs get it on first seed, and an Admin-deleted row stays deleted. | schema:check `11`: the stage-2 (pre-existing) org has exactly one `jukebox` row (name `jukebox`, group `music`, 1x1, not hidden, custom columns null). The new org from the first member has one, and a second member adds none. `map-items.db.test.ts › SIM-153` cases: new org; backfill once; re-run adds none; name clash gives `jukebox (built-in)`. `sql-sync.test.ts`: the seed body equals `LIBRARY_ITEMS`, and the SIM-153 backfill row equals the `jukebox` library row. |
| 5 | `pnpm schema:check` and `pnpm test:db` cover the new tables, constraints and the seed. | Both run green locally (`docker compose -f compose.dev.yml up -d`), and the reviewer reads the new section `32` and the new files `src/server/music/tracks.db.test.ts` and `src/server/map-items/map-items.db.test.ts` SIM-153 cases. |
| 6 | (Scope addition) `jukebox` is a placeable library fixture: group `music`, 1x1, blocks, not directional, not fixed size, placeholder art in the committed atlas. | `library.test.ts › jukebox is a resizable 1 x 1 non-directional fixture in group music`. `committed-atlas.test.ts` stays green after the repack, and every earlier frame is byte-identical (existing fixture tests). `pnpm test` green. |
| 7 | (Scope addition) Org-scoped read helpers: library size used, and track by id. | `tracks.db.test.ts`: the size includes hidden rows, ignores other orgs, returns 0 for an empty org, and handles sums above 2^31. `trackById` covers hit, miss, cross-org → null, a hidden row returned with `hidden: true`, and a non-UUID → null. `tracks.test.ts` covers the pure mapper. `pnpm check:layers` green. |
| 8 | Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm schema:check` and `pnpm test:db` locally. |

## Ming verification after merge
- **Before the release**, on production (Ming's step; agents never touch the shared Postgres): run `select org_id, name from map_items where device_type_key(name) in ('jukebox', 'jukebox (built-in)');`. If an org has both, the backfill raises 23505 and aborts the deploy by design. Rename one row first.
- After deploy, as an Admin, open the layout editor. The palette shows a `music` group with `jukebox` as a placeholder square, and it can be placed 1x1 and resized. As a User, the map draws a placed jukebox. Note that until the `jukebox_limit` ticket lands, a room can hold several jukeboxes; see A10.
- Confirm assumptions A1–A10 below, or say which to change before SIM-154 starts.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261208170000_music.sql` (new) | Header (SIM-153, PRE-13/14/15, D173/D174, expand-only, rollback note). Then `set local lock_timeout = '5s';`, the two tables, the never-deleted trigger, `rooms.music_lounge`, the `map_items_seed` redefinition (79 rows) and the jukebox backfill. Full content in Data model. | AC 1–4 | **Yes** |
| `db/migrations/README.md` | New bullet "Music (SIM-153, ...)" after the SIM-150 entry (l.212-226): tables, constraints, deferrable position key and how to reorder, never-deleted trigger (a future org purge must drop or disable it), hidden cleanup is app code, `music_lounge`, jukebox seed and backfill clash rule, rollback note | R2 docs, ticket scope | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | l.971-1003 counts 78→79, 77→78. l.1019 add `'jukebox'` to `newKeys`. New check after l.1053: jukebox on the pre-existing stage-2 org. New section `// 32 music (SIM-153)` before `// extras` (l.2981). New "1 later run applies music" check near l.248 | AC 1–5 | No |
| `src/lib/sprites/keys.json` | Insert `"jukebox": { "group": "music", "dir": null, "layer": "furniture", "tiles": [1, 1], "blocks": true, "shadow": true }` before `"label.sign"` (l.3103) | AC 6; `LIBRARY_ITEMS` must contain it for the seed sync | No |
| `src/lib/sprites/item-spec.ts` | Add `"music"` to `FIXTURE_GROUPS` (l.41-64) between `"marker"` and `"partition"` | AC 6 (`kindOf` → fixture, palette) | No |
| `scripts/sprites/placeholders.mjs` | Add a `music` drawer to `DRAW` (l.178+), a simple jukebox box (cabinet body, speaker grille, light strip, from colours already in the file). Add `"music"` to `TALL` (l.11-22), because a jukebox is a tall object like `cooler` and `rack` and a later real export must not move the anchor | `drawPlaceholder` throws "No placeholder drawer" for an unknown group (l.520-521) | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerate with `pnpm sprites:pack --keep-atlas`: adds the one `jukebox` frame, and every other frame stays unchanged | `REQUIRED_FRAME_KEYS` now includes `jukebox`; `committed-atlas.test.ts` | No |
| `scripts/sprites/committed-atlas.test.ts` | l.240 and l.264: frame count `+ 1` (a named const `SIM_153_KEYS = ["jukebox"]`). l.266: new keys may be `floor.*` or `jukebox` | atlas repack | No |
| `src/lib/map-items/library.test.ts` | 78→79 (l.27-29, l.76), fixtures 54→55 (l.38), new case for the `jukebox` row | AC 6 | No |
| `src/lib/sprites/item-spec.test.ts` | l.56-57 78→79 | count | No |
| `src/lib/sprites/placement.golden.test.ts` + `__snapshots__/placement.golden.test.ts.snap` | l.93-94 78→79; regenerate with `-u`; the diff only adds `jukebox` lines | count / golden | No |
| `src/lib/validate/layout.golden.test.ts` + `__snapshots__/layout.golden.test.ts.snap` | l.141-142 78→79; regenerate with `-u`; the diff only adds `jukebox` lines | count / golden | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerate only if `pnpm test` shows a diff; the diff only adds `jukebox` lines | golden | No |
| `src/server/map-items/sql-sync.test.ts` | Read `20261208170000_music.sql` as `backfill153`. l.91 `later` adds `"jukebox"`. New test "the SIM-153 backfill row equals the jukebox LIBRARY_ITEMS row". l.84-87 then checks the new seed body automatically | AC 4 | No |
| `src/server/map-items/map-items.db.test.ts` | l.285-286: 60→61, 78→79. Two new cases after l.231 (new org jukebox row; backfill once, re-run, clash), same structure as the GAME-026 cases l.178-231 | AC 4 | No |
| `src/lib/music/types.ts` (new) | `MUSIC_FORMATS = ["mp3", "mp4"] as const`, `MusicFormat`, `MUSIC_LIMITS = { title: 100, artist: 100, playlistMax: 100 } as const`, `MusicTrackDto` (id, title, artist `string \| null`, format, durationMs, sizeBytes, uploadedBy, uploadedAt ISO, hidden) | Shared limits and DTO for SIM-154+ handlers and UI types without crossing layers (R1) | No |
| `src/server/music/tracks.ts` (new) | `import "server-only"`; `MusicTrackRecord` = DTO + `driveFileId`, `etag`, `licenceConfirmedBy`, `licenceConfirmedAt`; pure `toTrackRecord(row)`; `libraryBytesUsed(db, scope)`; `trackById(db, scope, id)`; all through `orgQuery` | Ticket scope "org-scoped server read helpers" | No (not `src/server/http/**` or `auth*`) |
| `src/server/music/tracks.test.ts` (new) | Unit tests of `toTrackRecord` | R5 | No |
| `src/server/music/tracks.db.test.ts` (new) | DB tests of both helpers | AC 5, 7 | No |
| `src/server/music/sql-sync.test.ts` (new) | Asserts that the migration CHECK text equals `MUSIC_LIMITS`, `MUSIC_FORMATS` and `DRIVE_ID_RE.source` | AC 2 | No |

Other tests that only count `LIBRARY_ITEMS` rows or enumerate the palette may need a mechanical 78→79 / +jukebox update when `pnpm test` runs. Make those updates and list them in impl-log. Do not change any assertion other than a count or a key list.

## Data model / migration
File `db/migrations/20261208170000_music.sql`, in this order. It is one transaction (the migrator) and has no `begin`/`commit`.

0. `set local lock_timeout = '5s';`

1. `music_tracks`
```
id uuid not null default gen_random_uuid(),
org_id uuid not null,
title text not null,
artist text null,
format text not null,
duration_ms integer not null,
size_bytes bigint not null,
drive_file_id text not null,
etag text not null,
licence_confirmed_by uuid not null,      -- actor sub, no FK (like map_items.created_by)
licence_confirmed_at timestamptz not null,
uploaded_by uuid not null,               -- actor sub, no FK
uploaded_at timestamptz not null default now(),
hidden boolean not null default false,
updated_at timestamptz not null default now(),
constraint music_tracks_pkey primary key (id),
constraint music_tracks_org_id_key unique (org_id, id),
constraint music_tracks_org_drive_file_key unique (org_id, drive_file_id),
constraint music_tracks_title_check check (btrim(title) = title and char_length(title) between 1 and 100),
constraint music_tracks_artist_check check (artist is null or (btrim(artist) = artist and char_length(artist) between 1 and 100)),
constraint music_tracks_format_check check (format in ('mp3', 'mp4')),
constraint music_tracks_duration_check check (duration_ms > 0),
constraint music_tracks_size_check check (size_bytes > 0),
constraint music_tracks_drive_file_check check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
constraint music_tracks_etag_check check (etag ~ '^[0-9a-f]{64}$')
```
Index `music_tracks_org_uploaded_idx on music_tracks (org_id, uploaded_at desc, id)`: the Admin list, and it serves the size sum. No upper bounds on duration or size: OQ-152 is still open, so those stay API rules.

2. Never-deleted guard (OQ-154), modelled on `seat_sets_guard_default` (`20261208130000_seat_sets_harden.sql:19-37`):
`create function music_tracks_guard_delete() returns trigger` raises `'music tracks are hidden, never deleted'` using `errcode = '55000', constraint = 'music_tracks_never_deleted'`. Then `create trigger music_tracks_never_deleted_trg before delete on music_tracks for each row execute function music_tracks_guard_delete();`. No truncate guard, matching `seat_sets`.

3. `jukebox_playlist_entries`
```
org_id uuid not null,
room_id uuid not null,
track_id uuid not null,
position integer not null,
created_at timestamptz not null default now(),
constraint jukebox_playlist_entries_pkey primary key (org_id, room_id, track_id),
constraint jukebox_playlist_entries_org_room_position_key unique (org_id, room_id, position) deferrable initially immediate,
constraint jukebox_playlist_entries_position_check check (position between 0 and 99),
constraint jukebox_playlist_entries_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
constraint jukebox_playlist_entries_track_fkey foreign key (org_id, track_id) references music_tracks (org_id, id) on delete restrict
```
Index `jukebox_playlist_entries_org_track_idx on jukebox_playlist_entries (org_id, track_id)`, for the hide path's delete by track and the FK. The position check together with the position unique caps a room at 100 entries in the database.

4. `alter table rooms add column music_lounge boolean not null default false;` A constant default is metadata-only, so no table rewrite. No index.

5. `create or replace function map_items_seed(p_org uuid)`: the exact body of `20261207150000_map_items_chair_public.sql:8-93`, with one row added between `marker.blocked` and `partition.glass`:
`(p_org, 'jukebox', 'jukebox', 'music', 1, 1),`. Update the comment to "all 79 library rows, in LIBRARY_ITEMS order". Do not set the `origin/kind/blocks/directional/created_by` columns (library rows keep the defaults, `map_items_custom_cols_check`).

6. Backfill: copy `20261207150000_map_items_chair_public.sql:95-108` with `values ('jukebox', 'jukebox', 'music', 1, 1)`, the same `device_type_key` clash rule ("jukebox (built-in)") and the same `on conflict (org_id, builtin_key) do nothing`. Mark it with the comment `-- 2.`, because the DB test slices from `"-- 2."` like the GAME-026 test does. Only orgs with a `map_item_catalogs` row are backfilled. A second name clash raises 23505 and aborts the migration by design.

Downgrade: forward-only (R2). Rollback note in the header and README: the previous image ignores both tables, the column and the unknown `jukebox` row, so rolling the app back needs nothing. To withdraw the feature, a later migration drops the trigger and function, both tables and the column, and restores the GAME-026 seed body. A placed `jukebox` fixture blocks deleting its `map_items` row (`on delete restrict`), so placed fixtures go first.

## API contract
None. No route handlers (out of scope, SIM-154 onward).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/schema-check.mjs` › `1 later run applies music` | AC 1 |
| `scripts/schema-check.mjs` › `11 orgs seeded before SIM-042 get 79 map items` / `11 org created after the migration gets 79 ...` / `11 second member adds none` / `11 deleted map item stays deleted` (counts updated) | AC 4 |
| `scripts/schema-check.mjs` › `11 SIM-153 jukebox on pre-existing orgs (name jukebox, group music, 1x1, not hidden, custom columns null)`; `newKeys` includes `'jukebox'` so `11 SIM-042 backfill leaves existing rows unchanged` stays exact | AC 1, 4 |
| `scripts/schema-check.mjs` › `32 music tables and rooms.music_lounge exist` | AC 5 |
| `scripts/schema-check.mjs` › `32 music_tracks title '' / title 101 code points (emoji) / artist 101 / artist '' / title with outer space / format 'wav' / duration 0 / size 0 / drive id 'bad' / etag 'x' refused (23514, named constraint)` (one check each) | AC 2 |
| `scripts/schema-check.mjs` › `32 title of 100 code points (emoji) and artist NULL accepted` | AC 2 |
| `scripts/schema-check.mjs` › `32 music_tracks delete refused (55000 music_tracks_never_deleted)` | AC 2 |
| `scripts/schema-check.mjs` › `32 with the guard disabled in a rolled-back tx, deleting a track that has an entry raises 23503` | AC 3 (FK restrict backstop) |
| `scripts/schema-check.mjs` › `32 same (org, room, track) twice refused (23505 jukebox_playlist_entries_pkey)` / `32 same (org, room, position) twice refused (23505 jukebox_playlist_entries_org_room_position_key)` | AC 3 |
| `scripts/schema-check.mjs` › `32 position 100 and -1 refused (23514)` | AC 3 (100 cap) |
| `scripts/schema-check.mjs` › `32 swapping two positions in one UPDATE succeeds` and `32 two-statement swap after set constraints ... deferred succeeds` | AC 3, A4 |
| `scripts/schema-check.mjs` › `32 entry with org A room and org B track refused (23503)` and the reverse | AC 3 (R6) |
| `scripts/schema-check.mjs` › `32 room delete removes its entries` | AC 3 |
| `scripts/schema-check.mjs` › `32 duplicate drive_file_id in one org refused (23505), allowed in another org` | A9 |
| `scripts/schema-check.mjs` › `32 rooms.music_lounge is false on the stage-1 OLD room and on a new room` | AC 1 |
| `src/server/map-items/sql-sync.test.ts` › `the SIM-153 backfill row equals the jukebox LIBRARY_ITEMS row` (plus the existing latest-seed test now covering 79 rows, and the SIM-042 `later` set with `jukebox`) | AC 4 |
| `src/server/music/sql-sync.test.ts` › `music migration checks equal MUSIC_LIMITS, MUSIC_FORMATS, DRIVE_ID_RE and the playlist cap (between 0 and playlistMax - 1)` | AC 2, 3 |
| `src/server/map-items/map-items.db.test.ts` › `SIM-153: a new org gets jukebox (name jukebox, group music, 1x1, not hidden, fixture, not directional, not fixed size)` | AC 4, 6 |
| `src/server/map-items/map-items.db.test.ts` › `SIM-153 backfill adds jukebox once to an org seeded without it; a second run adds none; a name clash gets (built-in)` | AC 4 |
| `src/server/music/tracks.db.test.ts` › `libraryBytesUsed is 0 for an empty org` / `sums every track including hidden ones` / `ignores other orgs` / `returns a number above 2^31 exactly (bigint)` | AC 7 (OQ-153) |
| `src/server/music/tracks.db.test.ts` › `trackById returns the record` / `null for an unknown id` / `null for another org's track` / `returns a hidden track with hidden true` / `null for a non-canonical id without querying` | AC 7 (R6) |
| `src/server/music/tracks.test.ts` › `toTrackRecord maps snake_case, bigint string size to number, Date to ISO, null artist kept` | AC 7, R5 |
| `src/lib/map-items/library.test.ts` › `jukebox is a resizable 1 x 1 non-directional fixture in group music (SIM-153)` and the updated counts (79 rows, 55 fixtures) | AC 6 |
| `scripts/sprites/committed-atlas.test.ts` (updated counts and the new-key matcher) | AC 6 |

Domain focus: Vietnamese diacritics and code points are covered by the emoji and code-point cases (`char_length` counts code points on a UTF8 database). The null artist is covered. UTC+7 dates and pagination do not apply (no list endpoint).

## Approach
1. **Sprites (separate commit, architect risk "large diff").** Make the `keys.json` entry, add `music` to `FIXTURE_GROUPS`, and add the `music` drawer plus the `TALL` entry in `placeholders.mjs`. Run `pnpm sprites:pack --keep-atlas` and check that only the `jukebox` frame is new (the existing frame-digest fixture tests prove it). Update the count tests and regenerate the golden snapshots with `pnpm vitest run -u <file>`, checking that each snapshot diff only adds `jukebox` lines. Then `pnpm test`.
2. **Migration.** Write the file in the order above. Copy the seed body from the GAME-026 file and insert the jukebox row. Then run `pnpm test`: `sql-sync.test.ts` proves that the body equals `LIBRARY_ITEMS`.
3. **lib + server.** `src/lib/music/types.ts`, then `src/server/music/tracks.ts`:
   - `libraryBytesUsed`: `select coalesce(sum(size_bytes), 0)::text as n from music_tracks where org_id = $1`, returned as `Number(n)`. 1 GB fits exactly in a double.
   - `trackById`: return null early when `!isCanonicalUuid(id)` (`src/lib/validate/uuid.ts`). Otherwise `select ... from music_tracks where org_id = $1 and id = $2` → `toTrackRecord` or null.
   - Hidden rows are returned, and the caller decides on `track_hidden`. Both helpers take `(db, scope: OrgScope)` and go through `orgQuery` (`src/server/http/org-scope.ts:15`), like `getOrgSeason` in `src/server/org-settings/org-settings.ts:10`.
   - The DB tests use `testPool`, `assertTestDb`, `newOrg` and `addRoom` from `src/test/db/fixtures.ts`, plus a local `insertTrack(orgId, overrides)` helper.
4. **schema:check and DB tests.** Add section `32` using the existing `tx`, `refused` and `q` helpers (l.323-351) with `A`/`B` from `SEED_ORGS` and `seedRows(B)` for the B room. Update section `11`. Add the map-items DB cases.
5. **README** bullet.
6. Run all checks plus `pnpm schema:check` and `pnpm test:db` against the local compose DB.

Rules:
- R1: `src/server/music/*` imports only server and lib, and `src/lib/music` imports nothing outside lib. `pnpm check:layers`.
- R2: forward-only expand migration, no edits to applied files, rollback note.
- R3: no config.
- R6: `org_id` on both tables, composite FKs and org-leading keys, every helper query scoped by `$1 = scope.orgId`, and `music_lounge` is not used for authorization.
- R7: not touched (no handlers).
- R5: every new module and constraint has a test.

## Specialist input used
- database-optimizer:
  - Adopted: column list and named constraints; `bigint` size; the code-point title check with NFC left to the app validator; the never-deleted trigger with 55000 (seat_sets precedent), no truncate guard; composite PK; deferrable position unique; the `(org_id, track_id)` index; `music_lounge` metadata-only add; the seed redefinition plus backfill copied from GAME-026; the schema:check case list and the `newKeys` update; the stage-2 assertions; the sql-sync `later` update; AC 4 wording.
  - Changed: position range is 0..99, not 1..100 (A4).
  - Adopted from its option: etag is a sha256 hex with a format check (A1).
  - Dropped: the clash case moves from schema:check to `map-items.db.test.ts`, where the GAME-026 pattern already exists. This keeps the stage-2 fixture untouched.
  - Rejected: a separate `music.db.test.ts` name. It becomes `tracks.db.test.ts`, matching the module name.
- software-architect:
  - Adopted: registry entry, `FIXTURE_GROUPS`, not in `FIXED_SIZE_FIXTURES` (resizable) and no `SIT_RULES` entry; helpers in `src/server/music/tracks.ts` through `orgQuery`; limits and DTO in `src/lib/music/`; the music sql-sync test; `unique (org_id, drive_file_id)`; the in-database 100 cap (position check plus unique); a separate sprite commit; the hand-offs (SIM-154 per-org lock for the 1 GB race, hidden-track and `jukebox_limit` checks in later tickets).
  - Corrected: "placeholders.mjs draws a square for any registry key" is not true. `drawPlaceholder` throws for an unknown group (`scripts/sprites/placeholders.mjs:520-521`), so a `music` drawer is added.
  - Changed: position unique is `deferrable initially immediate`, not `initially deferred`, so that ordinary inserts fail at once and single-statement reorders still pass (A4).
  - Not needed: a palette group label for "music". `catalogPalette` shows the DB `group_name` as is (`src/lib/layout-editor/palette.ts:54-75`).

## Assumptions
Each is marked for Ming to confirm. None blocks: each can change in SIM-154 or by a later migration without losing data.
- **A1 ETag.** `etag` stores the lowercase SHA-256 hex of the uploaded bytes (`music_tracks_etag_check`), computed by the SIM-154 upload. The serving route sends `"<etag>"`. A rename or hide never changes the bytes, so the ETag stays valid. The alternative is an `image_version` counter like device types.
- **A2 Artist absent = NULL.** An empty string is refused by the check, and the SIM-154 validator maps `""` to null.
- **A3 Playlist PK** is composite `(org_id, room_id, track_id)` with no `id` column, like `seat_set_art`.
- **A4 Position, cap and reorder.**
  - Position is 0-based and dense (0..n-1); SIM-154 rewrites it on every edit. The database enforces only 0..99 and uniqueness, which also caps a room at 100 entries.
  - The position unique is `deferrable initially immediate`, so it is checked at the end of each statement. A reorder or a removal that renumbers is one `update ... set position = <new>` statement (for example `from unnest($ids, $positions)`). Multi-statement edits run `set constraints jukebox_playlist_entries_org_room_position_key deferred` first.
  - A deferrable unique cannot be an `on conflict` arbiter. SIM-154/155 inserts must not use `on conflict (org_id, room_id, position)`; use the PK or no conflict clause.
- **A5 Delete guard.** "Never deleted" is enforced in the database by `music_tracks_never_deleted_trg` (55000), with the track FK `on delete restrict` as a second line. A future org purge must drop or disable the trigger in its own migration (README).
- **A6 Hidden cleanup is app code.** SIM-154's hide deletes the track's playlist entries in the same transaction as `hidden = true`, with its audit rows. There is no trigger on `hidden`, because a trigger would hide the per-room edits from the audit.
- **A7 No `hidden_by` / `hidden_at` columns.** The audit log records hide and show (SYS-03).
- **A8 AC 4 wording** is "every seeded org" (one with a `map_item_catalogs` row) after the migration, plus every new org on first seed. An org without a catalog gets the jukebox through the existing seed paths. An Admin-deleted `jukebox` row stays deleted (`db/migrations/README.md:65`), as for `chair.public`.
- **A9 Drive file uniqueness.** `unique (org_id, drive_file_id)`; one Drive file backs at most one track.
- **A10 Interim placement.** After merge, an Admin can place `jukebox` from the palette before the `jukebox_limit` rule (a later layout ticket) and before any playback exists. A placed jukebox is just a blocking fixture until then, so this is harmless.
- **A11 Placeholder canvas.** `music` joins `TALL` (32x48 canvas, 16 px headroom) so the later real sprite (D45, D138) keeps the same anchor.
- **Not in this ticket:** title and artist validators in `src/lib/validate/` (they belong to SIM-154 with the upload); the 1 GB constant and the per-org upload lock (SIM-154); playback (SIM-157); `music_lounge` reads and writes (SIM-160).
- **Hotspots:**
  - SIM-150 (DONE) and SIM-152 (DONE) also edit `scripts/schema-check.mjs` and `db/migrations/README.md`, and add migrations dated 2026-12-08. Expect a rebase on those two files.
  - If another ticket adds a migration after `20261208160000` first, keep this file's timestamp newest, or renumber before the first apply. No `.sql` other than this one may redefine `map_items_seed` later without containing `jukebox`.
- Migration timestamp `20261208170000` is after the newest existing file (`20261208160000_presence_status_v2.sql`).

## Blocking questions
None.

## Split proposal
None. One cycle covers this ticket, as the orchestrator asked: the sprite addition is about 30 hand-written lines plus the regenerated atlas and snapshots, so the ticket stays size M.

The estimated diff is about 750 hand-written lines, over the ~400 guide. Most of it is required by AC 5 and is mechanical:
- the 79-row seed body copied from GAME-026
- the schema:check section `32`
- the DB tests

If the reviewer or Ming wants a smaller PR, the clean cut is:
- (a) SIM-153: the jukebox registry key, placeholder art, the seed redefinition, the backfill and `rooms.music_lounge`
- (b) SIM-153.1: `music_tracks`, `jukebox_playlist_entries`, the guard trigger, `src/lib/music`, `src/server/music` and section `32`

Each slice is green on its own.
