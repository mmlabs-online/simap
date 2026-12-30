# Database migrations

Plain SQL applied by `node db/migrate.js` (`pnpm migrate` locally; the one-shot `migrate` container in production).
The app never migrates.

- File name: `YYYYMMDDHHMMSS_snake_case.sql`. Any other `.sql` name is a configuration error.
- Forward-only, no down files. Never edit an applied migration (its checksum is recorded); add a new file.
- Each file runs in its own transaction. Do not write `begin`/`commit`, `create index concurrently`,
  `create extension`, `grant` or `create role`. The runner refuses a file with a transaction-control statement before
  it connects. `create extension`, `grant` and `create role` are Ming's steps on the shared server, not migrations.
- Expand then contract: every prefix of the sequence must work with the previous app image, so a rollback to an older
  image stays safe. Add columns/tables first, remove them in a later release. Rollback = previous image, fix forward,
  or restore the pre-release backup.
- In `do $$ ... $$` blocks close with `end $$;`, never a bare `end;`; `end if;` is fine.
- R6: every org table has `org_id NOT NULL`, and every unique key and foreign key includes `org_id`.
- The migrator holds a session advisory lock: run it over a direct connection, never through a transaction-mode pooler.

## Schema (v1)

`20261120150000_init.sql` creates every v1 table (spec section 4): `groups`, `projects`, `members`, `rooms`, `seats`,
`devices`, `seat_requests`, `layout_fixtures`, `invitations`, `audit_log`.

- Org rule: every table has `org_id uuid not null` (the Identity org; no FK, orgs live in Identity). Every FK target has
  `unique (org_id, id)` and every FK is `foreign key (org_id, x) references t (org_id, id)`, so a reference never
  crosses orgs. Every unique key and index except the `id` primary key starts with `org_id`. `pnpm schema:check` verifies
  this from the catalogue.
- Ids are `uuid default gen_random_uuid()` (PostgreSQL 13+). Enums are `text` plus a named check. Constraints and
  indexes have explicit names (`<table>_<cols>_key|_fkey|_check|_idx`) so services can map errors.
- Delete rules: group, project and occupant references are NO ACTION (the service clears them in the same
  transaction, D34); seats to rooms and devices to seats and owners are RESTRICT; `seat_requests` to seats and
  `layout_fixtures` to rooms are CASCADE.
- No stored seat status (derived). `rooms.seat_counter` only grows (D30).
- Invariant 3 (a primary device is owned by the seat occupant) is a deferred constraint trigger on `devices` and
  `seats`: it raises at COMMIT with SQLSTATE `23514`, constraint `devices_primary_owner_is_occupant`. A service that
  changes the occupant must demote the old primary in the same transaction (invariant 8). Services map this error.
- `audit_log` is append-only (update, delete and truncate raise `55000`).
- `members.profile_confirmed_at` (SIM-007, `20261120190000_members_profile_confirmed_at.sql`): null = profile not
  confirmed yet; set once by the member's first `PATCH /api/me`, never reset.
- Tile layout (SIM-015.1, `20261122120000_room_tile_layout.sql`): `rooms.grid_w/grid_h` (both null = no saved layout),
  `rooms.floor_zones` (jsonb array), `rooms.layout_version`; `seats` and `layout_fixtures` get `tile_x`, `tile_y`,
  `tile_rotation`, `sprite_key` (all four null or all four set). `layout_fixtures.kind` is nullable: a tile-placed
  fixture stores `kind = null` and is identified by `sprite_key`; legacy rows keep `kind` and have no tile placement.
  The old free-form columns stay until a later contract migration. Bounds and overlap are checked in `src/lib`.
- Device types (SIM-036.2, `20261124160000_device_types.sql`): `device_types` is the per-org catalog (name, desk slot,
  optional Drive image id and `image_version`). The name is unique per org through `device_type_key()` (ASCII
  whitespace collapsed, Vietnamese capitals lowered by a map, `lower()`; diacritics kept), which is also how
  `devices.type` matches a type (no FK, D61). `device_type_catalogs` marks an org whose catalog was seeded (PC, Laptop,
  Monitor, IP phone, Other): an insert trigger on `members` seeds an org once, so a deleted seed type stays deleted.
- Device type sprite (SIM-039.7, `20261125230000_device_type_sprite.sql`, D66): `device_types.sprite_key` is a nullable
  sprite family base (e.g. `device.laptop`; null = the slot's built-in sprite), no FK. The families allowed are checked in
  `src/lib`; the constraint only keeps the key format.
- Device lifecycle (SIM-037.1, `20261125120000_device_lifecycle.sql`, D63): `devices.owner_id` is nullable (null = org
  inventory). New nullable columns `serial` (unique per org when set), `manufacturer`, `brand`, `holding_note`,
  `holding_expires_on` (a `date`). Invariant 5 is the immediate check `devices_unowned_not_placed_check` (unowned =>
  no seat), plus `devices_unowned_no_holding_check`. The invariant 3 trigger is deferred, so returning a device to the
  org inventory must clear owner, seat and holding data in one UPDATE. `device_handoffs` (transfer / return /
  extension; at most one pending per device) cascades from `devices`; the service refuses a device delete while one is
  pending.
  Rollback note: the migration is forward-only. Rolling the app back to the previous image after unowned devices
  exist is unsafe, because the old code assumes every device has an owner; return or delete the org-inventory
  devices first (or restore from backup). Re-adding `owner_id not null` needs that cleanup first.
- Map items (SIM-039.1, D66/D67): `map_items` is the per-org catalog of library items, keyed by `(org_id, builtin_key)`
  (the base sprite key). The name is unique per org through `device_type_key()`; size is `w` x `h` (1-4); art is
  per direction (`art_n/e/s/w_sprite`, `_drive_file_id`, `_image_version`). `map_item_catalogs` is the seed-once marker;
  `map_items_seed(org)` and the `members` insert trigger fill an org once (a deleted row stays deleted), and the layout
  save calls it as a safety net. `layout_fixtures.sprite_key` and `seats.sprite_key` reference `map_items` with
  `on delete restrict`, so items are never deleted while placed and saved layouts follow renames and image changes.
  Floors stay keys inside `rooms.floor_zones` (jsonb, no FK). The migration first removes placements the layout read
  already drops (an undrawable fixture is deleted, an undrawable seat goes back to unplaced), so no room changes.
  SIM-042 (D73) redefines `map_items_seed` with the six new built-in keys and backfills them for orgs already seeded
  (a name clash gets a " (built-in)" suffix); new built-in keys are permanent once released.
- Member photo (SIM-046, D71): `members.photo_drive_file_id` (nullable, same id format check as the device type image,
  `members_photo_check`) and `photo_version` (integer, default 0, bumped on every set and remove, used in the ETag).
  No FK and no index. The Drive file is deleted after commit (best effort; orphans are logged as `drive_orphan`). The
  MIME type is taken from the bytes on every read, not stored. The previous image never touches the columns.
- Pixel look (SIM-047, `20261126140000_members_pixel_look.sql`, POR-06): `members.pixel_look` is a nullable jsonb;
  null = the look derived from the member id (what the map drew before). Otherwise exactly `{skin, hair, style, shirt}`,
  integers indexing the ramps in `src/lib/sprites/avatar.ts` (skin 0-3, hair colour 0-5, hair style 1-3, shirt 0-6),
  checked by `members_pixel_look_check`. The ramps are append-only; widening one needs a migration that replaces the
  check.
- Presence (SIM-058, `20261126150000_presence.sql`, D77-D82): new table `presence`, one row per member per UTC+7 work
  date (`presence_org_member_date_key`). `seat_id` cascades on seat delete (a room delete removes its seats), so
  presence rows vanish with the seat; the member FK has no cascade (members are never deleted). `source` allows `self` /
  `provider`, `checked_out_by` allows `self` / `provider` / `day_end` / `system`; SIM-058 writes only `self` and
  `system`. Forward-only; rolling back to the previous image is safe (it ignores the table), but while it runs its
  `releaseSeat` / `deactivateMember` do not end presence, and the read guard (seat occupant must still be the member)
  hides such rows.
- Room chat (SIM-081, `20261201120000_room_chat.sql`, PRE-08, D92): new tables `chat_message` and `chat_read`, plus
  sequence `chat_message_del_seq`. Message ids are `bigint generated always as identity` (an exception to the uuid
  rule: the after/before cursors need ids ordered by creation; the server serialises chat writes per room). Both room
  FKs cascade (deleting a room removes its messages and read states); the member FKs do not. A deleted message keeps
  its row with `body = ''` (`chat_message_body_check`, `chat_message_deleted_check`). `chat_read.last_read_id` is a
  plain value, not a FK. Messages are kept 7 days: reads filter by `created_at`, each POST deletes up to 500 of the
  room's expired rows. Forward-only; the previous image ignores the tables.
- Chat mentions (SIM-101, `20261202150000_chat_mentions.sql`, PRE-08, D106): new table `chat_message_mention` (one row
  per mention: `member_id` plus the code-point range `[start_cp, end_cp)` in the stored body) and a new unique
  constraint `chat_message_org_id_key (org_id, id)` on `chat_message` as the org-scoped FK target. The message FK
  cascades (room delete, the 7-day cleanup and any message delete remove the rows); the member FK does not (members
  are never deleted). `chat_message_mention_range_check` bounds the range. Unsend deletes the rows in the same
  transaction. Forward-only; the previous image ignores the table and the constraint. While it runs, its unsend does
  not delete mention rows; harmless, because the DTO returns no mentions for a deleted message.
- Push subscriptions (SIM-102.1, `20261202160000_push_subscriptions.sql`, PRE-08, D105/D106): new table
  `push_subscriptions` (one row per member browser: endpoint, `p256dh`, `auth`, optional `user_agent`,
  `last_success_at`). The endpoint key `push_subscriptions_endpoint_key` is global (exception to the org-leading key
  convention): an endpoint belongs to one browser, so a subscribe from another member or org moves the row. The member
  FK `(org_id, member_id)` does not cascade (members are never deleted); rows are deleted by service code on
  deactivation, on sync leave, on a 404/410 from the push service and on unsubscribe. Forward-only; the previous image
  ignores the table.
- Dev seed: `pnpm seed:dev` loads fake data (fixed UUIDs, `@simap.example` emails, invented names) into a local
  database only; it refuses non-local hosts and `NODE_ENV=production`. Never put real data in the seed.
- Room disable (SIM-087, `20261201150000_room_disable.sql`, ROO-03, D96): `rooms.disabled_at` and `rooms.disabled_by`
  (actor `sub`), both null or both set (`rooms_disabled_pair_check`). Three immediate constraint triggers back the
  rule "a disabled room has no occupant and no placed device": `seats_occupant_room_enabled`,
  `devices_seat_room_enabled` (both raise 23514 on a write into a disabled room) and `rooms_disabled_empty` (raised when
  a room that still has occupants or placed devices is marked disabled). Releases and unplacements are never refused.
  Forward-only. Rollback note: the previous image ignores the columns, so it shows disabled rooms to Users again, and a
  write into a disabled room gets a 500 from the trigger (never a silent occupant). Re-enable every disabled room
  before rolling the app back.
- Seat sets (SIM-104, `20261203120000_seat_sets.sql`, LAY-07 phase 2, D107): table `seat_sets` (org, name unique
  case- and space-insensitive via `device_type_key`, mode `desk_chair`/`desk`/`chair`, `desk_key`/`chair_key` with
  org-scoped FKs to `map_items`, `hidden`, `is_default`). `seat_sets_keys_check` requires the keys the mode needs and
  none other; one default per org (`seat_sets_org_default_key`), a default cannot be hidden. `seats.seat_set_id`
  (nullable, FK `(org_id, seat_set_id)`, no NOT NULL yet: contract later). `seat_sets_seed(org)` wraps
  `map_items_seed` and inserts "Standard" (`desk.single` + `chair.office`); do not redefine `map_items_seed` for seat
  sets. A `members` after-insert trigger seeds new orgs; a `seats` before-insert trigger fills a null `seat_set_id`
  with the org's default (lookup only, an explicit set is kept). The backfill seeds every org with a catalog, member or
  seat and points existing seats at Standard. The desk group / 2x1 and chair group / 1x1 rules are app code (SIM-106),
  not in the DB. Forward-only. Rollback note: the previous image ignores the table and column; its seat and member
  inserts still get Standard through the triggers.
- Notifications (SIM-093, `20261203150000_notifications.sql`, NTF-01, D118, D125): new table `notifications` (one row
  per event per recipient: kind, entity type and id, small `payload`, `read_at`, `created_at`), two indexes (newest
  first per member; partial unread). The kind check already lists the device and work kinds of SIM-093.3 so that ticket
  needs no migration. `member_id` and `entity_id` have no FK on purpose: an FK check would take KEY SHARE on the
  recipient's `members` row while the writer holds room/seat/request locks, which deadlocks against
  `deactivateMember` (it holds that row FOR UPDATE first). Members are never deleted and the writer joins recipients
  through `members` of the same org. Rows are deleted by service code after 30 days (on write), no cron. Forward-only.
  Rollback note: the previous image ignores the table; if the feature is withdrawn, a later migration drops it.
- Member tier snapshot (SIM-093.6, `20261203180000_members_tier.sql`, D127): `members.tier` nullable
  `user`/`manager`/`admin` (`members_tier_check`). Only chooses Manager+ notification recipients; never authorizes.
  No backfill. Forward-only. Rollback note: the previous image ignores the column.
- Seat set art (SIM-111, `20261203200000_seat_set_art.sql`, LAY-07 phase 2, D107 (2)): new table `seat_set_art`, one row
  per seat set, role (`desk`/`chair`) and direction (`n`/`e`/`s`/`w`) that has or had a custom image (Drive file id,
  `image_version`). Primary key `(org_id, seat_set_id, role, dir)`; check constraints on role, dir, file id (same
  pattern as the map item images) and version; FK `(org_id, seat_set_id)` to `seat_sets (org_id, id)` `on delete
  restrict` (sets are never deleted). The FK takes `FOR KEY SHARE` on the set row; the art writer already holds `FOR SHARE`
  on it, so there is no new lock order. A removal keeps the row (file id null, version bumped) so an ETag is never
  reused for different bytes. Forward-only, expand-only. Rollback note: the previous image ignores the table; if the
  feature is withdrawn, a later migration drops it (the Drive files become orphans, as with map item images).
- Notification kind device_import_assigned (SIM-126.1, `20261204090000_notification_device_import.sql`, DEV-13, D128,
  NTF-01): `notifications_kind_check` re-created with the 11 previous kinds plus `device_import_assigned`. Forward-only,
  expand-only. Rollback note: the previous image never writes the kind and shows unknown kinds as generic text with no
  link; if the feature is withdrawn, a later migration narrows the check after deleting those rows.
- Notification kind chat_mention (SIM-130, `20261204120000_notification_chat_mention.sql`, NTF-01, PRE-08, D132):
  `notifications_kind_check` re-created with the 12 previous kinds plus `chat_mention`, and
  `notifications_entity_type_check` with `room` added (the entity is the room; the chat message id is bigint and goes
  in the payload). No new column, no data change, no new index. Forward-only, expand-only. Rollback note: the previous
  image never writes the kind; it shows an unknown kind as "You have a new notification." with no link. If the feature
  is withdrawn, a later migration deletes the `chat_mention` rows and narrows both checks.
- Character options (GAME-013, `20261204180000_character_options.sql`, VIS-06, VIS-03, D136, D143): new tables
  `character_option_catalogs` (seed-once marker per org), `character_colours` (four lists by `kind`: skin, hair, shirt,
  pants = "pants and shoes"; `builtin_key` for seeded rows; name unique per list via `device_type_key`; lowercase
  `#rrggbb`; `hidden`, non-unique `sort`) and `character_hair_styles` (`style_key` = art id, `style_key >= 1`), plus
  the nullable `members.pixel_look_v2` (jsonb, object check only; keys are validated by the API). `pixel_look` and its
  check are untouched until GAME-020.1. `character_options_seed(org)` seeds today's ramps (skin 4, hair 6, shirt 7), a starter pants list
  (6) and hair styles 1-7, all visible; a `members` after-insert trigger seeds new orgs and the backfill seeds every org
  found in the union of the org tables. The 409 `last_option` rule is app code (GAME-014). Forward-only. Rollback note:
  the previous image ignores the tables and column; its member inserts still get the seed through the trigger.
- Pixel look copy (GAME-020, `20261205090000_members_pixel_look_copy.sql`, VIS-06, D143): copies every index look
  (`members.pixel_look`) into `pixel_look_v2` as refs to the org's seeded rows, only where `pixel_look_v2` is null (a
  stored v2 wins), with no `updated_at` or audit change. `pixel_look` and `members_pixel_look_check` are untouched, so
  the previous image (pre-track or GAME-018) keeps working. New table `members_pixel_look_copy` (org_id, member_id, the
  index look, v2 before and after) records each copied row; no FK on purpose, the app never reads it. Any row left
  unconverted raises and rolls the whole file back. The app no longer reads or writes `pixel_look` (legacy
  `/api/me/pixel-look` removed). GAME-020.1 drops the column in a later release, after Ming confirms this release is
  live. Rollback note: the previous image works as is; to undo the copy, restore `pixel_look_v2` from
  `pixel_look_v2_before` (statement in the file header).
- Org settings (SIM-136, SHL-04, D146): new table `org_settings` (one row per org: `org_id` primary key, no FK because
  orgs live in Identity; `season` text null, format check only, the key is checked against the season list in
  `src/lib/season.ts` at the API so a new season needs no migration; `updated_at`; `updated_by` actor uuid, no FK). No
  row, null or an unlisted key = no season. Expand-only: the previous image never reads the table. Rollback note: no
  downgrade; the previous image ignores the table; if the feature is withdrawn, a later migration drops it.
- Org settings effects (SIM-141, SHL-06, D153): `org_settings.effects text[] not null default '{}'` plus
  `org_settings_effects_check` (format only: at most 8 elements, no NULL element, each key like `season`; the keys are
  checked against the season list in `src/lib/season.ts` at the API, so a season reusing an effect kind needs no
  migration). No backfill: existing orgs have no effects until an Admin turns them on (OQ-128). Expand-only: the
  previous image never reads or writes the column. Rollback note: no downgrade; if the feature is withdrawn, a later
  migration drops the column after that release is live.
- Org AI settings (SIM-119.1, LAY-08, D111, D117, `20261211160000_org_ai_settings.sql`): new table `org_ai_settings`
  (one row per org: `org_id` primary key, no FK because orgs live in Identity; `provider` `anthropic` | `gemini`;
  `model`; `key_ciphertext` bytea = AES-256-GCM ciphertext with the 16-byte tag appended; `key_iv` 12 bytes;
  `key_version` = the keyring entry id; `key_last4`; `updated_by` actor uuid, no FK; `updated_at`). The AAD is the
  lower-case `org_id`. Expand-only: the previous image never reads the table. Rollback note: no downgrade; the
  previous image ignores the table; if the feature is withdrawn, a later migration drops it.
- Map items custom rows (SIM-140.3, D151): `map_items` gains `origin` (`library` | `custom`, not null default
  `'library'`), `kind` (`furniture` | `wall` | `floor` = the draw layer), `blocks`, `directional` (all null for library
  rows, required for custom rows) and `created_by` (actor uuid, no FK); `map_item_catalogs.custom_seq` (not null default
  0) is the per-org never-reused `custom.<n>` counter. Named, null-safe checks: `map_items_origin_check`,
  `map_items_custom_key_check` (a custom row has a `custom.<n>` key and no other row may use the `custom.` prefix),
  `map_items_custom_cols_check`, `map_items_custom_floor_check` (a custom floor is 1x1, non-blocking, non-directional),
  `map_item_catalogs_custom_seq_check`. `map_items_seed` is not redefined; no library key may start with `custom.`.
  A future library-key backfill must handle a name clash with an Admin-created name (`map_items_org_name_key`).
  Expand-only: the previous image's six-column inserts and updates keep working. Rollback note: no downgrade; rolling
  back past this release once SIM-140.4 has created rows is unsafe (the old editor's save drops custom fixtures).
- Seat sets hardening (SIM-121, `20261208130000_seat_sets_harden.sql`, LAY-07 phase 2, D107): the trigger
  `seat_sets_guard_default_trg` refuses deleting the default set, setting its `is_default` to false and moving it to
  another org (SQLSTATE `55000`, constraint name `seat_sets_default_kept`); name, hidden and the other columns stay
  editable and non-default sets can still be deleted. No truncate guard. `seat_sets_seed` (same signature) now inserts
  Standard only when the org has no default, with the partial default index as the explicit conflict target: two
  concurrent first members end with one row, and a clash on `seat_sets_org_name_key` (a non-default "Standard" and no
  default) raises 23505 and fails the member insert that fired the seed instead of being swallowed. "Had a default"
  equals "has a default" because the guard makes a default undeletable, so no marker column is needed. A pre-check
  fails the migration (55000, message starts `SIM-121:`, one transaction, nothing changed) if any org has members or
  seat sets but no default; fix that data first. A future org purge that must delete a default drops or disables the
  trigger in its own migration. Expand-only: the previous image never deletes or un-defaults a set and only calls the
  seed through the members trigger. Rollback note: forward-only, so a new migration runs `drop trigger
  seat_sets_guard_default_trg on seat_sets; drop function seat_sets_guard_default();` and restores the old seed body
  (`values (...) on conflict do nothing`, see `20261203120000_seat_sets.sql`); rolling the app back needs nothing.
- Seat sets seed lock (SIM-150, `20261208140000_seat_sets_seed_lock.sql`): fixes the SIM-121 note above, which said
  concurrent first members are safe. Without a lock, two concurrent seeds of one org that already had a map item
  catalog but no default could both pass the `not exists` check, and the loser failed with 23505 on
  `seat_sets_org_name_key` (reproduced before the migration by `seat-sets.db.test.ts › seat sets concurrency (db) ›
  concurrent seeds in an org with a catalog and no default end with one default (20 rounds)`). The first members of a
  brand-new org were already serialized by `members_seed_map_items_trg` (the `map_item_catalogs` insert waits on the
  first transaction), and the tests `two first members of a new org on separate clients both succeed with one default
  (deterministic barrier)` and `parallel first members of fresh orgs never fail (20 rounds, Promise.all)` passed
  before the migration too. The seed now takes `pg_advisory_xact_lock(hashtext('seat_sets_seed'),
  hashtext(org))` first, so correctness no longer depends on the trigger order. The key is per org, so other orgs
  never wait. The lock is transaction-scoped and held until the member insert commits, so a long transaction that
  creates many members of one org serializes other member inserts of that org. It holds under READ COMMITTED only
  (the app never raises the isolation level). Expand-only: same signature, no table change, the previous image keeps
  working. Rollback note: forward-only, so a new migration restores the SIM-121 body without the lock line; rolling
  the app back needs nothing.
- Music (SIM-153, `20261208170000_music.sql`; PRE-13, PRE-14, PRE-15, D173, D174, OQ-154): `music_tracks` (org library;
  title 1-100 code points, artist null or 1-100, format `mp3`/`mp4`, duration and size > 0, `drive_file_id` unique per
  org, `etag` a lowercase SHA-256 hex, `size_bytes` bigint) and `jukebox_playlist_entries` (primary key `(org_id,
  room_id, track_id)`, `position` 0..99 and unique per room, which caps a playlist at 100; composite FKs with `org_id`,
  deleted with the room, `on delete restrict` to the track). The position key is `deferrable initially immediate`: a
  reorder is one `update ... set position = <new>` statement, or run `set constraints
  jukebox_playlist_entries_org_room_position_key deferred` first; it cannot be an `on conflict` arbiter. Tracks are never
  removed (Delete is a tombstone, SIM-183): `music_tracks_never_deleted_trg` raises 55000 `music_tracks_never_deleted` (a future org purge must drop or
  disable it in its own migration). Hiding a track (`hidden = true`) deletes its playlist entries in app code, in the
  same transaction (no trigger, so the audit sees the per-room edits). `rooms.music_lounge boolean not null default
  false` is metadata-only and unused until phase C. `map_items_seed` is redefined with the 79th library row `jukebox`
  (group `music`, 1 x 1), and a backfill adds it once to every org that has a `map_item_catalogs` row; a name clash
  (`device_type_key`) gets `jukebox (built-in)`, a second clash raises 23505 and aborts the deploy by design (check
  production first: `select org_id, name from map_items where device_type_key(name) in ('jukebox', 'jukebox
  (built-in)')`). An Admin-deleted `jukebox` row stays deleted, as for `chair.public`. Expand-only: the previous image
  ignores both tables, the column (no `select *` on `rooms`) and the unknown `jukebox` key. Rollback note:
  forward-only, so a new migration drops the trigger and function, both tables and the column and restores the
  GAME-026 seed body (placed `jukebox` fixtures first: the `map_items` row is `on delete restrict`); rolling the app
  back needs nothing.
- Points ledger and settings (SIM-145, `20261209120000_points_ledger.sql`; PTS-01, PTS-02, D160, D161, D162, D168,
  OQ-136, OQ-137, OQ-146, OQ-149): `points_ledger` (append-only; `amount <> 0`, a fixed source list, `purchase` and
  `reversal` negative and the rest positive, `reverses` only on a reversal, a reason on `grant` and `reversal`, `actor`
  `system` or a uuid; unique `(org_id, member_id, source, ref)` for every source; one reversal per row through the
  partial unique index `points_ledger_org_reverses_key`) and `points_settings` (one row per org, no row = off). The
  BEFORE INSERT trigger owns `earn_month` (the UTC+7 month of `created_at`, `Asia/Ho_Chi_Minh`; a reversal copies the
  month of the row it reverses, OQ-149) and checks that a reversal reverses one whole non-purchase row of the same
  member. UPDATE, DELETE and TRUNCATE raise 55000 `points_ledger_append_only`; the table owner can disable the trigger
  and `session_replication_role = replica` skips it (as for `audit_log`), so a future org purge must drop or disable it
  in its own migration. No cascades; no balance column (balances are sums on read). Expand-only: the previous image
  ignores both tables. Rollback note: forward-only, so a new migration drops the triggers, the functions and both
  tables (back up first, rows cannot be deleted one by one); rolling the app back needs nothing.
- `20261209130000_points_notifications.sql` (SIM-146): widens `notifications_kind_check` (+`points_granted`,
  `points_reversed`) and `notifications_entity_type_check` (+`points`) with a plain drop and add (same as the chat
  mention migration; both checks accept a superset, `notifications` is bounded by 30-day retention), and adds
  `points_ledger_org_actor_month_idx` for the Manager monthly budget sum (grant and mission rows by actor and earn
  month). Expand-only. Rollback note: forward-only; the previous image shows an unknown kind as a text-only
  notification and ignores the index. If the feature is withdrawn, a later migration narrows the checks only after
  deleting the points notification rows.
- Decor items (SIM-178, `20261209140000_map_items_decor.sql`): no DDL. `map_items_seed` is redefined with five more
  library rows (84 in all): `counter.coffee` (group `counter`, 1 x 1), `picture.wall` (group `picture`, 1 x 1), `plant.cactus`
  and `plant.tall` (group `plant`, 1 x 1) and `rug` (group `rug`, 2 x 1), and a backfill adds them once to every org that
  has a `map_item_catalogs` row. A name clash (`device_type_key`) gets `<name> (built-in)`, a second clash raises 23505
  and aborts the deploy by design (check production first: `select org_id, name from map_items where
  device_type_key(name) in ('rug', 'rug (built-in)', 'picture wall', 'picture wall (built-in)', 'plant cactus', 'plant
  cactus (built-in)', 'plant tall', 'plant tall (built-in)', 'counter coffee', 'counter coffee (built-in)')`). An
  Admin-deleted row stays deleted, as for `chair.public` and `jukebox`. Expand-only: the previous image ignores the five
  unknown keys (`libraryItem` returns null, the row is dropped). Rollback note: forward-only, so a new migration
  restores the SIM-153 seed body and deletes the five rows (placed fixtures first: the `map_items` row is `on delete
  restrict`); rolling the app back needs nothing.
- Missions (SIM-168, `20261210090000_missions.sql`; PTS-06, PTS-10, D163, D165, D167, OQ-150): `missions` (title 1-100
  trimmed, description <= 1,000, optional `https` link, reward 1-1000, optional max claimants >= 1, UTC+7 `due_date`,
  status open / closed with `closed_at` set exactly when closed) and `mission_claims` (status pending / approved /
  rejected / withdrawn, note 1-200, `decided_by` null allowed for a memberless D86 super-admin, a decided claim has
  `decided_at`; unique `(org_id, mission_id, member_id)`, so a withdrawn claim keeps the key). Every FK includes
  `org_id`. Four indexes: open list, creator's missions, a member's claims, pending claims per mission.
  Creator-cannot-claim, max claimants, closed / past-due refusals and "never deleted, closed instead" are API-enforced
  (SIM-169). Expand-only: the previous image ignores both tables. Rollback note: forward-only, so a later migration
  drops `mission_claims`, then `missions`; rolling the app back needs nothing.
- Announcements (SIM-179, `20261210100000_announcements.sql`): `announcements` (title 1-80, optional version label
  1-20, body 1-2,000, all trimmed by check; NFC is an app validator rule, no `normalize()` in the DB; unique
  `(org_id, request_id)` for the D168 replay) and `announcement_dismissals` (primary key `(org_id, announcement_id, sub)`,
  no member FK so the D86 grant can close). Index `announcements_org_published_idx`. Append-only guard
  `announcements_guard()` (`announcements_append_only_trg`, `announcements_no_truncate_trg`): delete and truncate raise
  55000 `announcements_append_only`; the only update allowed sets the withdrawn pair once. The service takes the advisory
  lock `simap.announcements:<org>` for publish and withdraw; close takes only KEY SHARE on the announcement, which a
  withdraw (no key column changes) does not conflict with. Expand-only: the previous image ignores both tables.
  Rollback note: forward-only, so a new migration drops the triggers, the function and both tables; a future org purge
  must drop or disable the guard; rolling the app back needs nothing.
- Music track tombstone (SIM-183, `20261210120000_music_track_tombstone.sql`): `music_tracks.deleted_at timestamptz` and
  `deleted_by uuid` (a sub claim, no FK), both null, no default, check `music_tracks_deleted_check` (both null or both
  set). `source text not null default 'admin'`, check `music_tracks_source_check` (`admin` / `lounge`): `admin` for every
  existing row and every old-image insert, `lounge` written only by SIM-185 (member quota counts live lounge tracks).
  Partial covering index `music_tracks_org_member_live_idx (org_id, uploaded_by, source) include (size_bytes) where
  deleted_at is null` serves the per-member and per-org live-byte sums; queries must repeat `deleted_at is null`. The
  never-deleted guard is unchanged (a tombstone is an UPDATE). Expand-only: the previous image lists its columns and
  ignores the new ones. Rollback note: forward-only, so a later migration drops the index, both constraints and the
  columns; do not roll the image back past SIM-184 once tracks are deleted (the old image would list them). Release this
  migration before or with SIM-184. SIM-184 must delete the track's playlist entries in the same transaction as the
  tombstone (the FK is `on delete restrict` and the row survives, so the DB does not force it); "never undone" and
  "a deleted track is 404 / cannot be added" are app rules (SIM-184).
- Mission claim notifications (SIM-188, `20261210150000_mission_claim_notifications.sql`): widens
  `notifications_kind_check` (+`mission_claim_approved`, `mission_claim_rejected`) with a plain drop and add. The entity
  is the claim under the existing entity type `points`; payload `{mission, amount?, excerpt?}`. Expand-only: the check
  accepts a superset, and the previous image never writes the new kinds (it shows an unknown kind as a text-only row).
  Rollback note: forward-only; a later migration can narrow the check only after deleting the two kinds' rows.
- Kudos (SIM-171, `20261211090000_kudos.sql`): table `kudos (org_id, id, from_member_id, to_member_id, reason, points,
  week, created_at)`, primary key `(org_id, id)` where `id` is the browser request id and also the kudos ledger row's
  `ref` (D168); org-scoped foreign keys to `members`; checks `kudos_not_self_check`, `kudos_reason_check` (1-200),
  `kudos_points_check`, `kudos_week_check` (`week` = the UTC+7 ISO Monday of `created_at`, both written by the server
  from one clock). Indexes `kudos_org_from_week_idx` (budget), `kudos_org_pair_created_idx` (pair count on
  `least/greatest` of the two members) and `kudos_org_from_created_idx` (sender list). Append-only triggers
  (`kudos_no_change_trg`, `kudos_no_truncate_trg`; limits as for `points_ledger`) because the weekly budget and the
  pair limit are counted from these rows. No pair-window column: the window is the UTC+7 calendar month (OQ-137).
  Also widens `notifications_kind_check` (+`kudos_received`, entity type `points`, payload `{amount, sender}`, never the
  reason) with a plain drop and add. Expand-only; the previous image never reads the table or writes the kind.
  Rollback note: forward-only; a later migration drops the triggers, the function and the table (backup first) and
  narrows the check after deleting the `kudos_received` rows. If another migration also widens
  `notifications_kind_check`, its list must include `kudos_received`.
- First check-in rule (SIM-191, `20261211110000_points_checkin_rule.sql`): widens `points_ledger_source_check`
  (+`checkin`, same name, plain drop and add) and adds `points_settings.checkin_on boolean not null default false` and
  `checkin_points integer not null default 2` with `points_settings_checkin_points_check` (1-1000). Off for every org,
  no back-fill (OQ-190, OQ-192); no column stores a check-in time (a `checkin` row has the work date as `ref` and
  `created_at` = the start of that work date, OQ-193). Expand-only; the previous image never writes the source or reads
  the columns. Rollback note: forward-only; a later migration drops the two columns and the range check; the source
  check must keep `checkin` while such rows exist.
- Music costs (SIM-194, `20261211120000_points_music_costs.sql`): widens `points_ledger_source_check` (+`music_upload`,
  `music_queue`, `music_skip`, `music_refund`; `checkin` kept) and `points_ledger_sign_check` (the first three
  negative, `music_refund` positive) with a plain drop and add under `lock_timeout`; `create or replace` of
  `points_ledger_before_insert()` so a reversal of any music row is refused (`points_ledger_reversal_rule`, OQ-204);
  adds `points_settings.music_upload_price`, `music_queue_price` (default 1) and `music_skip_price` (default 2) with
  `points_settings_music_prices_check` (0-1000). The partial index `points_ledger_org_month_member_idx` is unchanged.
  Expand-only; the previous image never writes a music source or reads the columns. Rollback note: forward-only; a
  later migration drops the three columns and the range check; the source and sign checks must keep `checkin` and the
  four music sources while such rows exist.
- Chat images (SIM-202, `20261211150000_chat_images.sql` + `20261211150100_chat_images_validate.sql`; PRE-08 *Images*,
  D192, OQ-221/222/223): adds `chat_message.has_image boolean not null default false` (stays true after unsend, SYS-03)
  and `chat_message.request_id uuid null` (image posts only) with `chat_message_request_check` (`request_id is null or
  has_image`) and the partial unique `chat_message_org_author_request_key (org_id, author_id, request_id) where
  request_id is not null` (D168 replay; use `on conflict (org_id, author_id, request_id) where request_id is not null`).
  The body check is swapped in two files because the migrator runs each file in one transaction: file 1 adds
  `chat_message_body_v2_check` and the request check `not valid` (no scan under ACCESS EXCLUSIVE); file 2 validates both
  (SHARE UPDATE EXCLUSIVE, writes continue), drops the old body check and renames v2 to `chat_message_body_check`. A live
  row with `has_image` has `body = ''`, a live text row keeps 1-500 code points, a deleted row keeps `body = ''`. New
  table `chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes, created_at)`: primary key
  `(org_id, message_id)` (one image per message), `chat_image_message_fkey (org_id, message_id)` to `chat_message
  (org_id, id)` on delete cascade (a message delete, an unsend delete by SIM-203, and a room delete or disable remove
  the image in the same transaction), checks for mime (png/jpeg), dims (1-2048), size (1-1048576 and `octet_length(bytes)`)
  and a 32-byte sha256, `bytes` stored `external`, and `chat_image_org_created_idx (org_id, created_at) include
  (size_bytes)`. For SIM-203/204: never `select *` from `chat_image`, fetch `bytes` only in the GET route, pass bytes as
  a `Buffer` parameter, write `chat_image.created_at` equal to the message's `created_at`, and make the org sweep delete
  the message (not only the image row). Expand-only; the previous image ignores the table and columns (it shows an image
  message with an empty body and its unsend leaves the image row until the 7-day sweep cascades it). Rollback note:
  forward-only; a later migration drops the table, the index, the request check and the two columns and narrows the body
  check back, only after image rows are deleted.
- AI layout runs (SIM-119.4, LAY-08, D113-D116, D38, `20261211170000_ai_layout_runs.sql`): new table `ai_layout_runs`
  (one row per AI attempt that reached the model: primary key `(org_id, id)`; `room_id` and `actor_sub` with no FK, like
  `audit_log.entity_id`, so runs outlive a deleted room and a memberless D86 super-admin fits; `step` `size` | `layout`;
  `prompt` 1-2,000 code points, stored only here and never in audit `meta`; `provider`, `model` as at call time;
  `outcome` `ok` | `prompt_invalid` | `provider_error` | `bad_output`; `reason`, `summary` at most 200 chars; named checks
  incl. `ai_layout_runs_refusal_check`, `_prompt_invalid_check`, `_layout_summary_check`) with index
  `ai_layout_runs_org_room_created_idx (org_id, room_id, created_at desc, id desc)`, kept indefinitely like audit (D38);
  and new table `ai_layout_leases` (D114: primary key `(org_id, room_id)`, `lease_id`, `expires_at` compared with DB
  `now()`; ephemeral, a stale row expires and is taken over). Expand-only; the previous image ignores both tables.
  Rollback note: no downgrade; a later migration may drop them (back up `ai_layout_runs` first, it holds prompts).
- AI call log (SIM-205, LAY-08, D201, `20261213140000_ai_call_log.sql`): new table `ai_call_log` (one row per accepted
  AI model-listing, test-connection or size-check call, for the per-org limits: primary key `(org_id, id)`; `op`
  `models` | `test` | `size` via `ai_call_log_op_check`; `created_at`; no actor, key or prompt) with index
  `ai_call_log_org_op_created_idx (org_id, op, created_at)`. Each accepted insert deletes that org's rows older than
  1 day in the same transaction, so no cron. Expand-only; the previous image ignores the table. Rollback note:
  forward-only; a later migration may drop it (no data worth keeping).
- Room plan image (SIM-119.6, LAY-08 phase 2, D200, D192 precedent, `20261213150000_room_plan_image.sql`): new table
  `room_plan_image`, one row per room (primary key `(org_id, room_id)`, foreign key `(org_id, room_id)` to `rooms` on
  delete cascade so a room delete removes it in the same transaction; `mime` PNG or JPEG, `width`/`height` 1-2,048,
  `size_bytes` 1-2,097,152 and equal to `octet_length(bytes)`, `sha256` 32 bytes, `bytes` stored `external`, `opacity`
  0-100 in steps of 10 default 40, `version` default 1, `uploaded_by` the Identity `sub` with no FK). Inline checks on
  the new empty table, no NOT VALID split. Expand-only; the previous image ignores the table. Rollback note: no
  downgrade; a later migration may drop it.
- AI run plan image (SIM-119.6d, LAY-08 phase 2, D200, OQ-238, `20261214090000_ai_layout_runs_image.sql` and
  `20261214090100_ai_layout_runs_image_validate.sql`): `ai_layout_runs` gains nullable `image_sha256` (bytea),
  `image_width` and `image_height` (integer) and `ai_layout_runs_image_check` (all three null, or all three set with a
  32-byte sha256 and 1-2,048 sizes; explicit `is not null` terms so a partial row cannot pass on NULL). Two files, as
  for `chat_images`: the first adds the columns and the check NOT VALID (no scan under ACCESS EXCLUSIVE), the second
  validates it (SHARE UPDATE EXCLUSIVE). The bytes are never stored. Expand-only; the previous image leaves the columns
  null. Rollback note: forward-only; a later migration may drop the check and the columns.
- Cookie limits per week (SIM-213, D209, `20261216100000_points_limits_weekly.sql`): relaxes the `points_settings`
  checks to lower bounds only (`kudos_weekly_budget >= 0`, `kudos_pair_limit >= 1`, `manager_monthly_budget >= 0`) and
  splits the two grant caps out of `points_settings_points_check` into `points_settings_caps_check` (`>= 1`); the
  rule-points check keeps 1-1000. The upper bound is the `integer` column type. No column is added, renamed or dropped:
  `manager_monthly_budget` keeps its name and now means the Manager's weekly budget (column comment). Expand-only: the
  previous image names the same columns and its validator is stricter than the new checks. Rollback note:
  forward-only; re-tightening needs a later migration that first clamps stored values.
- SiLoteri schema (SIM-214, GAM-01..GAM-07, LAY-07, NTF-01, D210, `20261216110000_lottery_schema.sql`): three new
  tables, all with `org_id` leading every key. `lottery_settings` (one row per org, no FK; checks: interval in
  1/2/3/4/6/8/12/24, price 1-1000, starting jackpot 0-100,000, carried jackpot 0-99,999,999), `lottery_draws` (unique
  `(org_id, draw_no)` and `(org_id, draw_at)`; number 0-999; 32-byte commitment; open draws carry no result, settled
  draws carry all of it; every jackpot value <= 99,999,999; no one-open-draw index because the closing and the selling
  draw coexist) and `lottery_tickets` (FKs to the draw, member and `lottery_ticket` ledger row; unique
  `(org_id, draw_id, member_id, number)`, `(org_id, member_id, request_id, number)` and `(org_id, ledger_id)`; a guard
  trigger refuses delete, truncate and any update but status active -> won|lost, so a future org purge must drop or
  disable it in its own migration; a BEFORE INSERT trigger raises 23514 `lottery_tickets_ledger_match` unless the ledger row is
  that member's `lottery_ticket` row for `-price_paid` with `ref` = the ticket id). A guard on `lottery_draws` (55000
  `lottery_draws_append_only`) refuses delete, truncate and every update except `carry_in`/`seed_added` on a draw that
  stays open and open -> settled changing only the six result columns (status, jackpot, winning_ticket_count,
  prize_per_ticket, remainder_out, settled_at) and, in the same statement, `carry_in`/`seed_added`; number, salt and
  commitment never change. There is no ticket cap column: the fixed 500 tickets per member per draw is a
  buy-engine rule (SIM-217). `points_ledger_source_check` and `_sign_check` gain `lottery_ticket` (negative) and
  `lottery_prize` (positive); `points_ledger_before_insert()` refuses reversing either; `notifications_kind_check` gains
  `lottery_result` (entity type `points` unchanged). `map_items_seed` lists `kiosk.lottery` (name `kiosk lottery`, group
  `games`, 1x1) right after `door`, orgs seeded before get it by backfill (a name clash gets ` (built-in)`), and the
  partial unique index `layout_fixtures_org_kiosk_lottery_key` allows one placed kiosk per org. Expand-only (R2): the
  previous image never reads the tables, never writes the new sources or kind, ignores the unknown catalog row and
  cannot place the kiosk; a kiosk placed by a later image is dropped by an older image's next save of that room.
  `lottery_draws.number` and `salt` are secrets: never `select *`, never log. Later widenings of the ledger or kind
  checks must keep `checkin`, the four music sources, `lottery_ticket`, `lottery_prize`, `kudos_received` and
  `lottery_result`. Rollback note: forward-only; a later migration drops the guards, the three tables, the index, restores
  the SIM-178 seed body and deletes the `kiosk.lottery` rows (placed fixtures first); the ledger checks stay wide while
  lottery rows exist.
- Wardrobe pets (GAME-037, VIS-08, D208, OQ-256, `20261216120000_wardrobe_pets.sql`): `wardrobe_items_slot_check`
  gains `pet` and `wardrobe_items_builtin_key_check` becomes `^[a-z0-9]+([-_][a-z0-9]+)*$` (a single `_` or `-`
  between lower-case alphanumeric runs, so the GAME-038 keys `cat_orange` and `cat_black` fit; still dot-free and
  lower-case). Both are a plain drop and add under `lock_timeout` in one file, not "NOT VALID, then VALIDATE": the
  migrator runs a file in one transaction, the drop already holds ACCESS EXCLUSIVE until commit so a VALIDATE in the same
  file gains nothing, the table holds about 11 rows per org and widening a list cannot fail on existing rows. New column
  `character_option_catalogs.pets_seeded_at timestamptz null` and function `wardrobe_pets_seed(org)`: seed-once per org
  (update of the marker column, then insert on `if found`; the partial unique index
  `wardrobe_items_org_builtin_key` makes a marker reset harmless) of 4 pets, `cat_orange` "Orange cat", `cat_black`
  "Black cat", `shiba` "Shiba", `corgi` "Corgi", sort 0..3, visible, price 500, not recolourable, no hair mode. It never
  inserts the marker row (`character_options_seed` owns it) and nothing raises. `wardrobe_items_seed` is replaced
  (`create or replace`, the same 7 clothing rows byte for byte) and ends with `perform wardrobe_pets_seed(p_org)`, so
  every existing seeding path (the members trigger, `lockOptionCatalog`, `seedIfMissing`, the previous image's writes)
  also seeds pets; the members trigger function is untouched. The backfill runs over the same org union as
  `20261204200000`. Expand-only (R2): the previous image (v0.4.8, GAME-036) skips rows with an unknown slot in its list,
  never reads the new column, and its member inserts seed pets through the same function; an image below v0.4.8 would
  break the wardrobe list on `pet` rows. Pets are bundled items: uploads refuse slot `pet` (422) in phase 1. Rollback
  note: forward-only; a later migration may hide the pets or restore the GAME-017 seed body; pet rows are never
  deleted (`wardrobe_unlocks` may reference them) and both checks stay wide while pet rows exist.
- SiLoteri kiosk 2 x 1 (SIM-224, GAM-04, LAY-07, GAM-03, D214, `20261217100000_lottery_kiosk_wide.sql`): data fix only,
  no table, column or constraint changes. Every org's `kiosk.lottery` `map_items` row (matched by key, so renamed rows
  too) becomes `w 2, h 1` with `updated_at = now()` (which also changes the walk-grid cache key); `map_items_seed` is
  replaced with the SIM-214 body verbatim and the kiosk row `2, 1`. A placed kiosk keeps its left tile and an overlap
  with a neighbour is kept (D214 (3)); only a kiosk whose right tile would leave the room (`tile_x + 2 > grid_w`,
  `tile_x >= 1`) moves one tile left, and only that room's `layout_version` is bumped. Idempotent. Previous image (R2):
  it sizes items from the catalog row (`catalogSpecs`) on read, save and walk, so it treats the kiosk as 2 x 1
  consistently, draws its old 32 x 48 art in the left tile and checks "near" against the left tile only (stricter, not
  unsafe); one window: its *Reset* on an unplaced kiosk row writes `w = 1` again (placed: refused `item_in_use`), the
  Admin resets again on the new image. Rollback note: forward-only; a later migration sets the row back to `1, 1` and
  restores the SIM-214 seed body; the one-tile move is not undone (harmless at 1 x 1).
- More bundled pets (GAME-045, VIS-08, D218, OQ-256, `20261217140000_wardrobe_pets_more.sql`): no table, column or
  constraint changes. `wardrobe_pets_seed` is replaced (`create or replace`, the GAME-037 body plus `butterfly`,
  `snake`, `snowman` at sort 4..6, price 500, visible, not recolourable). Orgs already marked by GAME-037
  (`pets_seeded_at` set) get the three rows from a per-key `insert ... select ... on conflict do nothing` over
  `character_option_catalogs`; the unique index `wardrobe_items_org_builtin_key` makes it idempotent and it never
  updates a row, so Admin renames, hides, prices and reorders stay. No second marker column (it would need another
  clause in `seedIfMissing` for every future pet). Unmarked orgs are seeded by the GAME-037 org union. Previous image
  (R2): calls the same function and lists pet rows by slot; without the art it draws nothing for these pets. Rollback
  note: forward-only; a later migration may hide the three pets or restore the GAME-037 body; rows are never deleted.
- Chibi boy and Coat boy pets (GAME-048, VIS-08, D223, D224, OQ-256, `20261217180000_wardrobe_pets_boys.sql`): no table,
  column or constraint changes. `wardrobe_pets_seed` is replaced again (`create or replace`, the GAME-045 body plus
  `chibi_boy` and `coat_boy` at sort 7..8, price 500, visible, not recolourable). Orgs already marked
  (`pets_seeded_at` set) get the two rows from a per-key `insert ... select ... on conflict do nothing` over
  `character_option_catalogs`; the unique index `wardrobe_items_org_builtin_key` makes it idempotent and it never
  updates a row, so Admin renames, hides, prices and reorders stay (a new row may tie on `sort` with an Admin order).
  No second marker column (same reason as GAME-045). Unmarked orgs are seeded by the GAME-037 org union. Previous image
  (R2): calls the same function and lists, sells and equips pet rows by slot and builtin key with no `PET_IDS` filter;
  its atlas already holds the frames (GAME-047, GAME-049). Rollback note: forward-only; a later migration may hide the
  two pets or restore the GAME-045 body; rows are never deleted.
- White snake pet (GAME-051, VIS-08, D230, OQ-256, `20261218120000_wardrobe_pets_snake_white.sql`): no table, column or
  constraint changes. `wardrobe_pets_seed` is replaced again (`create or replace`, the GAME-048 body plus `snake_white`
  at sort 9, price 500, visible, not recolourable). Orgs already marked (`pets_seeded_at` set) get the row from a
  per-key `insert ... select ... on conflict do nothing` over `character_option_catalogs`; the unique index
  `wardrobe_items_org_builtin_key` makes it idempotent and it never updates a row, so Admin renames, hides, prices and
  reorders stay (the new row may tie on `sort` with an Admin order). No second marker column (same reason as
  GAME-045). Unmarked orgs are seeded by the GAME-037 org union. Previous image (R2): calls the same function and
  lists, sells and equips pet rows by slot and builtin key with no `PET_IDS` filter; its atlas already holds the
  frames (GAME-050). Rollback note: forward-only; a later migration may hide the pet or restore the GAME-048 body;
  rows are never deleted.
- Chibi girl, Dress girl and Suit boy pets (GAME-053, VIS-08, D234, D235, OQ-256,
  `20261222100000_wardrobe_pets_girls_suit.sql`): no table, column or constraint changes. `wardrobe_pets_seed` is
  replaced again (`create or replace`, the GAME-051 body plus `chibi_girl`, `dress_girl` and `suit_boy` at sort 10..12,
  price 500, visible, not recolourable). Orgs already marked (`pets_seeded_at` set) get the three rows from a per-key
  `insert ... select ... on conflict do nothing` over `character_option_catalogs`; the unique index
  `wardrobe_items_org_builtin_key` makes it idempotent and it never updates a row, so Admin renames, hides, prices and
  reorders stay (a new row may tie on `sort` with an Admin order or an uploaded pet). No second marker column (same
  reason as GAME-045). Unmarked orgs are seeded by the GAME-037 org union. Previous image (R2): calls the same function
  and lists, sells and equips pet rows by slot and builtin key with no `PET_IDS` filter. It is safe when the running
  image has the GAME-052 and GAME-054 frames (tag `v0.6.5` holds all three pets); otherwise the pets are listed and sold
  without a picture. Rollback note: forward-only; a later migration may hide the three pets or restore the GAME-051
  body; rows are never deleted.
- Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician pets (GAME-056, VIS-08, D237, OQ-256,
  `20261223100000_wardrobe_pets_six.sql`): no table, column or constraint changes. `wardrobe_pets_seed` is replaced again
  (`create or replace`, the GAME-053 body plus the six keys at sort 13..18, price 500, visible, not recolourable). Orgs
  already marked get the missing rows from the same per-key `insert ... select ... on conflict do nothing`: it never
  updates a row, so Admin renames, hides, prices and reorders stay (a new row may tie on `sort`). No second marker.
  Unmarked orgs are seeded by the GAME-037 org union. Previous image (R2): no
  `PET_IDS` filter. It is safe when the running image has the GAME-055 frames; otherwise the six pets are listed and
  sold without a picture. Rollback note: forward-only; a later
  migration may hide the six pets or restore the GAME-053 body; rows are never deleted.
- Lobby expand (SIM-226, PRE-16, D216, OQ-290, `20261217120000_lobby_expand.sql`): `rooms.lobby boolean not null
  default false`; `presence.room_id` (nullable, backfilled from each row's seat's room) with FK `presence_room_fkey`
  `(org_id, room_id)` on delete cascade; unique `seats_org_id_room_key (org_id, id, room_id)` and the composite FK
  `presence_seat_room_fkey (org_id, seat_id, room_id)` on delete cascade replacing `presence_seat_fkey`;
  `presence_seat_room_check (seat_id is null or room_id is not null)` (a seat row cannot skip the composite FK);
  `presence.seat_id` nullable; index `presence_org_room_date_idx`; trigger `presence_fill_room_trg` (before insert or
  update of `seat_id`, fill-only: sets `room_id` from the seat's room when none is given). Expand-only (R2): the previous
  image never gives `room_id`, so the trigger fills it on its inserts, reopens and moves; it never writes a seatless
  row and never reads `lobby` or `room_id`. Rollback note: forward-only; a later migration (SIM-230 contracts) drops the
  trigger and function; withdrawing the feature would delete seatless rows, restore `presence_seat_fkey` and `seat_id`
  not null, then drop the new columns, constraints and index.
- Lobby contract (SIM-230, PRE-16, D216, OQ-290, `20261217190000_lobby_contract_check.sql` and
  `20261217190100_lobby_contract.sql`): file 1 adds the NOT VALID check `presence_room_not_null_check` (no scan under
  ACCESS EXCLUSIVE; a separate file so each is one short transaction). File 2 refuses (55000) while a null `room_id`
  exists, validates the check, sets `presence.room_id` not null, then drops the check, `presence_seat_room_check`,
  trigger `presence_fill_room_trg` and function `presence_fill_room()` (no CASCADE). Kept: both FKs, `seat_id`
  nullable, `presence_org_room_date_idx` and `presence_org_seat_date_idx` (used by `endPresenceForSeat` and the
  seat-delete cascade). Previous image (R2): 0.5.4 or later writes `room_id` on every path; `moveSeat` stays within a
  room. Rollback note: never roll the app back below 0.5.4 afterwards (older images fail with 23502); forward-only, the
  undo is a new migration that recreates the function and trigger and drops the not null.
- Lottery interval contract (SIM-247.1, GAM-02, D222, OQ-322, `20261217200000_lottery_interval_contract.sql`): the
  contract half of SIM-243's `20261217170000_lottery_interval_minutes.sql`. Backfills NULL `draw_interval_minutes` to
  240, sets default 240 and not null, drops `lottery_settings_interval_check` explicitly, then drops
  `draw_interval_hours`; `lottery_settings_interval_minutes_check` (1..1440) is kept. One transaction under
  `lock_timeout` 5 s. Previous image (R2): SIM-247 never names `draw_interval_hours` and reads a NULL minutes as 240.
  Rollback note: never roll the app back below the SIM-247 image (#539); SIM-245 and older images name the column and
  fail with 42703. Forward-only, the undo is a new migration that re-adds `draw_interval_hours integer not null
  default 4`, backfills it from minutes and restores the check.
- Christmas decor items (SIM-250, LAY-07, `20261217200100_map_items_xmas.sql`): no DDL. `map_items_seed` is redefined
  (the SIM-224 body, kiosk stays 2 x 1) with four more library rows (89 in all): `decor.xmas.santa`,
  `decor.xmas.snowman` and `decor.xmas.snowqueen` (group `decor`, 1 x 1) and `decor.xmas.tree` (group `decor`, 2 x 2,
  fixed size in the app). A backfill adds them once to every org that has a `map_item_catalogs` row. A name clash
  (`device_type_key`) gets `<name> (built-in)`, a second clash raises 23505 and aborts the deploy by design (check
  production first: `select org_id, count(*) from map_items where device_type_key(name) in ('decor xmas santa',
  'decor xmas snowman', 'decor xmas snowqueen', 'decor xmas tree', 'decor xmas santa (built-in)', 'decor xmas snowman
  (built-in)', 'decor xmas snowqueen (built-in)', 'decor xmas tree (built-in)') group by org_id having count(*) > 1`).
  An Admin-deleted row stays deleted, as for the SIM-178 decor. Expand-only: the previous image ignores the four
  unknown keys (`libraryItem` returns null, the row is dropped). Rollback note: forward-only, so a new migration
  restores the SIM-224 seed body and deletes the four rows (placed fixtures first: the `map_items` row is `on delete
  restrict`); rolling the app back needs nothing.
- SiLoteri tickets keep the entered number (SIM-253, GAM-03, D228, `20261218090000_lottery_ticket_entered_order.sql`):
  `lottery_tickets_digit_set_check` is dropped and re-added under the same name; its last clause is now "digit_set =
  sorted digits of number" instead of "digit_set = number". No backfill (a sorted number's sorted digits equal its
  `lpad`, so existing rows validate). Expand-only: the previous image writes sorted numbers with a matching set, which
  passes the old and the new check. Rollback note: forward-only; rolling the app back needs nothing (the older image
  only shows new tickets in the entered order). Undoing needs a new migration that restores `digit_set =
  lpad(number::text, 3, '0')` after rewriting unsorted rows.
- Cookie gifts (SIM-258, PTS-16, NTF-01, D233, D168, `20261221100000_cookie_gifts.sql`): new table `cookie_gifts` (`id` is
  the browser request id, so the key `(org_id, id)` is the spec's unique (org, request id); FKs to the sender and
  recipient in the same org; checks `from <> to`, `amount > 0`, message null or trimmed 1-200 characters) with an
  append-only guard (55000 `cookie_gifts_append_only`; a future org purge must drop or disable it).
  `notifications_kind_check` gains `gift_received`; `points_ledger_source_check` and `_sign_check` gain `gift_sent`
  (negative) and `gift_received` (positive); `points_ledger_before_insert()` refuses reversing `gift_sent`
  (`gift_received` stays reversible). Expand-only: the previous image never reads the table and never writes the new
  sources or kind. Rollback note: forward-only; rolling the app back after gifts exist makes the older image count
  `gift_sent` in the sender's earned figure and ignore gift rows on the boards; a withdrawn feature needs a later
  migration that drops the guard, function and table (backup first) and narrows the kind check only after deleting
  `gift_received` notifications; the ledger checks stay wide while gift rows exist. The ledger checks are widened last
  (ACCESS EXCLUSIVE, `lock_timeout 5s`): take the pre-release DB backup before `pnpm migrate` on production.
- Tết decor items (SIM-255, LAY-07, D238, `20261223110000_map_items_tet.sql`): no DDL. `map_items_seed` is redefined
  (the SIM-250 body) with six more library rows (95 in all): `decor.tet.goat`, `decor.tet.mam`, `decor.tet.phao` and
  `decor.tet.quat` (group `decor`, 1 x 1) and `decor.tet.dao` and `decor.tet.mai` (group `decor`, 2 x 2, fixed size in
  the app). A backfill adds them once to every org that has a `map_item_catalogs` row. A name clash (`device_type_key`)
  gets `<name> (built-in)`, a second clash raises 23505 and aborts the deploy by design (check production first: run the
  pre-check query in that migration file's header). An Admin-deleted row stays deleted, as for the SIM-178 decor.
  Expand-only: the previous image ignores the six unknown keys (`libraryItem` returns null, the row is dropped).
  Rollback note: forward-only, so a new migration restores the then-current seed body without these rows and deletes the
  six rows (placed fixtures first: the `map_items` row is `on delete restrict`); rolling the app back needs nothing.
- Pet battles (SIM-260, GAM-08, GAM-12, LAY-07, D236, `20261223120000_pet_battles.sql`): new tables
  `pet_battle_settings` (no row = off), `pet_battles` (partial unique index: one open or running match per (org, room);
  `room_id` has no FK), `pet_battle_rounds` and `pet_battle_fighters` (primary key (org, member): one live match per
  member, filled only by the trigger `pet_battles_sync_fighters_trg`, which also fixes ended rows and fighters, 55000
  `pet_battles_fighters_fixed`). `map_items_seed` is redefined (the SIM-255 body) with `arena.pet` (group `games`,
  3 x 2; 96 rows) and a backfill adds it once to every seeded org; a second name clash aborts the deploy (query in the
  file header). `points_ledger_source_check` and `_sign_check` gain `battle_stake` (negative), `battle_payout` and
  `battle_refund`, and `points_ledger_before_insert()` refuses reversing all three. Expand-only: the previous image
  ignores the tables and the unknown catalog key and never writes the sources. An arena placed by this image is dropped
  on read by an older one and deleted at its next save of that room. Rollback note: forward-only; rolling the app back
  after battle rows exist makes the older image count payouts as earned, so ship this one release before the battle
  service (SIM-264). Any later seed or ledger-check change must keep `arena.pet` and the three sources. The ledger
  checks are widened last (ACCESS EXCLUSIVE, `lock_timeout 5s`): take the pre-release DB backup before `pnpm migrate`
  on production.
- Tết decor items, second set (SIM-255.1, LAY-07, D240, `20261223130000_map_items_tet_more.sql`): no DDL.
  `map_items_seed` is redefined (the SIM-260 body, so `arena.pet` stays) with five more library rows (101 in all):
  `decor.tet.banhchung`, `decor.tet.caudoi` and `decor.tet.lantern` (group `decor`, 1 x 1) and the floors
  `floor.tet.blossom` and `floor.tet.red`. A backfill adds them once to every org that has a `map_item_catalogs` row. A
  name clash (`device_type_key`) gets `<name> (built-in)`, a second clash raises 23505 and aborts the deploy by design
  (check production first: run the pre-check query in that migration file's header). Expand-only: the previous image
  ignores the five unknown keys (`libraryItem` returns null, the row is dropped). Rollback note: forward-only, so a new
  migration restores the then-current seed body without these rows and deletes the five rows (placed fixtures and floor
  zones first: the `map_items` row is `on delete restrict`); rolling the app back needs nothing. A Tết item already
  placed is dropped on read by the older image and deleted at its next save of that room.
- `20261223140000_points_event_ranking.sql` (SIM-268, PTS-02, PTS-08, D241): `points_settings.event_ranking_on`
  (boolean, not null, default false), the Admin switch of the event cookie boards. Expand-only: the previous image never
  reads or writes it. Rollback note: rolling the app back needs nothing; forward-only, a later migration may drop it.
- `20261223150000_points_event_hold.sql` (SIM-269, PTS-02, D242): the ledger sources `event_hold` (-) and
  `event_return` (+), both with ref = hold id; `points_ledger_before_insert()` refuses reversing them. No table, column
  or backfill. Expand-only: the previous image never writes them. Rollback note: forward-only. Rolling back before any
  hold is clean. After a hold, balances stay right on the older image, but it counts the hold as negative earned, shows
  "Other" in the history and cannot return cookies: roll forward to return, and press Hold only once the release is
  confirmed good. The ledger checks take ACCESS EXCLUSIVE (`lock_timeout 5s`) and scan the ledger: deploy at a quiet
  time, with the pre-release DB backup taken first.
- `20261223160000_org_settings_maintenance.sql` (SIM-271, SHL-08, D243): `org_settings.maintenance_enabled` (boolean,
  not null, default false), the Admin switch of maintenance mode. Expand-only: the previous image never names it.
  Rollback note: forward-only, but rolling the app back opens an org that is in maintenance to all its members again.
  The member gate now reads `org_settings` on every request, so any later DDL on this table blocks every request while
  it holds the lock: keep it short and set `lock_timeout`. Run `pnpm migrate` before the new image starts, or every
  request answers 503.
- `20261223170000_pet_battles_indexes.sql` (SIM-270, GAM-09, GAM-11, D244): indexes
  `pet_battles_org_challenger_opened_idx` (the opening limit) and `pet_battles_org_room_finished_idx` (a room's latest
  finished match). No table or data change. Expand-only: the previous image ignores them. `create index` blocks writes to
  `pet_battles` while it builds (`lock_timeout 5s`; a failed run rolls back whole and can be run again). Rollback note:
  rolling the app back needs nothing; forward-only, a later migration may drop both.
- `20261228100000_wardrobe_tet_clothing.sql` (GAME-058, VIS-06 *Tết clothing*, D251): no table, column or constraint
  change. `wardrobe_items_seed` is replaced (the GAME-037 body, now with `price`, plus `ao-dai-red`, `ao-dai-men`,
  `ao-dai-colour`, `khan-dong` and `khan-man` at 200 cookies, visible). Orgs already marked get the missing rows from a
  per-key `insert ... select ... on conflict do nothing`: it never updates a row, so Admin edits stay (a new row may tie
  on `sort`). Unmarked orgs are seeded by the org union. Previous image (R2): calls the same function and lists items
  without a key filter; an image without the GAME-057 frames lists and sells the items but draws the base clothes.
  Rollback note: forward-only; a later migration may hide the five items or restore the GAME-037 body; rows are never
  deleted (`wardrobe_unlocks` may reference them).
- `20261228110000_members_earners_hidden.sql` (SIM-278, PTS-05, PTS-08, D253): `members.earners_hidden boolean not null
  default false`, an Admin's mark that leaves the member out of both Top Hoa Hậu boards. Expand-only: constant default,
  no table rewrite, backfill, check or index; the previous image ignores it and lists marked members. Rollback note:
  rolling the app back needs nothing; forward-only, a later migration may drop the column.
- `20261229100000_xidach.sql` (SIM-280, GAM-13, GAM-15, GAM-17, LAY-07, D254, D255): tables `xidach_settings`,
  `xidach_rounds`, `xidach_hands` and `xidach_participants` (one open or running round per member, filled by triggers),
  the ledger sources `xidach_hold` and `xidach_return`, a replaced `map_items_seed` (102 rows) and one `table.xidach`
  row per seeded org. Expand-only: the previous image ignores the tables and the unknown catalog key and never writes
  the new sources; a table it finds on a map is dropped on read and deleted at that room's next save. Run the name-clash
  query in the header before a production deploy. `deck` and `cards` are secret: never log them. Rollback note:
  rolling the app back below this file is safe only while no round row exists (an older image counts returns as earned);
  after that, roll forward. SIM-280 and SIM-284 must be live one release before SIM-288. Later seed and ledger changes
  keep these entries.
- `20261229110000_tug.sql` (SIM-290, GAM-18, GAM-20, GAM-22, LAY-07, D256, D257, D258): tables `tug_settings` and
  `tug_plays` (guard triggers: ended plays and the setup never change, plays are never deleted or truncated; one running play and one paid win per member, week and opponent by unique index), the
  ledger sources `tug_play` and `tug_reward`, a replaced `map_items_seed` (103 rows) and one `machine.tug` row per seeded
  org. One player per machine is a lock in SIM-293 (contract in the header), not a database rule. Expand-only: the
  previous image ignores the tables and the unknown catalog key and never writes the new sources; a machine it finds on a
  map is dropped on read and deleted at that room's next save. Run the name-clash query in the header before a production
  deploy. Rollback note: rolling the app back below this file is safe only while no tug-of-war ledger row exists (an older
  image counts rewards as earned); after that, roll forward. SIM-290 and SIM-293 must be live one release before SIM-296
  (D258). A future org purge must drop or disable the guard in its own
  migration. Later seed and ledger changes keep these entries.
- `20261229120000_map_items_scene_tet.sql` (SIM-297, LAY-07, D262): a replaced `map_items_seed` (104 rows) and one
  `scene.tet` ("Tết corner", decor, 3 x 2) row per seeded org; no table change. Expand-only: the previous image ignores
  the unknown catalog key; a scene it finds on a map is dropped on read and deleted at that room's next save, so place
  it only after rollout. Run the name-clash query in the header before a production deploy. Rollback note: rolling the
  app back loses placed scenes at the next save of their rooms; forward-only, a later migration deletes the placed
  fixtures, then the rows, and restores the seed. Later seed changes keep this entry.
- `20261229130000_map_items_scene_tet_bench.sql` (SIM-300, LAY-07, D264): a replaced `map_items_seed` (105 rows) and one
  `scene.tet.bench` ("Tết bamboo bench", decor, 3 x 2) row per seeded org; no table change. Expand-only: the previous
  image ignores the unknown catalog key; a bench it finds on a map is dropped on read and deleted at that room's next
  save, so place it only after rollout. Run the name-clash query in the header before a production deploy. Rollback
  note: rolling the app back loses placed benches at the next save of their rooms; forward-only, a later migration
  deletes the placed fixtures, then the rows, and restores the seed. Later seed changes keep this entry.
- `20261229140000_map_items_xidach_large.sql` (SIM-302, GAM-13, D269): `map_items_size_check` replaced (only
  `table.xidach.large` may be 7 x 5, and only that size; every other item stays within 4 x 4), a replaced
  `map_items_seed` (106 rows) and one `table.xidach.large` ("table xidach large", games) row per seeded org. Expand-only:
  the previous image ignores the unknown catalog key; a table it finds on a map is dropped on read and deleted at that
  room's next save, and nobody can open or bet at it. Nobody can place it before SIM-304. Run the name-clash query in
  the header before a production deploy. Rollback note: forward-only, a later migration deletes the placed fixtures, then
  the rows, then restores the seed and the check. Later seed changes keep this entry.
- `20261230100000_chat_mute.sql` (SIM-309, PRE-08 *Vote to mute*, D275): new tables `chat_mute_vote`, `chat_mute_agree`
  and `chat_mute`; no existing table changes. Expand-only: the previous image ignores them, so after a rollback mutes are
  not enforced and nothing breaks. No downgrade; a later migration may drop the tables.
- `20261230110000_chat_mute_decline.sql` (SIM-311, PRE-08 *Vote to mute*, D277): new table `chat_mute_decline`; no
  existing table or constraint changes. Expand-only: the previous image ignores it and shows only agreements; a vote
  that declines ended has outcome `lapsed`, so it stays closed there too. No downgrade; a later migration may drop it.
