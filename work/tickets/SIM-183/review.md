## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
Run on `ticket/SIM-183` (HEAD fff701d6). DB checks used a throwaway Postgres 16 from system binaries (docker not
available) on 127.0.0.1:54331, trust auth, stopped and deleted afterwards.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "1975 files, no violations".
- `pnpm test` — exit 0, 773 files passed / 1 skipped; 7869 tests passed / 7 skipped.
- `pnpm build` — exit 0.
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok", 0 fail lines; "1 later run applies music_track_tombstone" and all
  11 `32b` lines pass.
- `pnpm test:db` — exit 0, 62 files passed, 953 tests passed (matches impl-log).

### Acceptance criteria
- [x] 1. Forward-only and expand-safe — evidence: `db/migrations/20261210120000_music_track_tombstone.sql:20-34` has
  only `add column` (two nullable, no default; `source` not null with a constant default), `add constraint` and
  `create index`; no drop, rename, type change or row update. No non-test `select *` in `src/server/music/*.ts`
  (grep). The existing section 32 schema checks and the unchanged `src/server/music/*.db.test.ts` suites pass. Schema
  check "32b insert with the SIM-153 column list leaves deleted_at/deleted_by null and source 'admin'" passes.
  `library.db.test.ts:101` asserts the unchanged app insert gets `source = 'admin'`.
- [x] 2. `deleted_at`/`deleted_by` both null or both set — evidence: constraint at migration line 26; schema check
  "32b one-sided deleted_at refused", "32b one-sided deleted_by refused", "32b null/null and set/set accepted" pass;
  `tracks.db.test.ts` › "music_tracks tombstone" (refusal cases with constraint `music_tracks_deleted_check`, plus
  set/set with the "Sóng gió" title kept) passes in test:db.
- [x] 3. Rows are still never removed — evidence: the guard function and trigger in `20261208170000_music.sql:47-55`
  are untouched (that file is not in the diff); schema check "32b deleting a tombstoned track refused (55000
  music_tracks_never_deleted)" and `tracks.db.test.ts` › "a tombstoned track still cannot be deleted (55000)" pass.
- [x] 4. `migrate:smoke` and `schema:check` pass, `test:db` covers the constraint — evidence: the reviewer runs above.
- [x] 5. Index for the quota sums — evidence: schema check "32b music_tracks_org_member_live_idx is (org_id,
  uploaded_by, source) INCLUDE (size_bytes) WHERE (deleted_at IS NULL)" passes.
- [x] 6. `source` text not null default 'admin', limited to admin/lounge — evidence: schema checks "32b
  music_tracks.source is text, not null, default 'admin'", "32b source 'lounge' accepted", "32b source outside
  admin/lounge refused" ('guest' and 'Admin'), "32b source null refused (23502)" pass; `tracks.db.test.ts` ›
  "music_tracks source" passes.

Ming verification after merge (carry into the PR, from plan.md):
- After the release containing this migration deploys, the deploy log shows
  `20261210120000_music_track_tombstone.sql` applied with no `lock_timeout` failure.
- Release ordering: ship this migration before or with SIM-184; once tracks have been deleted, do not roll the image
  back past SIM-184 (the old image would list deleted tracks whose Drive files are gone).

Scope: the changed files are exactly the plan's list (migration, `db/migrations/README.md`,
`scripts/schema-check.mjs`, `tracks.db.test.ts`, `library.db.test.ts`) plus the ticket work files. The High path
(`db/migrations/**`) is named in the plan, and Ming approved the plan (ticket notes, batch 2026-12-10-1). No applied
migration is edited.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: a new forward-only, expand-only file; the applied SIM-153 migration is untouched. R6: no
new query, and the index leads with `org_id`. R1/R3/R7: no app code or config changes. R5: every constraint is
covered by schema-check and test:db.

### Blockers from review agents
None.

### Nits (do not block)
- `db/migrations/README.md:234`: the amended line is about 150 characters wide, while the rest of the file wraps at
  about 120. Reflowing the paragraph would match the surrounding style.
- `src/server/music/tracks.db.test.ts:523-525`: the "cannot be deleted" case matches only `code: "55000"`. Adding
  `constraint: "music_tracks_never_deleted"` would match the other cases. Schema-check already asserts the constraint
  name.

### Follow-ups (out of scope)
- SIM-184 / SIM-185 obligations as listed in plan.md Assumptions: add `deleted_at is null` to `libraryBytesUsed` and
  to every read, playlist-add and playback path; delete playlist entries in the same transaction as the tombstone;
  make lounge inserts set `source = 'lounge'`; add "delete frees quota" tests.
