## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/lib/points/music-charge.ts` (new) | Pure charge plan (price 0, points off, `price_changed` before `not_enough_points`), expectedPrice bounds |
| `src/server/points/music-charge.ts` (new) | Price read, member lock, `chargeMusic`, `preflightMusicCharge`, `refundQueueCharge` |
| `src/server/music/upload-id.ts` (new) | Deterministic upload track id (Q1 default) |
| `src/lib/music/lounge.ts` | `LoungeItem.paid` |
| `src/lib/validate/music.ts` | `validateLoungeAddBody`, `parseLoungeUploadQuery` (Admin upload parsers unchanged) |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `price_changed` code and copy |
| `src/server/music/lounge.ts` | Add charge flow, `checkInLocked` member lock mode + replay hook, `appendUploadedTrack` takes item id/paid and returns `{ queued, state }`, lock-order comment |
| `src/server/music/library.ts` | `storeTrack` preflight, in-tx replay by deterministic id, charge under the advisory lock; `findUploadReplay`; new refusal codes |
| `src/server/music/lounge-upload.ts` | Item id, requestId/expectedPrice, refund when not queued, `replayLoungeUpload` |
| `src/app/api/rooms/[id]/music/queue/route.ts`, `.../queue/upload/route.ts` | New body/query validators, opts passed, replay 200/404 before reservation |
| Tests: `music-charge.test.ts`, `upload-id.test.ts`, `lounge.test.ts`, `validate/music.test.ts`, `queue-routes.test.ts`, `upload-route.test.ts`, `lounge.unit.test.ts`, `lounge.db.test.ts`, `lounge-upload.db.test.ts` | R5 as listed in the plan |

### Tests added / changed
- `src/lib/points/music-charge.test.ts` (6 cases), `src/server/music/upload-id.test.ts`, `src/lib/music/lounge.test.ts › paid`, `src/lib/validate/music.test.ts › lounge charge validators` (3 cases).
- Route tests: opts passed / 400 / refusals pass-through (queue); replay 200, in-tx replay, deleted 404, bad query 400, price codes (upload).
- `lounge.unit.test.ts`: not-queued append, item id and paid kept; signature and `paid: 0` edits.
- `lounge.db.test.ts › add: charge (PTS-12)` (9 cases) and `lounge-upload.db.test.ts › upload: charge (PTS-12)` (8 cases), all as named in the plan.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: clean; "check-layers: 2091 files, no violations"
- test: Test Files 819 passed | 1 skipped; Tests 8372 passed | 7 skipped
- test:db (local Postgres 16): Test Files 66 passed (66); Tests 1082 passed (1082)
- build: exit 0

### SIM-194 name check
SIM-194 names matched the plan: sources `music_upload`, `music_queue`, `music_refund` in `src/lib/points/sources.ts`, columns `music_upload_price`, `music_queue_price` (migration 20261211120000). No difference.

### Plan adaptations (no behaviour change)
- `addToLounge` and `uploadToLounge` take `opts` before `deps`/`lounge`; `appendUploadedTrack` takes `item: { id, paid }` (one object instead of two args).
- `uploadMemberTrack` takes an optional `{ id, charge }` and returns `{ dto, replay, paidQueue }`; `findUploadReplay` returns the library track DTO (uploader name joined) so the route's early replay needs no reservation.
- An in-tx replay of a track deleted meanwhile answers 404 (A7).
- `library.test.ts` needed no edit (charge is optional).
- Parallel DB tests use two room queues/stores for one room (two instances) because one member is checked in to one room only; the member row lock is what serialises them.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `pnpm test:db` ignores extra args; run vitest with `-c vitest.db.config.ts <file>` for a single file.
- SIM-197 may switch `readMusicPrices` to `readPointsSettings` (plan A3).

### Scope self-check
- Could the diff be smaller? No; every production file is in the plan.
- Diff size: about +1040 / -120 lines including about 600 test lines.
