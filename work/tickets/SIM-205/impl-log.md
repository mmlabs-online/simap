## Attempt 1 — 2026-12-13

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261213140000_ai_call_log.sql` | New expand-only table `ai_call_log` (plan decision 1) |
| `db/migrations/README.md` | Migration entry |
| `scripts/schema-check.mjs` | "1 later run applies ai_call_log" and block 43 (columns, ops check, pkey, names, index) |
| `src/server/ai/limits.ts` | The limiter: `takeAiCall` (advisory lock, per-org), `checkAiGenerate`, `retryAfterS`, `aiRateLimited` |
| `src/app/api/org/ai-settings/models/route.ts`, `.../test/route.ts` | getPool (503 if none), `ai_key_probe` log for a typed key, limiter before key read |
| `src/app/api/rooms/[id]/layout/ai/size/route.ts` (POST) | `takeAiCall(size)` before the service |
| `src/app/api/rooms/[id]/layout/ai/generate/route.ts` | `checkAiGenerate` before the service |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | New code `ai_rate_limited` and its copy |
| `src/lib/layout-editor/ai-dialog.ts`, `src/ui/copy/layout-ai.ts` | Dialog key `rate_limited` |

### Tests added / changed
- `src/server/ai/limits.test.ts` (new, 10): retryAfterS, 429 shape, buckets, cap, per-org $1, generate order.
- `src/server/ai/limits.db.test.ts` (new, 8): window, expiry, size bucket, org isolation, 12 parallel = exactly 10, purge, generate daily and concurrent. Looped 10x: all green.
- Route tests: models, test, size-routes, generate-route (429, no key read / provider / service, order, log line; models typed key + no pool is now 503).
- `src/lib/api/fetch.test.ts`, `src/ui/copy/layout-ai.test.ts`, `src/lib/layout-editor/ai-dialog.test.ts`, `src/ui/ai-settings/AiSettingsView.test.tsx`.

### Checks (actual output summary)
Logs: /tmp/claude-0/s/530852725506/scratchpad/impl-SIM-205-*.log
- format:check: exit 0
- typecheck: exit 0
- check:layers: 2281 files, no violations
- test: 897 files passed | 1 skipped; 9331 tests passed | 7 skipped
- build: exit 0
- test:db (full): 78 files, 1213 tests passed
- migrate:smoke: migrate smoke ok; schema:check: schema check ok (43 checks pass)
- `pnpm migrate` on the local dev DB fails with "applied migration 20261211130000 is missing locally" (that DB holds migrations from another branch; not from this change). The new migration is applied by test:db and schema:check on throwaway databases.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
