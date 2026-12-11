## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261211150000_chat_images.sql` | New. Expand step: `has_image`, `request_id`, `not valid` checks, partial unique index, `chat_image` table, storage external, covering index (plan C1-C5). |
| `db/migrations/20261211150100_chat_images_validate.sql` | New. Validates both checks, drops the old body check, renames v2 to `chat_message_body_check` (C1). |
| `db/migrations/README.md` | Chat images entry appended after Music costs. |
| `scripts/schema-check.mjs` | Stages 4 and 5, the two "1 ..." checks, section 40 (`laterOnly` now includes stage 4/5 lines so existing "1 later run applies" checks keep working). |
| `src/server/chat/chat-images-schema.db.test.ts` | New DB test: previous image's unsend, list, deleteRoom, disableRoom, text-post sweep, cross-org FK against image rows. |

### Tests added / changed
- schema-check: stage 4/5 window checks (6), `1 stage 5 applies chat_images`, `1 later run applies chat_images_validate`, 32 `40 ...` checks (body, catalogue, image, request, cascade, cross-org).
- `src/server/chat/chat-images-schema.db.test.ts`: 6 tests (unsend keeps has_image, list, deleteRoom, disableRoom, 7-day sweep, cross-org 23503).

### Checks (actual output summary)
Local throwaway Postgres 16, `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap` inline.
- pnpm migrate: applied both new files; second run "up to date".
- pnpm migrate:smoke: "migrate smoke ok".
- pnpm schema:check: "schema check ok" (no FAIL lines).
- pnpm test:db: Test Files 69 passed (69), Tests 1124 passed (1124).
- format:check: all matched files use the correct format.
- typecheck: exit 0.
- check:layers: 2142 files, no violations.
- test: Test Files 838 passed | 1 skipped (839); Tests 8609 passed | 7 skipped (8616).
- build: exit 0.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Deviation from plan wording: check `40 window: image row with body 'x' refused` accepts either `chat_message_body_v2_check` or `chat_message_body_check` as the constraint (Postgres reports whichever check fails first).
- SIM-203 should return 409/422 when a replayed request id belongs to a message in another room (plan, choices note).

### Scope self-check
- Could the diff be smaller? No; the volume is repetitive check blocks and the declarative SQL.
- Diff size: +691 / -1 lines (mostly schema-check, README, test, SQL).
