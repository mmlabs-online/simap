Verdict: PASS
## Attempt 1 — 2026-12-04

Diff base `origin/feature/change-game-ui...HEAD` (50 files). Reviewed in commit order: lib (a7716759), server
(cfc0baf8), maps (3839e49a), UI (5d3bd52a).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1511 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 1414 files, no violations".
- `pnpm test` — exit 0, `Test Files 555 passed | 1 skipped (556)`, `Tests 5521 passed | 7 skipped (5528)` (the known
  `contact-sheet.test.ts` CLI flake did not trip on this run).
- `pnpm build` — exit 0.
- DB checks against the host Postgres 16 cluster with a throwaway superuser role and database (dropped afterwards):
  `pnpm migrate` exit 0 (all migrations applied, none added by this ticket); `pnpm migrate:smoke` exit 0 ("migrate
  smoke ok"); `pnpm schema:check` exit 0 ("schema check ok"); `pnpm test:db` exit 0, `Test Files 37 passed (37)`,
  `Tests 568 passed (568)`.
- Matches impl-log's reported results.

### Acceptance criteria
- [x] A User cannot save an option outside the org's visible set (except one already worn) — evidence:
  `src/server/members/look.db.test.ts` (hidden-not-worn 422 with column and audit unchanged; hidden worn via v2 and via
  v1 accepted; other org's row and random uuid 422; wrong kind/slot 422; catalog-lock race → 422; unseeded org 422 no
  500), `src/lib/character-look/refs.test.ts` (same-key rule, foreign/unknown, kind/slot), legacy route
  `src/server/members/pixel-look.db.test.ts › legacy save refuses a hidden seeded colour not worn …`, route
  `src/app/api/me/look/route.test.ts`, UI `pixel-look-state.test.ts › lists visible rows … worn hidden one only`,
  `› ignores ids outside the offered set …`, `PixelLookPicker.test.tsx › hidden rows not worn are not rendered …`. All green.
- [x] Maps render `pixel_look_v2` looks; old index looks still render — evidence: `layout.db.test.ts › v2 occupant gets
  a resolved character`, `› v1 occupant character equals today's look (+ pants.0)`; `resolve.test.ts › v1 looks draw
  the same ops as today (real atlas, all index looks, sit s)`; `placement.test.ts › seated character uses
  view.character`; `walk.test.ts › walkerOps uses who.character; present() carries it`; `map-view.test.ts › character
  parsed; bad character dropped, look kept`. An unconfigured org (no option rows) falls back to
  `fromAvatarLook(lookFromChoice(v1))` / `fromAvatarLook(avatarFor(seed))` (`resolve.ts` `characterOfStored`,
  `derivedCharacter`; `resolve.test.ts › no options (unseeded org)`), so derived and index looks there are unchanged.
- [x] Derived looks follow the visible options — evidence: `resolve.test.ts › derived follows visible lists …`,
  `› derived style: pool is visible styles 1-3 …`, `› derived ops equal today's ops for the seeded org (real atlas)`,
  `› derived for the seeded, unmodified options equals avatarFor (500 seeds)`; `layout.db.test.ts › derived occupant
  follows visible options`; picker uses the same `derivedRefs` (`pixel-look-state.ts` `derivedOf`).
- [x] Preview shows every pose and direction — evidence: `LookGrid.test.tsx › 12 labelled cells (3 directions x 4
  poses) …`, `› null atlas -> 12 placeholders and aria-busy`, `› a cell without art shows the "no preview" text`;
  `pixel-look-preview.test.ts › previewOpsOfPose …`, `› real atlas: all 12 cells have a box for a seeded look with a
  top, headwear and face item`. `LookGrid.tsx` iterates `PREVIEW_DIRS` (s, e, n) × `PREVIEW_POSES` (stand 0, walk 0,
  sit 0, type 1).

Ming verification after merge (carry to the PR, not verified here): existing members on a real org's room map look
exactly as before; the picker lists only visible rows (hide a colour → gone for non-wearers, "No longer offered" for a
wearer); the 3 × 4 preview on phone and desktop.

### Binding security requirements (ticket Technical notes / Handoff)
- (a) Org-scoped refs: options come only from `readLookOptions` (`src/server/character-options/look-options.ts`), three
  `orgQuery` selects with `org_id = $1`; `refusedKey` checks ids against that set only. No read by id alone.
- (b) Visible or already worn in the same key: `refusedKey` (`src/lib/character-look/refs.ts`) — `row.hidden &&
  worn[key] !== id` refuses; `worn` comes from the locked member row (stored v2, else mapped v1).
- (c) Known keys only: `validatePixelLookV2` refuses any extra key (incl. `__proto__`, `outfit`, `hairMode`), strict
  canonical uuids; route maps to 422 `invalid_look` / 400 `invalid_request`.
- (d) Size cap: `readJson(req, LOOK_V2_LIMITS.bodyBytes)` (1024) → 400; tested.
- Single code: every ref refusal is `LookAbort(notAllowed)` → 422 `not_allowed`, never naming the key.
- Lock order: `withLookLock` → `lockOptionCatalog` (seed safety net, then `character_option_catalogs … for update`,
  extracted from `inTx` with no behaviour change; wardrobe edits also go through `inTx`) → member row `for update` →
  option reads (fresh READ COMMITTED snapshot after the lock; race test proves it). Item slot checked; hair mode taken
  from the row in `resolve.ts`.
- Legacy `/api/me/pixel-look` hardened: `setOwnPixelLook` runs through `withLookLock`, refuses skin/hair/style/shirt
  that are hidden-not-worn (or unmappable), writes `pixel_look_v2 = null`; null delegates to `resetOwnLook`.

### Scope and deviations
- Every changed file is in the plan's file list except the two out-of-plan files, both justified and accepted:
  `src/lib/sprites/character.ts` (one `NO_RECOLOUR` constant; a hex literal in `resolve.ts` would fail
  `scripts/check-tokens`) and `src/ui/checkin/useMyCharacter.ts` (one call switched to `getIndexLook()` so the
  check-in welcome card keeps reading the index form, as plan Assumption 8 requires). No High path touched.
- Deviations in impl-log (combined `optionsLoaded` result; extra `lookWith`/`lookFailed` props; no groups while loading;
  worn hidden colour drawn as a card with caption) keep the planned states and behaviour; tests were adapted
  (`PixelLookPicker.test.tsx › options loading: aria-busy and no group is clickable …`). Accepted.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; `look.ts` and `look-options.ts` start with `import "server-only"`;
UI imports only `@/lib/**` and `../`. R6: all option and member reads `org_id = $1` via `orgQuery`. R7: 401/403 auth
codes only from `withAuth`; the in-save `member_deactivated` / `not_found` / `not_allowed` are thrown before any write
persists and roll back the transaction (including the seed safety net). R4: within plan. R5: checks green, new logic
tested. R2: no schema change.

### Blockers from review agents
None reported to the reviewer (the security trigger fires on `src/server/**`; orchestrator to merge its result).

### Nits (do not block)
- 💭 `src/server/members/pixel-look.ts:41`: the legacy save needs `v1Refs` to find `pants.0` even though the index form
  has no pants; in an org whose Admin deleted the seeded `pants.0` row every legacy save is refused with
  `not_allowed`. Only old cached clients use this route, so acceptable for the expand window.
- 💭 `getOwnLook` returns `null` when a stored index look cannot be mapped (a seeded row deleted), so the picker shows
  the derived look while the map draws `lookFromChoice(v1)`. Edge case only after an Admin deletes seeded rows.
- 💭 `parseCharacterLook` caps item keys at 64 chars (`ITEM_KEY`), the DB check has no length cap; built-in keys come
  only from the seed, so no real key is affected.
- 💭 Optional picker screenshot not taken: Playwright is not installed in this environment and no built CSS file was
  found under `.next/static/css`.

### Follow-ups (out of scope)
- As listed in impl-log: chat, presence, check-in, welcome avatars, `useMyCharacter`, `whos-here` on the shared
  resolver; legacy GET returns only `pixel_look` (old clients show the last index look after a v2 save); outfit
  pants-part recolour and pants art; optional walk animation in the preview; optional index dual write.
