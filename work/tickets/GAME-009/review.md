Verdict: PASS
## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
Diff base `origin/feature/change-game-ui...HEAD` (GAME track). Branch `ticket/GAME-009`, working tree clean.
- format: `pnpm format:check` — exit 0, "All matched files use the correct format."
- lint / typecheck: `pnpm typecheck` — exit 0 (types generated, tsc clean); `pnpm check:layers` — exit 0, "1338 files, no violations".
- test: `pnpm test` — exit 0, "Test Files 530 passed | 1 skipped (531); Tests 5303 passed | 7 skipped (5310)". Matches impl-log exactly.
- build: `pnpm build` — exit 0.
- db integration: not run (CI-only, no `DATABASE_URL`); no schema change in the diff.
- Independent atlas check (reviewer script, not committed): decoded `origin/feature/change-game-ui:public/sprites/office.{png,json}`
  and the branch atlas. Base 238 keys = fixture 238 keys; every fixture `sha` equals `frameDigest` of the base atlas (so
  the fixture was made from the pre-change atlas); every base frame in the new atlas has the same digest, w/h/anchor/head/
  tiles/blocks and `meta.sources` (0 mismatches). Added keys: exactly `fx.steam.0..2`. Only `prop.mug` carries `anim`
  (`over`, 3 frames, `ms 250`, `offset [6,-8]`); no `states`, no `.on` frames. Two old frames changed x/y only, which is
  the documented `--keep-atlas` behaviour (pixels kept, layout rebuilt); the map sources stay `map`, consistent with a
  `--keep-atlas` pack and not a `--force` one.
- Steam PNGs: 8x10 each, colours only `#eef1f5`, `#dfe3ea` and transparent (style guide §3 row 62); derive files clear
  the whole CC0 cell before painting, so no source pixels remain.
- Steam preview (`game-009-steam.png`): the wisp sits on the mug's top edge, slightly right of centre, three distinct
  frames. Looks right; final art sign-off is Ming's (D132).

### Acceptance criteria
- [x] Keys without states draw as today — evidence: `placement.test.ts` › "AC1: without `ambient` the list is deep-equal
  with and without anim in the manifest" passes; existing placement/paint tests unchanged and green;
  `committed-atlas.test.ts` › "every pre-GAME-009 frame is unchanged" (238 keys) passes and was re-verified independently
  above; `sprite-manifest.test.ts` › "a manifest without states/anim validates as before". `emitItem`
  (placement.ts:591-607) emits the same op as the former `emitFrame` and only adds an ambient item when `art.ambient`.
- [x] A checked-in member's monitor glows; it stops on check-out — evidence: `placement.test.ts` › "present seat: screen
  op per monitor plus one pulse ambient item each; away/undefined presence: neither" and › "states.on (fixture manifest)
  …". Pulse items are pushed only inside `c.presence === "present"` (placement.ts:650-658); check-out changes `drawn`,
  a dep of the RoomMap memo (RoomMap.tsx:158-180), so the list and the overlay rebuild.
- [x] Ambient animation never exceeds 8 fps and stops when hidden — evidence: `ambientIndex` (ambient.ts:15-19) derives
  the index only from `floor(now/125)` with a whole-tick phase and `k >= 1`, so any item can change at most once per
  125 ms grid tick, for any number of items; `ambient.test.ts` › "changes at most 8 times in any 1000 ms window for 50
  items…" (4 starts incl. unaligned 37/1013) and › "every change falls on a multiple of 125 ms" pass. WalkLayer.tsx
  repaints from the interval only when `timerKey` (idle|ambient) changes (WalkLayer.tsx:73-74, 134-139); `ticking`
  includes `hidden` for both idle and ambient (WalkLayer.tsx:127-129), so the interval is cleared on a hidden tab;
  `ambient.test.ts` › "ambientTicking false when hidden or no items". The combined overlay rate can exceed 8/s with idle
  characters or walks; that is planner assumption A1, documented in the code comment (WalkLayer.tsx:133-134). Manual
  background-tab check is Ming's.
- [x] Reduced motion: static frames — evidence: `ambientOn` (ambient.ts:52-58) is false under `reduced`; RoomMap passes
  `ambient: ambientEnabled` (RoomMap.tsx:149-154, 166), so no ambient items are built and the overlay is not mounted for
  them (RoomMap.tsx:261); `ambient.test.ts` › "ambientOn false under reduced…"; `placement.test.ts` › "ambient:false
  gives no `ambient` field; the static mug and screen op stay".
- [x] The layout editor shows no animation — evidence: `grep ambient src/ui/roomlayout/EditorCanvas.tsx` is empty;
  EditorCanvas.tsx:93-100 calls `buildDrawList` without the option and paints with `paintRoom` only; the sign-in scene
  and small-world callers also omit it; `placement.test.ts` › "no `ambient` option (editor, thumbnails, sign-in scene)…";
  `paint.test.ts` › "paintRoom ignores `list.ambient`".

Ming verification after merge (not verified here; the PR must carry them):
- Busy room (8 walkers, mugs, present monitors) stays smooth in the Chrome Performance panel; a background tab shows no
  repaints.
- `prefers-reduced-motion`: no steam, no pulse, the static glow stays.
- Art review of `fx.steam.0..2` and the `[6, -8]` offset over `prop.mug` (D132).

### Placeable-key filter (focus item)
All enumerators of registry keys that feed placement or picking use the filter: palette.ts:24, library.ts:25,
device-sprites.ts:7-10, validate/layout.ts:79-83 (both loops) via `PLACEABLE_ENTRIES`, and `spriteAllowedFor`
(map-items/art.ts:26) via `isPlaceableKey`, which also covers `spriteChoices` (ui/mapItems/map-item-art.ts:56) and the
server edit check (server/map-items/edit.ts:238). `deviceFrameKey` only accepts families from the filtered list.
Remaining `FRAME_KEYS` / `isFrameKey` users are the manifest validator and `validateMapItemArt` (syntax only; the server
then applies `spriteAllowedFor`). `src/lib/sprites/registry.test.ts` covers all five enumerators.

### Scope
Every changed file is in the plan's file list, except `palette.test.ts` and `bundled.test.ts`, both justified under
impl-log "Out-of-plan files", plus the ticket's own work files. No High path touched. Plant sway deferred to GAME-009.1
as planned.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `ambient.ts` is pure lib (type imports from `./placement`, `./types`); ui imports lib only;
`check:layers` clean. R2/R6/R7: not touched. R3: no config. R4: inside the plan. R5: checks green, new logic tested.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- The planned "custom placeholder art gives no item" placement case is not written; the placeholder takes the same
  `custom` early return as the image case that is tested (impl-log records this).
- `lit` / `states.on` (placement.ts:461-481) is ungated by `art.ambient` by design (static state, A6); with today's
  manifest it never fires because pack ships no `states`. Worth a line in GAME-009.1 when monitor-on art lands, so the
  editor (no presence) and thumbnails stay unaffected.

### Follow-ups (out of scope)
- GAME-009.1: plant sway (`replace` runtime) and `device.monitor.*.on` art.
- Contact shadows for `elevator` and `stairs` (A5 audit).
- Optional: idle blink/typing on the 125 ms grid if the cap should cover the whole overlay.
