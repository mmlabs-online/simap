Status: READY

# Plan — SIM-183: Music schema: track delete tombstone

Revision 2 (2026-12-10, batch 2026-12-10-1): Ming approved the plan and accepted the Q8 default. The same migration also
adds `music_tracks.source` (`'admin'` / `'lounge'`). The quota index now carries `source` (see *Data model*, "Index
decision").

## Scope summary
- `docs/spec-v1.md` line 157, data model row MusicTrack: "... hidden (yes/no), deleted at and by (optional; D177,
  OQ-182)" and "Deleted (D177, Ming 2026-12-09; amends OQ-154): by default a tombstone, the Drive file is removed, the
  size no longer counts, every list, read and audio GET treats it as not found (404) and the delete is never undone
  (OQ-182)."
- `docs/spec-v1.md` lines 1849-1853, PRE-13 *Delete*: "In one transaction the track is tombstoned (`deleted at`,
  `deleted by`; title, artist, uploader and licence fields kept for the audit trail) and its playlist entries are
  deleted".
- `docs/spec-v1.md` line 1842-1843, PRE-13 *Library limit*: "Admin and member uploads and hidden tracks included (their
  files are kept), deleted tracks not".
- `docs/spec-v1.md` lines 3046-3048, OQ-179 (answered, D177): "at most 100 MB of own tracks per member inside the org's
  1 GB, hidden included, deleted not (409 `member_quota`)". This is the per-member sum the index serves (SIM-185).
- `docs/spec-v1.md` lines 3061-3065, OQ-182 (answered, D177): "a soft-delete tombstone (`deleted at`, `deleted by`;
  metadata kept, never shown, never undone)".
- `docs/spec-v1.md` lines 3068-3069, OQ-183 (answered, D177): "keep hide (reversible, keeps the file and quota) beside
  delete (permanent, frees quota)". So `hidden` stays and is independent of the tombstone.
- Ming, 2026-12-10 (batch 2026-12-10-1, Q8 default accepted): "the same migration also adds `music_tracks.source text
  not null default 'admin' check (source in ('admin','lounge'))` (expand-safe: old image inserts get 'admin'). SIM-185
  will insert 'lounge' and compute member_quota as live tracks with `uploaded_by = sub and source = 'lounge'`."
- CLAUDE.md R2: "Every schema change ships with a reviewed forward-only SQL migration (... expand then contract, so the
  previous image keeps working); never edit an applied migration (D3)."
- Ticket scope: the two nullable columns, the guard adjusted only as far as needed (rows still never removed), and the
  `(org_id, uploaded_by)` index if needed. Plus the `source` column (Ming, above).

This ticket only adds schema. No app code reads or writes the new columns. That is SIM-184 (delete) and SIM-185
(member upload, `source = 'lounge'` and quota).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The migration is forward-only and expand-safe: the previous image keeps working with the new columns. | Read the migration: it only uses `add column` (two nullable with no default; `source` not null with a constant default, which is metadata-only on PG 11+ and fills every old insert), `add constraint` and `create index`, with no drop, rename, type change or row update. `grep -n "select \*" src/server/music/*.ts` (non-test) shows nothing, because every music query uses an explicit column list (`tracks.ts`, `library.ts` COLS, `lounge.ts`). Schema-check "32 ..." checks still pass: they insert with the old column list through `newTrack`. New check "32b insert with the SIM-153 column list leaves deleted_at/deleted_by null and source 'admin'". `library.db.test.ts` upload test asserts `row.source === "admin"` (the current app insert at `library.ts:141` does not name `source`). The existing `src/server/music/*.db.test.ts` suites pass unchanged in `pnpm test:db`. |
| 2 | `deleted_at`/`deleted_by` are both null or both set (check constraint). | Schema-check "32b one-sided deleted_at refused (23514 music_tracks_deleted_check)", "32b one-sided deleted_by refused (23514 ...)" and "32b null/null and set/set accepted". `tracks.db.test.ts` › "music_tracks tombstone" cases (see Tests). |
| 3 | Rows are still never removed from `music_tracks`. | Existing check "32 music_tracks delete refused (55000 ...)" plus new "32b deleting a tombstoned track refused (55000 music_tracks_never_deleted)". `tracks.db.test.ts` › "a tombstoned track still cannot be deleted". The diff does not touch `music_tracks_guard_delete` or `music_tracks_never_deleted_trg`. |
| 4 | `pnpm migrate:smoke` and `pnpm schema:check` pass; `pnpm test:db` covers the constraints. | The implementer runs all three against the local compose Postgres and records the output in impl-log. CI runs `pnpm test:db`. Also the standard checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`). |
| 5 | (Ticket scope item 3) Index support for the per-member quota sum and the org-wide used-size sum. | Schema-check "32b music_tracks_org_member_live_idx is (org_id, uploaded_by, source) INCLUDE (size_bytes) WHERE (deleted_at IS NULL)". This compares the `pg_indexes.indexdef` substring, in the style of the existing index checks. |
| 6 | (Ming Q8) `music_tracks.source` is `text not null default 'admin'`, limited to `'admin'` / `'lounge'`. | Schema-check "32b music_tracks.source is text, not null, default 'admin'", "32b source 'lounge' accepted", "32b source outside admin/lounge refused (23514 music_tracks_source_check)", "32b source null refused (23502)". `tracks.db.test.ts` › "music_tracks source" cases (see Tests). |

## Ming verification after merge
- When the release that contains this migration is deployed, check that the deploy log shows
  `20261210120000_music_track_tombstone.sql` applied, with no `lock_timeout` failure.
- Release ordering (consult risk "Rollback after deletes exist"): try to ship this migration in a release before, or
  with, the SIM-184 write path. Do not roll the image back to a version older than SIM-184 once tracks have been
  deleted. The old image does not filter `deleted_at`, so it would list deleted tracks whose Drive files are gone. The
  migration on its own is safe to roll back across. The same holds for `source`: an image older than SIM-185 ignores it,
  so rolling back across SIM-185 only stops the member quota being checked.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261210120000_music_track_tombstone.sql` | New. Adds the two tombstone columns, the `source` column, the two check constraints and the partial covering index (see Data model). | Ticket scope items 1 and 3; Ming Q8; R2 | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Amend the Music entry at lines 233-235: "Tracks are never deleted" becomes "Tracks are never removed; Delete is a tombstone (SIM-183)". Add a new SIM-183 entry after the Announcements entry (ends line 294) with the columns, the `source` note, the expand note, the rollback note, the release-ordering note and the SIM-184 / SIM-185 obligations. | Keeps the migration log accurate (consult rec. 3, 6) | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | (a) Section 1: add `check("1 later run applies music_track_tombstone", ...)` after line 267, in the pattern of lines 252-267. (b) New checks labelled `32b` inside the section 32 block (starts line 3026), before its closing `}` at line 3280, so they reuse `newTrack`, `actor`, `trackCols` and `q`/`tx`/`refused`. | AC 1-3, 5, 6 | No |
| `src/server/music/tracks.db.test.ts` | Add `describe("music_tracks tombstone", ...)` and `describe("music_tracks source", ...)` blocks that use the existing `insertTrack` helper (lines 17-38) and `pool`. | AC 2, 3, 6 via `pnpm test:db` | No |
| `src/server/music/library.db.test.ts` | Add one assertion `expect(row.source).toBe("admin")` after line 100 in the existing upload test. | AC 1: the real admin upload insert (unchanged) gets `'admin'` | No |

Do not edit `db/migrations/20261208170000_music.sql`. It has been applied (R2/D3). Its comment on line 12 ("Rows are
never deleted (hidden = true instead)") stays as history, and the README carries the amendment.

## Data model / migration
`db/migrations/20261210120000_music_track_tombstone.sql`:

```sql
-- SIM-183 (PRE-13 Delete, D177, OQ-179, OQ-182, OQ-183; Ming 2026-12-10 Q8): soft-delete tombstone and upload source
-- on music_tracks. Expand-only: two nullable columns without a default and one not-null column with a constant default
-- (all metadata-only on PG 11+, no rewrite), two check constraints that every existing row satisfies (null/null,
-- 'admin'), and one partial index. No drop, rename, type change, or update or delete of existing rows, so the previous
-- image keeps working: every music query lists its columns, so it never sees deleted_at / deleted_by / source, and its
-- inserts (admin uploads, the only kind it has) get source 'admin' from the default.
-- The index is a plain CREATE INDEX (the migrator runs each file in a transaction, so CONCURRENTLY is not possible);
-- music_tracks is small and lock_timeout bounds the wait.
-- The never-deleted guard (music_tracks_never_deleted_trg) is unchanged: a tombstone is an UPDATE, rows are never removed.
-- Rollback: forward-only (R2). To withdraw the feature a later migration drops the index, the constraints and the
-- columns. Once tracks have been tombstoned (SIM-184), do not roll the image back past SIM-184: the older image would
-- list deleted tracks whose Drive files are gone.

set local lock_timeout = '5s';

-- Tombstone: deleted_by is the deleting member's sub claim, without a foreign key (like uploaded_by and
--    licence_confirmed_by). Both are set together, by the delete API (SIM-184); the delete is never undone (app rule).
-- Source: who added the track. 'admin' = Admin library upload (PRE-13, every existing row); 'lounge' = member upload
--    in a Music Lounge (SIM-185), the only tracks that count toward the 100 MB member quota (OQ-179).
alter table music_tracks
  add column deleted_at timestamptz null,
  add column deleted_by uuid null,
  add column source text not null default 'admin';

alter table music_tracks
  add constraint music_tracks_deleted_check check ((deleted_at is null) = (deleted_by is null)),
  add constraint music_tracks_source_check check (source in ('admin', 'lounge'));

-- Live bytes per member (member quota: org_id = $1 and uploaded_by = $2 and source = 'lounge' and deleted_at is null,
--    SIM-185) and per org (library limit: org_id = $1 and deleted_at is null, OQ-153 / SIM-184); both are index-only
--    scans. Queries must repeat `deleted_at is null` to use it. Hidden tracks stay in it: their files are kept and
--    still count.
create index music_tracks_org_member_live_idx on music_tracks (org_id, uploaded_by, source) include (size_bytes)
  where deleted_at is null;
```

| Object | Definition |
|---|---|
| `music_tracks.deleted_at` | `timestamptz`, null, no default |
| `music_tracks.deleted_by` | `uuid`, null, no default, no FK (a sub claim, the same pattern as `uploaded_by`) |
| `music_tracks.source` | `text`, not null, default `'admin'` |
| `music_tracks_deleted_check` | `check ((deleted_at is null) = (deleted_by is null))` |
| `music_tracks_source_check` | `check (source in ('admin', 'lounge'))` |
| `music_tracks_org_member_live_idx` | `(org_id, uploaded_by, source) include (size_bytes) where deleted_at is null` |
| Guard trigger / function | Unchanged |
| `music_tracks_org_drive_file_key` | Unchanged. It stays valid for tombstones: Drive ids are not reused, and the tombstone keeps the file reference for the clean-up log. |

**Index decision** (Ming asked whether the partial quota index should include `source`):
- Rejected: `(org_id, uploaded_by) include (size_bytes) where deleted_at is null and source = 'lounge'`. The org-wide
  used-size sum (`org_id = $1 and deleted_at is null`, admin and lounge tracks together, PRE-13) cannot use an index
  whose predicate drops admin rows, so it would need a second index.
- Rejected: two indexes (one `source = 'lounge'` partial for the member sum, one for the org sum). Two indexes on a
  table of at most a few hundred rows per org is write cost with no read gain.
- Chosen: one partial index with `source` as the third key column, `(org_id, uploaded_by, source) include (size_bytes)
  where deleted_at is null`. The member sum has equality on all three keys (index-only scan over just that member's
  lounge rows). The org sum uses the `org_id` prefix (index-only scan over the org's live rows). `source` has only two
  values, so it is cheap as a trailing key. The column is not null, so no `is not null` predicate is needed.

Downgrade: forward-only. A later migration would `drop index music_tracks_org_member_live_idx`, `drop constraint
music_tracks_source_check`, `drop constraint music_tracks_deleted_check`, then `drop column source, drop column
deleted_by, drop column deleted_at`, and only after the app stops reading and writing them (contract step).

## API contract
None. There is no endpoint change: the delete API is SIM-184 and member upload is SIM-185.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/schema-check.mjs` › "1 later run applies music_track_tombstone" | The migration is picked up by the migrator run |
| `scripts/schema-check.mjs` › "32b music_tracks.deleted_at (timestamptz) and deleted_by (uuid) exist, nullable, no default" | Column shape (`information_schema.columns`: `is_nullable = 'YES'`, `data_type` `timestamp with time zone` / `uuid`, `column_default is null`) |
| `scripts/schema-check.mjs` › "32b music_tracks.source is text, not null, default 'admin'" | AC 6. `information_schema.columns`: `data_type = 'text'`, `is_nullable = 'NO'`, `column_default = '''admin''::text'` |
| `scripts/schema-check.mjs` › "32b insert with the SIM-153 column list leaves deleted_at/deleted_by null and source 'admin'" | AC 1, 6: expand-safety, since the old insert shape (`newTrack`, `trackCols`) still works and gets the default |
| `scripts/schema-check.mjs` › "32b source 'lounge' accepted" | AC 6, positive case. Insert with `trackCols` plus `source` inside a rolled-back `tx` |
| `scripts/schema-check.mjs` › "32b source outside admin/lounge refused (23514 music_tracks_source_check)" | AC 6. Try `'guest'` and `'Admin'` (case matters) |
| `scripts/schema-check.mjs` › "32b source null refused (23502)" | AC 6. `update ... set source = null` on a fresh track inside `tx` |
| `scripts/schema-check.mjs` › "32b one-sided deleted_at refused (23514 music_tracks_deleted_check)" | AC 2. Use `update ... set deleted_at = now()` on a fresh track inside `tx` |
| `scripts/schema-check.mjs` › "32b one-sided deleted_by refused (23514 music_tracks_deleted_check)" | AC 2 |
| `scripts/schema-check.mjs` › "32b null/null and set/set accepted (insert and update)" | AC 2, positive case |
| `scripts/schema-check.mjs` › "32b deleting a tombstoned track refused (55000 music_tracks_never_deleted)" | AC 3. Tombstone first, then `delete`, in one rolled-back `tx` |
| `scripts/schema-check.mjs` › "32b music_tracks_org_member_live_idx is (org_id, uploaded_by, source) INCLUDE (size_bytes) WHERE (deleted_at IS NULL)" | AC 5. `pg_indexes.indexdef` includes `(org_id, uploaded_by, source) INCLUDE (size_bytes) WHERE (deleted_at IS NULL)` |
| `src/server/music/tracks.db.test.ts` › "music_tracks tombstone › a new track has deleted_at and deleted_by null" | AC 1, 2 |
| `src/server/music/tracks.db.test.ts` › "music_tracks tombstone › refuses deleted_at without deleted_by (23514)" | AC 2. `rejects.toMatchObject({ code: "23514", constraint: "music_tracks_deleted_check" })` |
| `src/server/music/tracks.db.test.ts` › "music_tracks tombstone › refuses deleted_by without deleted_at (23514)" | AC 2 |
| `src/server/music/tracks.db.test.ts` › "music_tracks tombstone › accepts both set and keeps title, artist, uploader and licence fields" | AC 2. The spec says "metadata kept". Use the Vietnamese title `"Sóng gió"` (Domain focus: diacritics) |
| `src/server/music/tracks.db.test.ts` › "music_tracks tombstone › a tombstoned track still cannot be deleted (55000)" | AC 3 |
| `src/server/music/tracks.db.test.ts` › "music_tracks source › an insert without source gets 'admin'" | AC 1, 6. `insertTrack` uses the SIM-153 column list |
| `src/server/music/tracks.db.test.ts` › "music_tracks source › accepts 'lounge'" | AC 6. `update music_tracks set source = 'lounge'` on an inserted track, read back |
| `src/server/music/tracks.db.test.ts` › "music_tracks source › refuses other values (23514)" | AC 6. `rejects.toMatchObject({ code: "23514", constraint: "music_tracks_source_check" })` for `'guest'` |
| `src/server/music/library.db.test.ts` › existing upload test, new assertion `row.source === "admin"` | AC 1: the unchanged app insert (`library.ts:141`) gets the default |

Domain focus edge cases: empty/null fields are the null/null, one-sided and set/set cases above plus `source = null`;
diacritics are the title round-trip. UTC vs UTC+7 does not apply here, because `deleted_at` is a `timestamptz` instant.
Pagination does not apply.

## Approach
1. Write the migration exactly as shown in *Data model*. Keep the `set local lock_timeout = '5s'` header line, as in
   the SIM-153 migration.
2. Run `docker compose -f compose.dev.yml up -d`, then `pnpm migrate:smoke` and `pnpm schema:check` after adding the
   schema-check items (section 1 line after line 267, then the `32b` checks at the end of the section 32 block, before
   line 3280). Reuse `newTrack(A.org)`, `trackCols` and `refused(await tx(...), code, constraint)`. Use a fresh track
   for each mutating check, or run it inside a rolled-back `tx`, so later section 32 checks are not affected.
3. Add the `describe("music_tracks tombstone")` and `describe("music_tracks source")` blocks to `tracks.db.test.ts`.
   Update with plain SQL through `pool`, and use `randomUUID()` for `deleted_by`. Add the one `source` assertion to
   `library.db.test.ts`. Run `pnpm test:db`.
4. Amend `db/migrations/README.md`: change the Music entry sentence at lines 233-235, and add the SIM-183 entry at the
   end (after the Announcements entry). The entry should cover: the tombstone columns and constraint; `source`
   (`admin` default for every existing row and old-image insert, `lounge` written only by SIM-185, check constraint);
   the partial index with `source` as third key, which sums it serves, and that queries must repeat
   `deleted_at is null`; that the guard is unchanged; expand-only and the previous image ignoring the columns; the
   rollback note and release ordering; that SIM-184 deletes playlist entries in the same transaction as the tombstone
   (the FK is `on delete restrict` and the row survives, so the DB does not force it); and that tombstone immutability
   ("never undone") and "a deleted track is 404 / cannot be added" are app rules (SIM-184).
5. Run the standard Checks.

Rules:
- R2: a new forward-only, expand-only file; the applied SIM-153 migration is untouched.
- R6: no new query. The index leads with `org_id`, so org-scoped sums use it.
- R1, R7: no app code changes.
- R3: no config.
- R5: schema-check and test:db cover every constraint.

## Specialist input used
From `consult-database-optimizer.md`:
- Rec. 1 (migration: nullable columns without default or FK, check `(deleted_at is null) = (deleted_by is null)`,
  `lock_timeout`, plain add with no `NOT VALID`): **adopted**. Every row is null/null and the table is small. The same
  reasoning covers `source` (constant default, every row `'admin'`, plain validated check).
- Rec. 2 (partial covering index `(org_id, uploaded_by) include (size_bytes) where deleted_at is null`, no
  `CONCURRENTLY`, no index on `deleted_*`): **adopted, extended** with `source` as a third key column after Ming's Q8
  answer (see *Index decision*). It still serves both the SIM-185 member sum and the SIM-184 org sum.
- Rec. 3 (leave the guard untouched; amend only the README): **adopted**. A tombstone is an UPDATE.
- Rec. 4 (DB trigger for "never undone"): **rejected for this ticket**, with the decision recorded under Assumptions.
  It widens an S ticket, and SIM-184's app code owns delete behaviour. Ming approved the plan with this default.
- Rec. 5 (tests): **adopted**. "Update the later-run list" applies to `scripts/schema-check.mjs` section 1, because
  `scripts/migrate-smoke.mjs` does not enumerate migration names.
- Rec. 6 (README and header notes, including the playlist-entry obligation for SIM-184): **adopted**.
- Risks (rollback after deletes, missing predicate, tombstoned track added to a playlist): carried into the header, the
  README, *Ming verification* and *Assumptions* for SIM-184 / SIM-185.

## Assumptions
- **"Never undone" is enforced in app code (SIM-184), not by a DB trigger.** Consult default for open question 1,
  approved by Ming with the plan (2026-12-10). Nothing in the DB stops `update ... set deleted_at = null, deleted_by =
  null` or a tombstoned track being added to a playlist. SIM-184's plan must make every music read, write and add path
  filter or refuse `deleted_at is not null` (404 `not_found`), and cover "a re-sent delete changes nothing".
- **Partial covering index with `source`** instead of the ticket's plain `(org_id, uploaded_by)`. It is a superset;
  SIM-185's 100 MB member quota needs it (see *Index decision*).
- **`source` is immutable in practice but not DB-enforced.** Nothing updates it today; SIM-185 sets it only on insert.
  No trigger, in line with the "never undone" choice above.
- **Every existing row is an Admin upload**, so the `'admin'` default is correct for the backfill: before SIM-185 the
  only insert path is the Admin library upload (`library.ts:141`, PRE-13).
- **Obligations for later tickets in batch 2026-12-10-1:**
  - SIM-184 must change `libraryBytesUsed` (`src/server/music/tracks.ts:39-46`) to add `and deleted_at is null` (PRE-13
    "deleted tracks not"; org sum, admin and lounge together, no `source` filter). It must make `trackById` and the
    library, lounge and playback queries treat tombstones as not found, and delete playlist entries in the same
    transaction as the tombstone.
  - SIM-185 must insert member uploads with `source = 'lounge'`, and its member sum must be
    `where org_id = $1 and uploaded_by = $2 and source = 'lounge' and deleted_at is null` (Ming 2026-12-10).
  - Both need a "delete frees quota" test.
  - This ticket changes none of those queries. Until SIM-184 ships no row can be tombstoned, and until SIM-185 ships
    every row is `'admin'`, so nothing changes in behaviour.
- `deleted_by` is the deleter's Identity `sub` (a uuid). That includes the memberless D86 super-admin, who still has a
  `sub`. This follows the `uploaded_by` and `licence_confirmed_by` pattern, with no FK to `members`.
- Migration name `20261210120000_music_track_tombstone.sql` sorts after the latest in the tree
  (`20261210100000_announcements.sql`, SIM-179).
- **Hotspots:**
  - SIM-179 (announcements schema) is now in the tree: its section 1 line (lines 264-267), section 36 and README entry
    exist, so this ticket appends after them. Any other open schema ticket that appends to `scripts/schema-check.mjs`
    section 1 or the README end will conflict at the same append points.
  - SIM-184 and SIM-185 (PLANNING, same batch) will edit `src/server/music/tracks.ts` and probably
    `tracks.db.test.ts` and `library.db.test.ts`. This ticket appends two `describe` blocks to `tracks.db.test.ts` and
    one assertion to `library.db.test.ts` only.

## Blocking questions
None. Ming approved the plan on 2026-12-10 (batch 2026-12-10-1) with the defaults: "never undone" in app code
(SIM-184), the partial covering index, and Q8 (`source` column in this migration). The only new choice, adding
`source` as the third index key, is decided above and does not need Ming.

## Split proposal
None. The diff is about 35 lines of SQL, about 120 lines of schema-check, about 80 lines of test and about 20 lines of
README.
