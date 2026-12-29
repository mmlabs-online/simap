## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0.
- lint / typecheck: `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0.
- test: `pnpm test` — exit 0; 1125 files passed, 1 skipped; 12288 tests passed, 7 skipped (same as impl-log).
- build: `pnpm build` — exit 0.
- db integration: `pnpm test:db` — exit 0; 116 files, 2054 tests passed (same as impl-log).
- `pnpm schema:check` — exit 0; 786 pass lines, 0 FAIL, "schema check ok".
- Database: throwaway local PostgreSQL 16.16 (UTF-8, C.utf8, `postgres` user), stopped and deleted afterwards. CI uses 17.

### Acceptance criteria
- [x] Expand-only migration seeds `scene.tet` for every existing and new org — evidence: the SQL has only `create or replace function` and one `insert`; a diff against `20261229110000_tug.sql:124-249` shows the seed body gains exactly one row. It sorts last and `origin/main` has nothing newer. `sql-sync.test.ts`, `library.test.ts`, `item-spec.test.ts` pass; `map-items.db.test.ts` covers a new org, a repeated backfill and the " TẾT  Corner " clash; schema:check "11 SIM-297: an org seeded before the migration has scene.tet named 'Tết corner' (3x2)" passes. The name is NFC in SQL and TypeScript.
- [x] Shows in the layout palette with its preview; can be placed in rooms and lobbies — evidence: `palette.test.ts` (group decor), `layout.db.test.ts` SIM-297 case (saves in two rooms and a lobby), `committed-atlas.test.ts` (the preview frame is in the atlas). Not seen in the real editor: there is no sign-in here, so the PR must say why that screenshot is missing.
- [x] A second scene is refused with 422 `scene_limit`; the editor says so before saving — evidence: `src/lib/validate/layout.ts:189`; `route.test.ts` (422, save not called), `layout.db.test.ts` (snapshot unchanged), `place-tool.test.ts` (refused when placing, allowed after removal); `scene-limit-message.png` shows both messages.
- [x] Tiled roof, mai and đào, lanterns, lì xì envelopes, open front row for three — evidence: I looked at all six images. The review sheet shows a terracotta tiled roof with gold ridge and curled corners, yellow mai left and pink đào right in vases, two red lanterns and three envelopes, with no readable characters; the parts stay recognisable at 1x. In both room images three people stand side by side on the empty front row and cover none of the art. `tet-scene.test.ts` proves y 96-127 is transparent. Regenerating the export and the review sheet gives byte-identical files. **Ming's approval of the sheet is still open and happens in the PR.**
- [x] The LAY-08 AI generator never places it — evidence: `"scene."` in `AI_EXCLUDED_PREFIXES`; `brief.test.ts` (not offered even when shown), `compile.test.ts` (a plan naming it places none).

### Ming verification (not verified here; the PR must carry these)
- In the PR, before merge: approve the art review sheet (OQ-391).
- Before the production deploy: run the name-clash query from the migration header; it must return no row.
- Place the scene only after the new image is live everywhere: an older image drops it on read and deletes it at that room's next save.
- In production: place it in one room and one lobby and look at it at normal zoom.

### Issues
None.

### Scope
- Every changed code file is in the plan's file list. `scripts/sprites/tet.mjs` only gains two `export` keywords, as planned.
- `work/ming-todo.md` (M-297) is board bookkeeping from the planning commits, not implementer work.
- The 893 earlier atlas frames are unchanged (`committed-atlas.test.ts`); snapshots only gain lines (111 added, 0 removed).

### Rules (CLAUDE.md)
No violations found. Checked: R1 (layers check), R2 (new forward-only file, no applied migration edited), R3, R4, R5, R6 (rows keyed by `org_id`; the rename test shows org B untouched), R7 (domain 422 before any write).

### Blockers from review agents
To be filled in by the orchestrator from `security-review.md`, which was written in parallel and not assessed here.

### Nits (do not block)
- `docs/art/style-guide.md:209`: a comma is missing between "`pnpm sprites:xmas --export`" and "the `decor.tet.*` exports".
- `scripts/sprites/tet-scene.mjs`, `board()`: the comment says "between two coins", but no coins are drawn.
- On `floor.tet.red` the roof tiles are close to the floor colour (`room-lobby-*.png`); the outline and gold trim keep it readable. Worth a look when Ming approves the sheet.

### Follow-ups (out of scope)
- BUG-046: `room-walled-*.png` shows the seated member painted over the backdrop. Accepted for this ticket (G4), but fix it before Admins place the scene.
- SIM-298: re-check the front-row height assumption (impl-log follow-up) when the standing spots are drawn.
