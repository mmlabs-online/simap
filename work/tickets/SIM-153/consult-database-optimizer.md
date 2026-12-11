# Consult — database-optimizer — SIM-153

### Findings

1. **Seeding pattern (chair.public, GAME-026, `20261207150000_map_items_chair_public.sql`).** It does two things in one file:
   - It redefines `map_items_seed(p_org)` with the full row list (same signature, `create or replace`). The members insert trigger, `seat_sets_seed` and the layout save all call it by name, so new orgs pick up the new body.
   - It runs a one-off `insert ... select from map_item_catalogs c cross join (values (...)) on conflict (org_id, builtin_key) do nothing`. If another row already has the same `device_type_key(name)`, the new name becomes `"<name> (built-in)"`. The conflict target is the PK only, so a second clash raises 23505 and aborts the migration.
   - `map_items` PK is `(org_id, builtin_key)`, so "exactly one jukebox per org" is guaranteed at most one by the PK. Only orgs that have a `map_item_catalogs` row get the backfill. Orgs without one get the full seed when their first member is inserted, or via the layout-save safety net. An Admin-deleted row stays deleted by design (README line 65), so the acceptance criterion should read "every seeded org".
   - Library rows must keep `origin='library'` and `kind/blocks/directional/created_by` NULL (`map_items_custom_cols_check`). Do not set "blocking, not directional" in the seed. Those flags come from code, not from columns.

2. **Hidden code dependency that the ticket does not list.** `LIBRARY_ITEMS` (`src/lib/map-items/library.ts`) is built from the sprite registry (`PLACEABLE_ENTRIES`) and `FIXTURE_GROUPS` (`@/lib/validate/layout`).
   - `src/server/map-items/sql-sync.test.ts` asserts that the newest `map_items_seed` body equals `LIBRARY_ITEMS` exactly (same order, same name, group, w and h).
   - It also asserts that each backfill file's rows equal the matching `LIBRARY_ITEMS` rows.
   - Without a `jukebox` registry entry (group `music`, 1×1, blocks, not directional) and `music` in `FIXTURE_GROUPS`, the library does not contain the key. The seed would then fail the sync test, the editor palette would never show it, and `layout_fixtures.sprite_key` could never be placed.
   - Placeholder art follows the chair.public fallback path (`art-fallback.ts`, `keys.json`, `sprites:pack`, D45/D138).
   - Library order is sorted by group, then key. `jukebox` goes between `marker.blocked` and `partition.glass` in the seed values list.
   - The registry entry, `FIXTURE_GROUPS` and the tests that enumerate the library (palette.test, snapshots, `place-tool` and `library.test`) are not in the ticket scope. Either add them to the plan or split them into a sibling ticket. SIM-153 cannot pass `sql-sync.test.ts` without them.

3. **Conventions to follow** (README, `schema-check.mjs` generic checks at ~lines 259–276):
   - Every table has `org_id not null`.
   - Every FK is `(org_id, x) references t (org_id, id)`.
   - Every unique key and index except the `id` PK starts with `org_id`.
   - Constraints are named `<table>_<cols>_key|_fkey|_check`.
   - Enums are `text` plus a check.
   - Actor columns are uuid with no FK (like `map_items.created_by`).
   - Each migration file opens with `set local lock_timeout = '5s';`, has no `begin/commit` and no `create index concurrently`, and runs in one transaction.
   - The checks are null-safe.
   - `rooms` already has `unique (org_id, id)`, so it is a valid FK target. The wardrobe table is the model for a new table (`unique (org_id, id)`, named checks, Drive id check).

### Recommendations

**File:** `db/migrations/20261208170000_music.sql` (any timestamp after `20261208160000`). Header comment: SIM-153, PRE-13/14/15, D173, expand-only, rollback note (previous image ignores the tables and column).

**Table `music_tracks`**
- `id uuid pk default gen_random_uuid()`, `org_id uuid not null`.
- `title text not null`, `artist text null`.
- `format text not null`, `duration_ms integer not null`, `size_bytes bigint not null` (bigint so that sums stay safe).
- `drive_file_id text not null`: use the `DRIVE_ID_RE` regex from `map_items_art_image_check` (`^[A-Za-z0-9_-]{10,200}$`). The sql-sync test pattern can assert it matches `DRIVE_ID_RE.source`.
- `etag text not null`: a content hash or version token; see Open questions.
- `licence_confirmed_by uuid not null`, `licence_confirmed_at timestamptz not null`.
- `uploaded_by uuid not null`, `uploaded_at timestamptz not null default now()`.
- `hidden boolean not null default false`, `updated_at timestamptz not null default now()`.
- Constraints:
  - `music_tracks_pkey (id)`.
  - `music_tracks_org_id_key unique (org_id, id)` (FK target).
  - `music_tracks_title_check check (btrim(title) = title and char_length(title) between 1 and 100)`. PG `char_length` counts code points on a UTF8 database. NFC stays in the app validator in `src/lib/validate/`. You could add `is_normalized(title, NFC)` on PG13+, but only if the test database encoding is guaranteed to be UTF8.
  - `music_tracks_artist_check check (artist is null or (btrim(artist) = artist and char_length(artist) between 1 and 100))`. An empty artist should be NULL.
  - `music_tracks_format_check check (format in ('mp3','mp4'))`.
  - `music_tracks_duration_check check (duration_ms > 0)`.
  - `music_tracks_size_check check (size_bytes > 0)`.
  - Optional upper bounds mirroring OQ-152 (10 MB per file, 10 minutes): leave them to the API. They are "PM default, still open", so a hard DB cap would force a migration if Ming changes them.
- Indexes:
  - `music_tracks_org_uploaded_idx (org_id, uploaded_at desc, id)` for the Admin list. It also serves the used-size sum, because an org's library is small.
  - A partial `where not hidden` index is not needed at this scale.
- **Never deleted (OQ-154).** Add a `before delete` row trigger that raises `55000` with a constraint name such as `music_tracks_never_deleted`, like the `seat_sets_guard_default` precedent (SIM-121).
  - Note it in the README: a future org purge must drop or disable it in its own migration.
  - Skip a truncate guard; `seat_sets` has none.
  - The playlist FK to tracks is `on delete restrict` as a second line of defence.

**Table `jukebox_playlist_entries`**
- `org_id`, `room_id`, `track_id`, `position integer not null`, `created_at timestamptz default now()`.
- PK `(org_id, room_id, track_id)`. This is unique per spec and needs no `id`, like the `seat_set_art` composite PK. If you want a uniform `id uuid` plus `unique (org_id, id)` instead, add `unique (org_id, room_id, track_id)` explicitly.
- `unique (org_id, room_id, position)`. Declare it `deferrable initially immediate` as a table constraint, not a bare index. A reorder that updates positions in place would otherwise hit 23505 mid-statement. The service runs `set constraints jukebox_playlist_entries_org_room_position_key deferred` in its txn, or rewrites the list by delete and insert. Say which in the plan, because SIM-154 depends on it.
- `check (position between 1 and 100)` or 0..99. This bounds the 100-entry cap per position. The count cap itself is app logic under the room row lock, or a trigger. Prefer the app, as with chat.
- FKs, all named:
  - `jukebox_playlist_entries_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade`.
  - `jukebox_playlist_entries_track_fkey foreign key (org_id, track_id) references music_tracks (org_id, id) on delete restrict`.
  - The track FK has no cascade, because tracks are never deleted. Hiding deletes the entries in the same transaction, in app code.
- Index `jukebox_playlist_entries_org_track_idx (org_id, track_id)`. The hide path deletes by track, and the PK does not lead with track. The FK-index rule also requires it.
- The room cascade is covered because `rooms` is deleted through `delete from rooms` (a schema-check case exists at line 1585).

**`rooms.music_lounge`**
- `alter table rooms add column music_lounge boolean not null default false;` A constant default is metadata-only on PG 11+.
- No index. The lounge list is tiny and room-scoped.
- No check against `disabled_at`, because the spec handles that in code.
- Safe for the previous image: it lists columns explicitly. Grep for `select * from rooms` and `returning *` in `src/server` before relying on that.

**Seed**
1. `create or replace function map_items_seed` with the chair_public body plus `(p_org, 'jukebox', 'jukebox', 'music', 1, 1)`. Position it so it equals the `LIBRARY_ITEMS` order.
2. Copy the `insert ... select ... cross join (values ('jukebox','jukebox','music',1,1))` backfill block, with the same `device_type_key` clash suffix.
3. No trigger changes are needed.

**Server helpers** (`src/server/music/*.ts`, each file starting with `import "server-only"`)
- Take the pool or client plus `orgId` explicitly, and filter every query with `where org_id = $1`.
- `libraryUsedBytes(db, orgId)`: `select coalesce(sum(size_bytes),0) from music_tracks where org_id=$1`. Include hidden rows (OQ-153). pg returns bigint as a string, so convert with `Number` (1 GB is safe).
- `getTrackById(db, orgId, id)`: returns the row including hidden ones, or null. A cross-org id returns null, which the route maps to 404. The caller decides on `track_hidden`.
- Keep row-to-DTO mapping in a pure function so it can be unit tested without a DB (R5).
- Layers: server code imports only server and lib (R1). `pnpm check:layers` enforces this.

**Docs:** add a README entry in the style of the wardrobe and chair-public entries (tables, constraints, the seed, "never deleted" trigger, the deferrable position key, rollback note).

**`schema:check`** (`scripts/schema-check.mjs`). The generic checks "2 every table has org_id", "FK includes org_id" and "unique/index starts with org_id" pick up the new tables automatically. Add the following named cases:
- Table and column existence.
- `music_tracks` check violations, each expected to fail with 23514: title '' and title of 101 code points (use an emoji to prove code points rather than bytes), artist of 101, format 'wav', duration 0, size 0.
- Boundary passes: title of 100 code points, artist NULL.
- Deleting a `music_tracks` row raises 55000.
- Deleting a track that has an entry also fails.
- Entry duplicates: same (org, room, track) and same (org, room, position) both raise 23505.
- Swapping two positions inside a deferred txn succeeds.
- Cross-org: an entry with org A's room and org B's track raises 23503, and so does the reverse.
- Deleting a room removes its entries.
- Stage-2 backfill (existing orgs, around lines 1005–1060): add `'jukebox'` to `newKeys` so the "leaves existing rows unchanged" check excludes it. Assert `jukebox` exists on the stage-2 org with name 'jukebox', group 'music', 1×1, not hidden, and null custom columns.
- A fresh org seeded by member insert has exactly one `jukebox` row.
- The clash case: an Admin-renamed row called "Jukebox" makes the new row "jukebox (built-in)".
- `rooms.music_lounge` is false on the pre-existing OLD room (stage 1).
- Re-running `map_items_seed` adds no second row.

**`test:db`**
- New `src/server/music/music.db.test.ts` covering `libraryUsedBytes` (includes hidden, ignores other orgs, 0 for an empty org) and `getTrackById` (hit, miss, cross-org null).
- Seed assertion for a new org (member insert).
- Update `sql-sync.test.ts`: add `backfill153` and a "jukebox backfill row equals the library row" case. Add `jukebox` to the `later` exclusion set in the SIM-042 test, so the first-seed and later-key assumptions still hold.
- Also check `layout.db.test.ts` for any assertion on the total number of seeded rows (`map_items` count).

### Risks
- **High path.** The migration needs Ming's plan approval.
- **Scope gap (finding 2).** Without the registry and `FIXTURE_GROUPS` change, `sql-sync.test.ts` fails. If it is split off, the seed migration cannot ship alone with green checks (R5).
- **Seed function drift.** The full 79-row body must be copied exactly. An error silently changes new orgs' catalogs. The sync test catches name, group and size, but not the legacy "78 rows" comment. Update that comment.
- **Name clash.** The `device_type_key` collision on "jukebox" is only partially handled: a second clash aborts the migration (intentional, as with chair.public). Check the production data before release.
- **Deferrable position unique.** Deferrable unique constraints cannot be `on conflict` targets. SIM-154/155 inserts must not use `on conflict (org_id, room_id, position)`. Use the track unique or no conflict clause.
- **Delete-guard trigger.** It blocks a future org purge until it is dropped (documented).
- **Old image.** Safe: it ignores the tables and the column, and it ignores unknown library keys. A room delete from the old image cascades through the new FK, which is fine.
- **Orgs without a catalog row** get the jukebox only on first seeding. That is the existing behaviour for chair.public.

### Open questions
1. What is `etag`? Use a SHA-256 of the bytes, or a version counter like `image_version`? Rename and hide do not change the bytes. Recommend a sha256 hex `text` with a format check, plus the app computing a weak ETag from it.
2. Artist: NULL or '' when absent? Recommend NULL.
3. Playlist PK: composite `(org_id, room_id, track_id)` or `id uuid` plus unique? Recommend composite.
4. Position base (0 or 1) and the reorder strategy (deferred constraint vs delete and reinsert).
5. Should hidden-track cleanup of playlist entries have a DB backstop (a trigger on `music_tracks.hidden`)? Recommend app-only in the same transaction. A trigger would hide the audited per-room edits.
6. Do hidden/shown actors and times need columns (`hidden_by`, `hidden_at`)? The spec only requires audit rows, so keep them out.
7. Who owns the sprite registry, `FIXTURE_GROUPS` and placeholder art for `jukebox` (finding 2): this ticket or a sibling?
8. Should "exactly one jukebox row per org" in the acceptance criterion be restricted to orgs with a catalog? A deleted library row stays deleted.

Files read: ticket.md, db/migrations (chair_public, map_items_custom, wardrobe_items, map_items, init), db/migrations/README.md, src/lib/map-items/library.ts, src/server/map-items/sql-sync.test.ts, scripts/schema-check.mjs, spec rows 136/143/157–159, 747–750, 1692–1730.
