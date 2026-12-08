## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261208120000_presence_status.sql` | New nullable `status_key` + CHECK (R2, expand only) |
| `scripts/schema-check.mjs` | Section 14: nullable, four keys accepted, `'x'` refused |
| `src/lib/presence/status.ts` (new), `types.ts`, `whos-here.ts` | Keys, pure helpers, `status` on the DTOs and rows |
| `src/lib/validate/presence.ts`, `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `validateStatus`, `invalid_status` |
| `src/lib/sprites/tag-layout.ts` | `STATUS_W`, `extra` width so tags with an icon do not overlap |
| `src/server/presence/{sql,presence,read,end}.ts` | Read `status_key`; `setPresenceStatus` (no audit, `notifyRoom`); clear on reopen, check-out, D82 end |
| `src/app/api/me/presence/status/route.ts` (new) | `PUT` with `withAuth({ tier: "user" })` |
| `src/ui/presence/StatusIcon.tsx` (new) | Four distinct inline SVG shapes (D45, D98) |
| `src/ui/checkin/{PresenceStatusPicker,usePresenceStatus,presence-api,WhosHere,CheckinPage}.ts(x)` | Picker in the Online tab, API call, icon + text in the list, separate `statuses` memo |
| `src/ui/roomlayout/{RoomMap,SeatOverlay}.tsx`, `src/ui/copy/{presence,roomlayout}.ts` | Icon in the name tag, status in the seat `aria-label`, copy (D36) |
| `docs/spec-v1.md` | §4 Presence row: optional status |

### Tests added / changed
- `src/lib/validate/presence.test.ts › validateStatus` (3 tests); `src/lib/presence/status.test.ts` (4)
- `src/lib/presence/whos-here.test.ts`, `src/lib/sprites/tag-layout.test.ts` (2), `src/ui/presence/StatusIcon.test.tsx`
- `src/ui/checkin/PresenceStatusPicker.test.tsx` (3), `WhosHere.test.tsx`, `presence-api.test.ts` (2)
- `src/ui/roomlayout/SeatOverlay.test.tsx` (2), `src/app/api/me/presence/status/route.test.ts` (6)
- `src/server/presence/presence.db.test.ts` (9, new describe "status (PRE-10)"): written, NOT run locally (no Postgres)
- Fixture fixups (`status: null`): `checkin-popup.test.ts`, `move.test.ts`, `open-tags.test.ts`, `seat-presence.test.ts`

### Checks (actual output summary)
- typecheck: `pnpm typecheck` clean; `pnpm check:layers`: 1672 files, no violations
- format:check: all matched files use the correct format
- test: 664 files passed, 1 skipped; 6851 tests passed, 7 skipped
- build: `pnpm build` exit 0
- test:db / schema:check / migrate:smoke: NOT run. `docker compose -f compose.dev.yml up -d` failed (no Docker daemon in this sandbox, no local Postgres). They run in CI; the DB tests and the schema-check additions are unverified until then.
- Manual two-browser check: not done (no DB, no dev server run); left for Ming/reviewer.

### Out-of-plan files
None beyond the plan's "type fixups" row.

### Follow-ups (noticed, not done)
- Optional contract migration: CHECK `status_key is null or checked_out_at is null` once this image is live (plan, Data model).
- Followed characters shown by `FollowTags` (off-seat) get no status icon (plan assumption); the Online list still shows it.

### Scope self-check
- Could the diff be smaller? No; schema, API and UI ship together per plan.
- Diff size: see `git diff --stat` of the commit.
