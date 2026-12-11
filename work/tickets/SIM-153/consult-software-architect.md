# Consult — software-architect — SIM-153

## Findings
1. **Catalog is derived from the sprite registry.** `LIBRARY_ITEMS` (src/lib/map-items/library.ts) is built from `PLACEABLE_ENTRIES` (src/lib/sprites/keys.json) filtered by `FIXTURE_GROUPS` (src/lib/sprites/item-spec.ts:41). `src/server/map-items/sql-sync.test.ts:86` checks that the newest `map_items_seed` body equals `LIBRARY_ITEMS` row for row and in the same order. So a SQL-only seed fails that test. `jukebox` also needs:
   - a `keys.json` entry: `dir: null`, group `music`, layer `furniture`, `tiles [1,1]`, `blocks: true`
   - `"music"` added to `FIXTURE_GROUPS`. Without it, `kindOf` returns null and the item is neither a fixture nor in the palette.
2. **Resizable.** LAY-07 and PRE-14 say "resizable", so `jukebox` must not go into `FIXED_SIZE_FIXTURES`. It also gets no `SIT_RULES` entry (not sittable).
3. **Placeholder art without a drawing.** No `artOf` alias is needed. `scripts/sprites/placeholders.mjs` draws a square for any registry key. `pnpm sprites:pack` rebuilds `public/sprites/office.*`. The committed-atlas test and the palette and placement golden snapshots will change.
4. **Seed pattern to copy.** `db/migrations/20261207150000_map_items_chair_public.sql`: `create or replace` the full `map_items_seed` body (79 rows, in `LIBRARY_ITEMS` order, so `jukebox` sits between the `marker` and `partition` groups), plus a backfill with the `(built-in)` rename on name clashes and a conflict target on `(org_id, builtin_key)`. The previous image ignores builtin keys it does not know, so this stays expand-only.
5. **R6 building blocks exist.** Every table has `unique (org_id, id)` and composite FKs, including `rooms_org_id_key`. `orgQuery` and `OrgScope` in `src/server/http/org-scope.ts` are the scoped read path. There is no `src/server/music/` yet.

## Recommendations
- **R1.** Put the helpers in `src/server/music/tracks.ts` (first line `import "server-only"`):
  - `libraryBytesUsed(db, scope)`: `coalesce(sum(size_bytes),0)`, hidden rows included (D174).
  - `trackById(db, scope, id)`: returns the hidden flag and leaves filtering to the caller.

  Both go through `orgQuery`. Put the DTO type and limits (title 100, artist 100, formats, 1 GB) in `src/lib/music/`, so SIM-154 handlers and the UI (types only) share them without crossing layers.
- **Limit tests.** Add a music sql-sync test that asserts the migration's CHECK text equals the `src/lib/music` limits, like map-items does.
- **`music_tracks` (AC2).**
  - `drive_file_id` checked with `DRIVE_ID_RE` and unique per `(org_id, drive_file_id)`.
  - `licence_confirmed_by/at` and `uploaded_by/at` not null.
  - `hidden boolean not null default false`.
  - Index on `org_id` for the size sum.
  - Never deleted: playlist FKs to tracks use `on delete restrict`. Optionally a `before delete` trigger that raises, so "never deleted" is enforced in the database.
- **`jukebox_playlist_entries` (AC3).**
  - `(org_id, room_id)` references `rooms(org_id,id)` `on delete cascade`.
  - `(org_id, track_id)` references `music_tracks(org_id,id)`.
  - `check (position between 0 and 99)` together with unique `(org, room, position)` enforces the 100-entry cap in the database.
  - Make the position unique `deferrable initially deferred`. Otherwise SIM-154 reorders hit 23505 partway through an update unless they delete and re-insert.
- **`rooms.music_lounge`.** `boolean not null default false`. This is a metadata-only change on PG11+, so it is safe as an expand.
- **Hand-offs:**
  - SIM-157 (playback in memory) needs nothing from this schema except `trackById` (duration, ETag, hidden).
  - SIM-160 only reads and writes `music_lounge`.
  - The `jukebox_limit` check (at most one per room) belongs to the layout save ticket, not this one.

## Risks
- **High path:** the migration plus the full replacement of the seed function. Getting the row order wrong breaks the sql-sync test; a second name clash aborts the deploy by design.
- **Upload limit race:** two parallel uploads can both pass the 1 GB check. SIM-154 needs a per-org lock (for example `pg_advisory_xact_lock` on the org); note this in the plan.
- **Hidden tracks in playlists:** the schema does not stop SIM-154 from adding one. That has to be a check in the API, or a trigger here.
- **Large diff:** the sprite and atlas changes bloat the diff. Keep them in a separate commit inside the ticket.

## Open questions
- Should "never deleted" be enforced by a trigger or only by convention (OQ-154)?
- Is `position` dense (0..n-1, rewritten on every edit) or sparse? This changes the SIM-154 reorder SQL.
- Spec line 158 says playlist entries are deleted when their track is hidden. Is that done by SIM-154 in the same transaction (my assumption), or by a trigger on `hidden`?
- Palette label copy for the new group "music": the new group may need a label, if the editor shows group names at all.
