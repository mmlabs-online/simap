## Attempt 1 — 2026-12-04

Four commits in the plan's order so review can go in parts: lib, server, maps, UI.

### Files touched
| File | Required because |
|---|---|
| `src/lib/character-look/{types,refs,resolve}.ts` (new) | V2 look contract, ref checks (visible or worn, kind/slot), one resolver v2 -> v1 -> derived (OQ-96, OQ-98) |
| `src/lib/validate/pixel-look-v2.ts` (new) | known keys only, strict uuids (note c) |
| `src/lib/sprites/character.ts` | `NO_RECOLOUR` (`#ffffff`) constant: `scripts/check-tokens` forbids a hex literal outside the allowlist (`src/lib/sprites/**` is on it), and the script is not in the plan |
| `src/server/character-options/look-options.ts` (new) | org-scoped read of all option and item rows, no seeding |
| `src/server/character-options/edit.ts` | extracted `lockOptionCatalog`; `inTx` calls it (no behaviour change) |
| `src/server/members/look.ts` (new) | `withLookLock`, `getOwnLook`, `saveOwnLook`, `resetOwnLook` |
| `src/server/members/pixel-look.ts` | legacy save goes through the lock and the visible-or-worn check; writes `pixel_look_v2 = null`; null delegates to `resetOwnLook` |
| `src/app/api/me/look/route.ts` (new) | GET / PUT / DELETE |
| `src/server/layout/layout.ts`, `src/lib/sprites/{layout,map-view,placement,walk}.ts` | `character` on `SeatView`; maps and walkers draw it |
| `src/ui/portal/{pixel-look-api,pixel-look-state,usePixelLook,PixelLookPicker,LookStage,LookGrid,pixel-look-preview,ProfileTab}.ts(x)`, `src/ui/copy/portal.ts` | picker from org options, `not_allowed` handling, 3 x 4 preview |
| tests (see below), `src/ui/portal/test-look.ts`, `src/lib/character-look/test-options.ts` | fixtures |

### Tests added / changed
- New: `src/lib/validate/pixel-look-v2.test.ts`, `src/lib/character-look/{refs,resolve}.test.ts`, `src/server/members/look.db.test.ts`, `src/app/api/me/look/route.test.ts`, `src/ui/portal/LookGrid.test.tsx`.
- Changed per plan: `pixel-look.db.test.ts` (2 legacy tests), `layout.db.test.ts` (4 character tests, 2 `toEqual` -> `toMatchObject` because occupied views now carry `character`), `map-view`, `placement`, `walk` tests, `me/pixel-look/route.test.ts` (422 pass-through), `pixel-look-preview.test.ts`, `screen-tokens.test.ts`.
- Rewritten: `pixel-look-state.test.ts`, `pixel-look-api.test.ts` (+ `getIndexLook`), `PixelLookPicker.test.tsx`, `LookStage.test.tsx`.
- Names follow the plan's "Tests to write" table. This is not a bug ticket, so no red-first record.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.` (1511 files)
- typecheck: `next typegen && tsc --noEmit` clean; `check:layers`: `no violations` (1414 files)
- test: `Tests  1 failed | 5520 passed | 7 skipped (5528)`: the one failure is the known flake `scripts/sprites/contact-sheet.test.ts > CLI renders the committed atlas into --out` (5 s timeout on this machine, fails on the base branch too); not changed
- build: `pnpm build` exit 0
- migrate (throwaway superuser role and database, dropped afterwards): all 4 migrations applied; `migrate:smoke` ok; `schema:check`: `schema check ok`
- test:db: `Test Files  37 passed (37)`, `Tests  568 passed (568)`

### Out-of-plan files
- `src/lib/sprites/character.ts` — `NO_RECOLOUR` constant, see above (a hex literal in `resolve.ts` failed `scripts/check-tokens.test.ts`).
- `src/ui/checkin/useMyCharacter.ts` — one line: it used `createPixelLookApi().get()`, whose result is now the v2 form. It calls the new `getIndexLook()` (legacy route, index form), so the check-in welcome card behaves as before (plan Assumption 8: not migrated in this ticket).

### Follow-ups (noticed, not done)
- Chat, presence, check-in, welcome avatars, `useMyCharacter`, `whos-here` still read `pixel_look`; after a v2 save they show the last index look (plan Assumption 8).
- Outfit pants-part recolour needs split outfit art; pants art (the pants colour shows nothing yet); optional walk animation in the preview; optional index dual write for old-image rollbacks (all in the plan's list).
- `getOwnPixelLook` (legacy GET) returns only `pixel_look`; fine for old clients, goes away with GAME-020.

### Deviations from the plan
- `optionsLoaded` takes one combined result (`{ options, items }`); the hook loads the two lists in parallel and merges them, instead of two dispatches. Same states.
- `PixelLookPicker` also takes `lookWith(key, id)` (character with one choice applied, for the cards' figures) and `lookFailed`; plan listed "groups, draft, character, statuses, onRetry".
- While options load, the picker shows a skeleton and no groups (nothing to disable); inputs are disabled via `locked` once groups exist.
- A worn hidden colour is shown as a card (swatch plus the visible "No longer offered" caption) rather than a bare swatch.

### Scope self-check
- Could the diff be smaller? Not without dropping planned behaviour; size is above the ~400 line guide as accepted by Ming (one PR).
- Diff size: see `git diff --shortstat origin/feature/change-game-ui..HEAD -- src` (+3048 / -606 lines in `src`, including tests).
