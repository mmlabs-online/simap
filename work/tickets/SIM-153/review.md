## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
Run on branch `claude/affectionate-babbage-22o0gc` at 642b254, code diff `27688e7..HEAD` (commits 79357d0, d6471cc).
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1727 files, no violations"
- `pnpm test`: exit 0, Test Files 688 passed | 1 skipped; Tests 7055 passed | 7 skipped (matches impl-log)
- `pnpm build`: exit 0
- `pnpm schema:check` (local PG 16 cluster, throwaway DB): exit 0, 327 pass, 0 FAIL; all section `32` checks, `11 SIM-153 jukebox ...`, `1 later run applies music`, `2 every FK includes org_id on both sides`, `2 every unique key/index except the id PK includes org_id` pass
- `pnpm test:db`: exit 0, Test Files 48 passed; Tests 755 passed (matches impl-log)
- Focused run `src/server/music`, `src/server/map-items/sql-sync.test.ts`, `src/lib/map-items/library.test.ts`, `scripts/sprites/committed-atlas.test.ts`: 5 files, 43 tests passed

### Acceptance criteria
- [x] 1. Migration applies forward-only on existing data, previous image keeps working — evidence: schema:check `1 later run applies music` and stage counts `11 orgs seeded before SIM-042 get 79 map items`; `db/migrations/20261208170000_music.sql` has no drop/rename/type change/update/delete of existing rows; `rooms.music_lounge boolean not null default false`; no non-test `select *`/`returning *`/`r.*` on rooms in `src/server` and no `insert into rooms values` without a column list (grep clean); unknown `jukebox` key dropped by `libraryItem` in the previous image.
- [x] 2. `music_tracks` checks and never deleted — evidence: schema:check `32 music_tracks title ''/101 code points (emoji)/outer space/artist 101/artist ''/format 'wav'/duration 0/size 0/drive id/etag refused (23514, named constraint)`, `32 title of 100 code points (emoji) and artist NULL accepted`, `32 music_tracks delete refused (55000 music_tracks_never_deleted)`; `src/server/music/sql-sync.test.ts` ties CHECK text to `MUSIC_LIMITS`, `MUSIC_FORMATS`, `DRIVE_ID_RE`.
- [x] 3. `jukebox_playlist_entries` uniques, room cascade, org-carrying FKs — evidence: schema:check `32 same (org, room, track) twice refused (23505 ..._pkey)`, `32 same (org, room, position) twice refused (23505 ..._org_room_position_key)`, `32 entry with org A room and org B track refused (23503)` and the reverse, `32 room delete removes its entries`, `32 position 100 and -1 refused`, both swap cases, FK-restrict backstop 23503.
- [x] 4. Every (seeded) org has exactly one `jukebox` row, new orgs too (A8 wording, approved by Ming with A1-A11) — evidence: schema:check `11 SIM-153 jukebox on pre-existing orgs ...`, `11 org created after the migration gets 79 map items on first member`, `11 second member adds none`; `map-items.db.test.ts` SIM-153 cases (new org; backfill once, re-run adds none, clash gives `jukebox (built-in)`); `sql-sync.test.ts › the SIM-153 backfill row equals the jukebox LIBRARY_ITEMS row` and latest-seed equals `LIBRARY_ITEMS` (79 rows).
- [x] 5. schema:check and test:db cover new tables, constraints and seed — evidence: section `32` in `scripts/schema-check.mjs`, `src/server/music/tracks.db.test.ts`, map-items SIM-153 DB cases; both suites green in my runs.
- [x] 6. (plan) `jukebox` placeable fixture with placeholder art — evidence: `library.test.ts › jukebox is a resizable 1 x 1 non-directional fixture in group music (SIM-153)`; `committed-atlas.test.ts` green (frame digests of all earlier frames unchanged, only `jukebox` new).
- [x] 7. (plan) Org-scoped read helpers — evidence: `src/server/music/tracks.ts` uses `orgQuery` with `org_id = $1` in both queries; `tracks.db.test.ts` (empty org 0, hidden included, other orgs ignored, > 2^31 exact, hit/miss/cross-org null/hidden returned/non-UUID null without querying); `tracks.test.ts` mapper.
- [x] 8. Checks green (R5) — see Checks.

Ming verification after merge (from plan.md, not verified here; the PR must carry them):
- Before release, on production: `select org_id, name from map_items where device_type_key(name) in ('jukebox', 'jukebox (built-in)');` — an org with both aborts the deploy with 23505 by design; rename one row first.
- After deploy, Admin: layout palette shows group `music` with `jukebox` (placeholder square), placeable 1x1 and resizable; User: a placed jukebox renders. Several jukeboxes per room are possible until the `jukebox_limit` ticket (A10).
- Assumptions A1-A11 are recorded as accepted in ticket.md; Ming re-confirms before SIM-154 if he wants any changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/server/music/tracks.ts` starts with `import "server-only"`, imports only `@/server/http/org-scope` and `@/lib/*`; `src/lib/music/types.ts` imports nothing; check:layers green.
- R2: one new forward-only expand migration, no edit to an applied file (`git diff --name-status` on `db/migrations`: only `A 20261208170000_music.sql`, `M README.md`); rollback note in header and README.
- R6: both new tables have `org_id not null`, composite org-leading keys and FKs; helper queries are scoped by `scope.orgId` via `orgQuery`; `music_lounge` is not read anywhere.
- R4: every changed file is in plan.md's file table (the editor snapshot was explicitly allowed); impl-log lists no out-of-plan files and none were found.
- R3, R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/schema-check.mjs` `1 later run applies music` matches any applied line containing "music"; `"20261208170000_music"` would be tighter.
- `src/server/music/tracks.ts:6,20` use `any` for row types; a `MusicTrackRow` type would document the pg shape (bigint `size_bytes` as string).
- `toTrackRecord` casts `format` without a guard; acceptable since the DB check restricts it.

### Follow-ups (out of scope)
- SIM-154: SHA-256 ETag computation, per-org upload lock for the 1 GB race, NFC/trim title and artist validators, hide path deleting playlist entries in the same transaction; inserts must not use the deferrable position key as an `on conflict` arbiter (A4).
- Expect rebase conflicts on `scripts/schema-check.mjs` and `db/migrations/README.md` if another 2026-12-08 migration lands first; keep this migration's timestamp newest.
