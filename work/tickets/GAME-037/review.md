## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2464 files, no violations".
- `pnpm test` — exit 0; Test Files 972 passed | 1 skipped (973), Tests 10027 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm migrate:smoke` (local Postgres 16) — exit 0, "migrate smoke ok".
- `pnpm schema:check` (local Postgres 16) — exit 0, "schema check ok"; section 26 (now clothing only) and section 46 (8 pass lines) green.
- `pnpm test:db` (all files) — exit 0; Test Files 88 passed, Tests 1419 passed. `pnpm test:db src/server/wardrobe/pets.db.test.ts` alone: 12 passed.
- The reviewer's results match impl-log.md.

### Acceptance criteria
- [x] Runs only after M-G7 — evidence: ticket.md Notes (release v0.4.8, image tag 0.4.8, workflow green 2026-12-16T15:44Z) and the Handoff line for the implement run repeats the date and tag.
- [x] Every org (existing and new) has exactly the 4 starter pets once, priced 500, non-recolourable — evidence: schema:check "pass: 46 every pre-existing org (union) and oldRoomOrg / stage2Org / petOldOrg have pets_seeded_at and exactly the 4 starter pets", "46 previous-image member insert seeds 7 clothing items and 4 pets", "46 wardrobe_items_seed on a bare org …", "46 an edited pet survives a re-seed", "46 a marker reset gives still 4 pets"; `pets.db.test.ts` (new-org seed equal to `SEED_PET_ITEMS`, previous-image insert, backfill, idempotence, marker reset, function order, race, seedIfMissing), all passing.
- [x] Another org's pet rows are never visible or editable (R6) — evidence: `pets.db.test.ts › R6: org B's list has none of A's pets; B PATCH … 404; B reorder … 422 invalid_order; B unlock … 404; A's rows unchanged` passed.
- [x] Upload with slot `pet` refused 422; Admin can rename, reorder, hide and price pets — evidence: `wardrobe-upload.test.ts › refuses slot pet with 422 invalid_option, also without the licence`, `wardrobe-sheet-routes.test.ts` row `slot=pet` → 422 `invalid_option`, `pets.db.test.ts › Admin renames, reorders (slot pet), hides and prices / clears the price…`, `› replaceWardrobeSheet on a pet gives 422 not_allowed`, `CharactersView.test.tsx › Pet group lists pets with Price, Rename, Hide, Move, the price pill and no Upload button` (all green). UI gate at `src/ui/characters/ItemList.tsx` (`isUploadSlot(slot) &&` around the Upload button and cap note).
- [x] Migration forward-only and previous image keeps working (R2) — evidence: `db/migrations/20261216120000_wardrobe_pets.sql` is new, only widens two checks (same names), adds a nullable column and a function, and `create or replace`s `wardrobe_items_seed` with the 7 clothing rows identical to `20261204200000_wardrobe_items.sql` (compared by hand) plus `perform wardrobe_pets_seed`; no applied migration edited; README entry present; migrate:smoke green; schema:check "46 petOldOrg: clothing rows written by the previous image are unchanged by the migration" and the previous-image member insert pass; `wardrobe.test.ts › skips rows with an unknown slot` (now `hat`) green; `pixel-look-api.ts` accepts a body without `pet` (test green).

Ming verification after merge (not verified here; carry into the PR):
- Take the pre-release DB backup before the release (M-222); the release must apply the migration before the new image serves.
- Configurations → Characters → Items in a real org: a Pets group with Orange cat, Black cat, Shiba, Corgi at 500 cookies, no Upload button; rename, move, hide and price one pet, then reload.
- Release notes: pets are visible and buyable but cannot be equipped until GAME-039 (DM-4).

### Issues
None.

### Scope
All changed files are in the plan's file list or logged under impl-log "Out-of-plan files" (`src/ui/portal/pixel-look-state.ts` slot guard, `src/ui/portal/test-look.ts`, `src/lib/character-look/refs.test.ts`: typecheck fallout the plan allows). `work/ming-todo.md` (M-221, M-222) is orchestrator bookkeeping. The only High paths changed are `db/migrations/20261216120000_wardrobe_pets.sql` and `db/migrations/README.md`, both named in the approved plan. `ItemUploadDialog.tsx` was listed but needed no change.

### Rules (CLAUDE.md)
No violations found. R1: lib stays pure, UI imports lib only, `check:layers` green. R2: expand-only, new file, README entry. R6: every new/changed query is `org_id`-scoped; seed functions take the org from the trigger row or scope; R6 db test. R7: the pet upload refusal is a 422 from the validator, before any side effect. R3: no config. R5: new logic has unit and db tests. D36: copy in `src/ui/copy/characters.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/characters/wardrobe-upload.ts`: `replaceForm` casts `item.slot as UploadSlot`; a `isUploadSlot` guard (or taking `UploadItem`) would make the invariant typed rather than commented. The new `UploadItem` type is only used by `draftPreview`.
- `src/ui/characters/characters-state.ts` `canPreviewItem`: `item.slot === "pet" ? false : …` reads simpler as `item.slot !== "pet" && (…)`.

### Follow-ups (out of scope)
- `src/server/points/unlock.ts:189` shop price map now includes pet prices; harmless today, but GAME-039 should confirm the picker/shop shows pets intentionally.
