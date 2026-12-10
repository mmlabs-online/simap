
## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261210120000_music_track_tombstone.sql` | New migration exactly as in plan (AC 1-3, 5, 6) |
| `db/migrations/README.md` | Music entry amended; SIM-183 entry added |
| `scripts/schema-check.mjs` | Section 1 line and `32b` checks (11 checks) |
| `src/server/music/tracks.db.test.ts` | `music_tracks tombstone` and `music_tracks source` describes |
| `src/server/music/library.db.test.ts` | `row.source === "admin"` assertion |

### Tests added / changed
- schema-check: "1 later run applies music_track_tombstone" and the 32b checks listed in the plan (the "null/null and set/set" check covers the set/set update; null/null is covered by the insert check).
- tracks.db.test.ts: 5 tombstone cases, 3 source cases. library.db.test.ts: source assertion.

### Checks (actual output summary)
- Local Postgres 16 started from system binaries (docker unavailable), throwaway on port 54329, stopped afterwards.
- migrate:smoke: "migrate smoke ok"; schema:check: "schema check ok" (all 32b pass lines present).
- test:db: 62 files, 953 tests passed.
- typecheck, check:layers, format:check, test, build: exit 0.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-184 / SIM-185 obligations are as listed in plan Assumptions.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +210 / -1 lines plus the 36-line migration.
