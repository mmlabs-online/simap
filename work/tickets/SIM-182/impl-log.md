## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| src/lib/music/types.ts | shared per-file constant 10 -> 15 MB |
| src/server/drive/client.ts | DRIVE_LARGE_MAX_BYTES 15 MB, else createFile clamp fails 15 MB uploads (in plan) |
| src/server/drive/client.test.ts | assert Drive cap >= MUSIC_LIMITS.fileBytes |
| src/app/api/music/music-routes.test.ts | refusal boundary 15 MB + 1; new exact 15 MB acceptance |
| src/server/music/library.test.ts | maxBytes uses the constant |
| src/ui/music/music-state.test.ts | pickFile boundary, copy contains "15 MB" |
| src/ui/copy/api.ts | hard-coded "10 MB" -> "15 MB" |

### Tests added / changed
- music-routes.test.ts › POST accepts a body of exactly 15 MB (new); POST refusals (big = 15 MB + 1)
- client.test.ts › DRIVE_LARGE_MAX_BYTES is not below the music per-file cap (new)
- library.test.ts › maxBytes; music-state.test.ts › pickFile (+ copy assertions)

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: no violations
- format:check: all files correct
- test: 773 files passed, 7871 tests passed, 7 skipped
- build: exit 0

### Out-of-plan files
None

### Follow-ups (noticed, not done)
- Production reverse proxy body limit must allow 15 MB (Ming verification).

### Scope self-check
- Could the diff be smaller? no
- Diff size: small (about +40 / -10)
