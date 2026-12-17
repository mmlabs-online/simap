## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed: `git diff origin/main...HEAD` at `e0b06f0f` (50 files), plan (Ming approved, defaults Q1–Q4), both consults,
impl-log attempt 1, D214, spec LAY-07 / GAM-03 / GAM-04, `db/migrations/README.md`, `docs/art/style-guide.md`.

### Checks (run by reviewer)
Logs: `$TMPDIR/sim224-review-*.log`. All against the worktree at `e0b06f0f`; DB checks on the local Postgres 16 (throwaway databases).
- `pnpm format:check` — exit 0, "All matched files use the correct format".
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "2478 files, no violations".
- `pnpm test` — exit 0, Test Files 978 passed | 1 skipped; Tests 10175 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0 (the implementer did not run it; it is a Check in `loop.config.md`, now green).
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm test:db` (full) — exit 0, Test Files 88 passed; Tests 1428 passed (matches impl-log).
- `pnpm schema:check` — exit 0, 667 pass, 0 FAIL; includes "45 a fresh org's seed has kiosk.lottery: kiosk lottery,
  games, 2x1, not hidden" and the four new stage-8 checks "46 stage 8 orgs held 1x1 before and have 2x1 now, names
  kept", "46 overlapping kiosk kept at x 2, room layout_version unchanged", "46 last-column kiosk moved to x 3,
  layout_version +1", "46 rows the previous image wrote survive".

### Acceptance criteria
- [x] 1 Kiosk 2 × 1 (64 × 48, anchor `[0,-16]`) in registry, atlas, library, catalogs — `src/lib/sprites/keys.json`
  tiles `[2,1]`; `public/sprites/office.json` frame 64 × 48 (meta.version bumped `a72e63cea66a` → `d8e281af82f4`, so
  `loadAtlas.ts` cache-busts); `library.test.ts`, `committed-atlas.test.ts`, `kiosk-art.test.ts`, `sql-sync.test.ts`
  green in `pnpm test`.
- [x] 2 Editor / room map / check-in place and draw it 2 × 1 — golden snapshot diffs (`editor`, `layout`, `placement`)
  checked line by line: every changed line is a `kiosk.lottery` line or that kiosk's own shadow (`28,4` → `60,4`);
  `@9,7` → `layout_out_of_bounds` as planned. Manual check on the map is in Ming's list below.
- [x] 3 LED two lines and formats (Q1) — `src/lib/lottery/led.ts:74` `jackpotText` (commas to 999,999, compact from
  1,000,000), `led.ts:82` `countdownText` ("3:41:12" / "41:12" / "05:09", seconds round up), `led.ts:117-118` lines at
  LED y+2 / y+15 at 2x, all inside `KIOSK_LED` `{4,3,56,26}` (widest "24:00:00" = 54 px); `kiosk-view.ts:134` "---"
  while `jackpotPending`; `led.test.ts` and `kiosk-view.test.ts:184-239` green. Spec example fixed to "3:41:12"
  (`docs/spec-v1.md:3237`).
- [x] 4 Off / settling / reduced motion — `kiosk-view.ts:116,133` closed → LED null, lamps off; pending (Q4) keeps
  jackpot over countdown; moment roll → result jackpot over "-:--:--", no-winner count-up, winner reset;
  reduced → `utc7Clock` bottom line (`kiosk-view.ts:121`), `kioskTicking` false when reduced; tests
  `kiosk-view.test.ts:199,210,229,239,272`, `KioskDisplay.test.tsx` green.
- [x] 5 Board / bubble / Buy button centred on the 64 px art — `KioskDisplay.test.tsx:57-60` (36 × 20 board at
  left 110 = 96 + (64-36)/2), `src/lib/sprites/kiosk.test.ts:30-35` (64 px anchor centred and clamped at both edges).
- [x] 6 Near and pose use the whole 2-tile rect, client and server — server `src/server/lottery/near.ts:62`
  (`w: kiosk.w, h: kiosk.h`), client `src/lib/lottery/panel.ts:56-58`, pose faces the clamped nearest tile
  `panel.ts:81-84`; `near.test.ts` (2 × 1 at (5,5): (8,5)/(3,5) in, (9,5)/(2,5) out), `panel.test.ts`,
  `buy.db.test.ts` "near the right tile only (x+3) -> bought; x+4 -> 422 too_far" — (8,5) would be `too_far` with the
  old 1 × 1 rect, so the test proves the change.
- [x] 7 `findKiosk` returns `w/h`, org-scoped (R6) — `src/server/lottery/kiosk.ts:36-37`:
  `join map_items m on m.org_id = f.org_id and m.builtin_key = f.sprite_key where f.org_id = $1` through `orgQuery`;
  `map_items` PK is `(org_id, builtin_key)` (`20261125200000_map_items.sql:28`), so the join cannot fan out;
  `state.ts:227-228` DTO; `state.db.test.ts` `{…, w: 2, h: 1}` green. Client `lottery-api.ts:73-93` accepts numeric
  `w/h`, fills 1/1 for an older server (returns a copy), rejects a non-number (`lottery-api.test.ts`).
- [x] 8 Migration — `db/migrations/20261217100000_lottery_kiosk_wide.sql`: `set local lock_timeout = '5s'` (l.17);
  step 1 touches only `builtin_key = 'kiosk.lottery'` rows not already 2 × 1 (l.19-21, idempotent); step 2 moves only a
  kiosk with `tile_x + 2 > grid_w and tile_x >= 1` (l.23-29, so the new left tile is inside the room) and bumps
  `layout_version` only for rooms in `moved` (l.30-34), every join on `org_id`; no DDL. Seed body diffed against
  `map_items_seed` in `20261216110000_lottery_schema.sql` (the latest previous definition): 93 lines each, the only
  difference is l.51 `'games', 1, 1` → `'games', 2, 1`. `schema.db.test.ts` SIM-224 cases (1 × 1 → 2 × 1, other
  items/orgs unchanged, renamed row kept, second run no change; overlap kept with `layout_version` 0; last column
  x 4 → 3 with version +1; grid_w 1 at x 0 untouched) green in `pnpm test:db`.
- [x] 9 `pnpm schema:check` passes with stage 8 — see Checks.
- [x] 10 Previous image (R2) — confirmed in `origin/main` code: `catalogSpecs` (`src/lib/sprites/item-spec.ts:209-223`)
  takes `w/h` from the row for library keys, so the old image reads, validates and walks the kiosk as 2 × 1; it draws
  its old frame bottom-left in the box (`placement.ts` `addRowItem`, shift from registry tiles `[1,1]`) and its near
  check uses the left tile only (stricter). The Reset window is documented in the migration header and README
  (`db/migrations/README.md:449-459`) and accepted in the plan.
- [x] 11 All checks green — see Checks.
- Ming verification after merge (not verified here; carry in the PR): approve the new art and
  `work/tickets/SIM-224/kiosk-contact.png` (ticket AC 5, D138); on the deployed app at default zoom both LED lines are
  readable and the Buy button appears within 2 tiles of either tile from all four sides; after deploy open the kiosk
  room and fix any overlap the widening created (D214 (3)).

### Issues
None.

### Scope
Every changed file is in the plan's file list, or justified:
- `scripts/sprites/fixtures/atlas-before-game-038.json` — frozen `kiosk.lottery` entry follows the new art (w 64,
  tiles `[2,1]`, new sha); required by the existing frozen-atlas test. Accepted.
- `src/ui/announcements/officeScene.ts` — hard-coded atlas coordinates of 4 frames moved by the repack (the plan allowed
  other frames to move); its test pins them to `office.json`. Accepted.
- `src/server/lottery/buy.db.test.ts` — in the plan's test list; the old too_far case moved to (9,5) because (8,5) is
  now near the right tile. Accepted.
- `lottery-api.ts` `readState` returning a copy when `w/h` are missing — the plan's "fill 1/1" behaviour. Accepted.
- No High path beyond the planned `db/migrations/**` files.

### Rules (CLAUDE.md)
No violations found. R1: lib changes pure, server change stays in `src/server/**` (`check:layers` clean). R2: data-only,
forward-only, expand-safe, previous image verified, README entry with rollback. R3: no config. R4: in plan. R5: new
logic tested, checks green. R6: `findKiosk` join and filter on `org_id`; migration joins on `org_id`. R7: no handler change.
Art: §3 palette only, enforced by `kiosk-art.test.ts`; no gradients in the paint grid.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/schema-check.mjs`: the new stage-8 checks are labelled "46 …", the same number GAME-038's pet checks
  already use; a distinct number (47) would make a failure easier to locate.
- `schema.db.test.ts` SIM-224 idempotency case runs both passes in one transaction, so `now()` is the same and the
  `updated_at` equality cannot catch a second update; the size equality still covers it.
- Migration step 2 (l.29) would move a kiosk stored already outside the room (`tile_x >= grid_w`) again on a manual
  re-run; theoretical (the migrator applies the file once).
- Contact sheet: the third row (night tint) looks the same as the second at a glance; check the tint is applied when
  Ming reviews the art.

### Follow-ups (out of scope)
- `src/ui/announcements/OfficeScene.tsx` uses an unversioned `url(/sprites/office.png)`; after a repack that moves
  frames, a browser with the old PNG cached crops the wrong props until it refreshes. Use the manifest version as
  `loadAtlas.ts` does.
- `compactJackpot` "K"/"h" glyphs are now unused on the LED (impl-log).
