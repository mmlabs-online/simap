Status: READY

# Plan — GAME-009: Furniture states and ambient animation

Track GAME (D136): branch `ticket/GAME-009` from `origin/feature/change-game-ui`; diff base `origin/feature/change-game-ui`;
one PR into `feature/change-game-ui`.

## Scope summary
Spec `docs/spec-v1.md` VIS-05 (lines 1336-1347):
- 1337-1338: "Furniture manifest entries may declare on/off states and animation frames (frame list, ms per frame); keys
  without them draw as today."
- 1339-1340: "On the check-in view map: a seat's monitor glows while its member is checked in (the PRE-06 "monitor on"),
  plants sway, mugs steam, and characters and furniture get soft contact shadows on the floor layer (style guide §4)."
- 1344-1346: "Ambient frames tick at 8 fps or less, the overlay canvas repaints only when a frame changes, and everything
  stops while the browser tab is hidden. Reduced motion: static frames; the tint stays (it is not motion)."
- 1347: "The layout editor canvas stays static (no ambient animation, no tint)."
- 1341-1343 (tint) and 1348-1350 (camera) are out of scope (GAME-010, GAME-012).

Decisions:
- D78: "Presence is display-only: no location proof, and it is never used for attendance, time tracking, reporting or
  exports." The glow reads the presence the map already has, and nothing is recorded or sent.
- D136: "each GAME ticket branches from `feature/change-game-ui` and its PR targets `feature/change-game-ui`".
- D137: "Priorities: phases 1–2 P2, phases 3–5 P3." VIS-05 is phase 3, so the ticket is P3.

Style guide `docs/art/style-guide.md`:
- §4 line 87: "Shadows: a soft band 3–4 px tall under the object's bottom edge, `#202a3a` at 18%, drawn on the floor
  layer, not baked into the sprite."
- §3: the steam pixels use colours from the palette table.
- §8b: the derive / export / `--keep-atlas` rules apply to the new frames.

Ticket scope (ticket.md 25-29): states and frames in the manifest; monitor glow, plants, steam, contact shadows; ≤ 8 fps;
repaint only on a frame change; stop when hidden; the editor stays static. **Plant sway moves to a follow-up** (see Split
proposal and A4). Contact shadows are audited only (A5).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Keys without states draw as today. | `placement.test.ts` › "AC1: without `ambient` the list is deep-equal with and without states/anim in the manifest" and the existing placement/paint tests, which must pass unchanged. `committed-atlas.test.ts` › "every pre-GAME-009 frame is unchanged" checks w/h/anchor/head/tiles/blocks/source/sha for every base frame. `sprite-manifest.test.ts` › "a manifest without states/anim validates as before". |
| 2 | A checked-in member's monitor glows; it stops on check-out. | `placement.test.ts` › "present seat: screen op per monitor plus one pulse ambient item each; away/undefined presence: neither" and › "states.on (fixture manifest): a present seat draws `device.monitor.s.on` instead of the base and emits no screen op; an away seat draws the base". Check-out flips `presence` → RoomMap rebuilds the list (existing path, RoomMap.tsx:139,150-161). |
| 3 | Ambient animation never exceeds 8 fps and stops when hidden. | `ambient.test.ts` › "ambientFrameKey changes at most 8 times in any 1000 ms window for 50 items of mixed ms and seeds" and › "every change falls on a multiple of 125 ms"; › "ambientTicking false when hidden or empty". In WalkLayer.tsx the interval repaints only on a change of the combined key, and `ticking` includes `hidden` (code read). Walk repaints at 60 fps during walks (existing PRE-07 behaviour; see Approach step 8). The manual check (background tab) is for Ming. |
| 4 | Reduced motion: static frames. | `ambient.test.ts` › "ambientOn false under reduced, failed or no presence view". `placement.test.ts` › "ambient:false gives no `ambient` field; the static mug and screen op stay". In RoomMap the overlay mount condition only counts `ambient` when it is enabled (code read). |
| 5 | The layout editor shows no animation. | `placement.test.ts` › "no `ambient` option (editor, thumbnails, sign-in scene): no ambient items even with presence and anim in the manifest". `grep -n ambient src/ui/roomlayout/EditorCanvas.tsx` is empty: EditorCanvas.tsx:93-100 calls `buildDrawList` without the option and only calls `paintRoom`. `paint.test.ts` › "paintRoom ignores `list.ambient`". |

Scope bullet not met in this ticket: "plants sway" goes to the follow-up **GAME-009.1 Plant sway** (replace-mode runtime +
art; see Split proposal). The ticket's five ACs do not depend on it.

## Ming verification after merge
- Busy room: the check-in view with 8 walkers plus mugs and present monitors stays smooth (Chrome Performance panel, main
  thread); steam and pulse visible; a background tab shows no repaints.
- `prefers-reduced-motion`: no steam, no pulse, static glow stays.
- Art review of the three `fx.steam.*` frames and the steam offset over `prop.mug` (D132: Ming reviews art before it ships).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/types.ts` | `SpriteAnim = { mode: "over" \| "replace"; frames: string[]; ms: number; offset?: [number, number] }`. `RegistryEntry` gets `variantOf?`, `states?: { on: string }` and `anim?`. `SpriteFrame` (20-31) gets `states?` and `anim?`. | AC1 data model (A3) | No |
| `src/lib/sprites/keys.json` | Add `fx.steam.0..2` (variantOf `prop.mug`; group `prop`, layer `furniture`, `tiles: null`, `dir: null`, blocks/shadow false, `optional: true`). Add `device.monitor.{n,e,s,w}.on` (variantOf `device.monitor.<d>`, same shape, group `device`). On `prop.mug` (1615): `"anim": { "mode": "over", "frames": ["fx.steam.0","fx.steam.1","fx.steam.2"], "ms": 250, "offset": [dx, dy] }`. On `device.monitor.{n,e,s,w}` (1391-1422): `"states": { "on": "device.monitor.<d>.on" }`. Keep the registry sorted. | A3, A4 | No |
| `src/lib/sprites/registry.ts` | `isPlaceableKey(key)` = `isFrameKey(key) && REGISTRY[key].variantOf === undefined`; `PLACEABLE_ENTRIES` (non-variant `[key, entry]` pairs). | A3 filter | No |
| `src/lib/layout-editor/palette.ts` (24) | Iterate `PLACEABLE_ENTRIES`. | Variant keys must not be pickable | No |
| `src/lib/map-items/library.ts` (25) | Iterate `PLACEABLE_ENTRIES`. | Variant keys must not become library items or seeds | No |
| `src/lib/sprites/device-sprites.ts` (7) | Filter on `PLACEABLE_ENTRIES`. | No `device.monitor.s.on` device family | No |
| `src/lib/validate/layout.ts` (79-83) | Both loops over `PLACEABLE_ENTRIES`. | A stored layout must never use a variant key | No |
| `src/lib/map-items/art.ts` (25-29) | `spriteAllowedFor` returns false for a non-placeable key. | Covers `spriteChoices` (ui/mapItems/map-item-art.ts:54) and the server check (server/map-items/edit.ts:238) | No |
| `src/lib/validate/sprite-manifest.ts` | `FRAME_FIELDS` (11) adds `states` and `anim`; the rules are listed under Approach step 3. | AC1, AC3 (ms rule) | No |
| `src/lib/sprites/ambient.ts` (new, pure) | `AMBIENT_TICK_MS = 125`, `ambientIndex`, `ambientFrameKey`, `ambientPainters`, `ambientOn`, `ambientTicking`, `PulseOp` type. | AC3, AC4 (A1, A6) | No |
| `src/lib/sprites/placement.ts` | `AmbientItem` type next to `IdleSeat` (55-78); `art.ambient?: boolean` (165-174); states.on in the device loop (439-470); "over" anim items in `emitItem` (524-559); pulse items next to the screen ops (600-604); `...(art.ambient ? { ambient } : {})` in the return (620-626). | AC1, AC2, AC5 | No |
| `src/ui/roomlayout/paint.ts` (230-257) | Painter ops may include `PulseOp` (filled with `PULSE_FILL`); everything else is unchanged. | Pulse on the overlay | No |
| `src/ui/roomlayout/WalkLayer.tsx` | Props `ambient`, `onAmbientFail`; painters `[...idle, ...ambient, ...walkers]`; combined repaint key; ticking includes ambient; fail path. | AC3 | No |
| `src/ui/roomlayout/RoomMap.tsx` (141-162, 241-251) | `ambientFailed` state, `ambientOn(...)`, `ambient` option on `buildDrawList`, mount condition, props. | AC3, AC4, A2 | No |
| `scripts/sprites/pack.mjs` | `resolveSources` (135-179): skip a `variantOf` key with no export/map art (no placeholder). `buildManifest` (214-240): copy `states`/`anim` from the registry onto `frames[base]` only when every referenced key resolved to `map`/`export`. Export `selfCheck` (243-260) and mirror the validator rules. Update the `Entry` typedef (13). | A3 pack rules | No |
| `assets/art/derive/fx-steam-0.json`, `-1.json`, `-2.json` (new) | One `out.export` cell each: crop a small rect of the committed CC0 sheet `assets/art/sources/2dpig-office/PixelOfficeAssets.png`, `clear` the whole cell, then `paint` the wisp in §3 colours (`#eef1f5`, `#dfe3ea`). No source pixels remain. | A4 original art | No |
| `assets/art/export/fx.steam.0.png`, `.1.png`, `.2.png` (new) | Output of `pnpm sprites:derive assets/art/derive/fx-steam-*.json`. Original paint only, nothing derived from Imersa. | A4 | No |
| `public/sprites/office.png`, `office.json` | Rebuilt **only** by `pnpm sprites:pack --keep-atlas` (never `--force`). Adds 3 export frames and `prop.mug.anim`. | Ship the art | No |
| `scripts/sprites/fixtures/atlas-before-game-009.json` (new) | `w, h, anchor, head?, tiles, blocks, source, sha` (`frameDigest`) for every key of the base atlas, none excluded. Generated once; command in impl-log and in the test comment (GAME-007 pattern). | Pre-existing frames pixel-identical | No |
| `scripts/sprites/committed-atlas.test.ts` | New test "every pre-GAME-009 frame is unchanged" (pattern of 139-160). Steam frames are `export`. `prop.mug` carries `anim`. | Constraint + AC1 | No |
| `scripts/sprites/pack.test.ts` | Line 179: expect `FRAME_KEYS` without variant keys. New pack tests (below). | Variants skipped | No |
| `scripts/sprites/registry.test.ts` (104-127) | The optional-key test also accepts the GAME-009 variant keys (each has `variantOf`, `dir: null` and its base's layer/tiles). New variant rules test. | Registry change | No |
| `src/lib/sprites/ambient.test.ts` (new), `placement.test.ts`, `src/lib/validate/sprite-manifest.test.ts` (extend or create next to it), `src/ui/roomlayout/paint.test.ts`, `src/lib/sprites/registry` enumerator test (in `src/lib/sprites/registry.test.ts`, new) | Tests below. | R5 | No |
| `docs/art/style-guide.md` | New "### Ambient frames (GAME-009)" under §8b: variant keys, `states`/`anim` fields, the "over" offset rule, the ms rule (multiple of 125, ≤ 10000, 2–8 frames), pack skipping art-less variants, the steam derive files. Add `fx.steam.0..2` to §7 desk-props row. | Docs for the art pipeline | No |

No file matches a High path in `loop.config.md`.

## Data model / migration
None. No DB schema change. The "data model" here is the sprite registry and the manifest (Approach steps 1-4).

## API contract
None. `office.json` is a static asset. Its frames may now carry `states`/`anim`, and the client validator accepts them.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ambient.test.ts` › "ambientIndex: frame boundaries at k = ms/125 ticks, wraps after n frames" | picker timing |
| `ambient.test.ts` › "ambientIndex: phase is a whole number of ticks from the seed; two seeds differ" | out-of-sync items |
| `ambient.test.ts` › "ambientIndex: ms below 125 or not a multiple is clamped to ≥ 1 tick (never sub-125 ms)" | 8 fps cap in the picker |
| `ambient.test.ts` › "ambientFrameKey stable within a 125 ms tick; every change falls on a multiple of 125 ms" | repaint only on change |
| `ambient.test.ts` › "ambientFrameKey changes at most 8 times in any 1000 ms window for 50 items of mixed ms and seeds" (scan 1 ms steps over several windows, including an unaligned start) | AC3 |
| `ambient.test.ts` › "ambientPainters: over frames at item x/y with manifest w/h, layer overlay, no tint; pulse only on frame 1; a key missing from the manifest is skipped" | painter output |
| `ambient.test.ts` › "ambientOn false under reduced, failed or no presence view; true otherwise" | AC4, A2 |
| `ambient.test.ts` › "ambientTicking false when hidden or no items" | AC3 hidden |
| `placement.test.ts` › "AC1: without `ambient` the list is deep-equal with and without states/anim in the manifest" (fixture manifest = test manifest with `prop.mug.anim` + `device.monitor.s.states` added, compared with the plain one, presence present and absent) | AC1 |
| `placement.test.ts` › "no `ambient` option (editor, thumbnails, sign-in scene): no ambient items even with presence and anim in the manifest" | AC5 |
| `placement.test.ts` › "ambient:true: a mug fixture gives one over item at its op top-left + offset, seed fnv1a(id); the static mug op stays" | steam |
| `placement.test.ts` › "ambient:true: a catalog row with custom image or placeholder art, or a row remapped to a key without anim, gives no item; a row remapped to `prop.mug` animates" | resolved key rule |
| `placement.test.ts` › "ambient:true: an anim whose frame is missing from the manifest gives no item" | runtime fallback |
| `placement.test.ts` › "ambient:true: mode `replace` is ignored this ticket (base drawn static, no item)" | Split (GAME-009.1) |
| `placement.test.ts` › "present seat: screen op per monitor plus one pulse ambient item each; away/undefined presence: neither" | AC2 |
| `placement.test.ts` › "states.on (fixture manifest): a present seat draws `device.monitor.s.on` instead of the base and emits no screen op or pulse; an away seat draws the base; an image monitor keeps the screen rect" | AC1 states path |
| `sprite-manifest.test.ts` › "a manifest without states/anim validates as before" | AC1 |
| `sprite-manifest.test.ts` › "valid states/anim validate" plus one case per rejection: unknown field in anim; mode not over/replace; frames < 2 or > 8; a frame missing from `frames`; a frame not a variant of this base (replace frame 0 = base is allowed); ms non-integer, < 125, not a multiple of 125, > 10000; offset not an integer pair or outside ±64; states.on missing / not a variant of the base; states/anim on a variant; states/anim on `avatar.*` | validator |
| `pack.test.ts` › "a variant key without export or map art is skipped, not a placeholder" | A3 pack |
| `pack.test.ts` › "states/anim are copied to the base frame only when every referenced frame is map/export" (custom `registry` option: one base with an export variant, one whose variant has no art) | A3 pack |
| `pack.test.ts` › "selfCheck rejects an anim with ms 100, a frame from another base, and anim on a variant" | selfCheck mirrors validator |
| `registry.test.ts` (scripts) › "variant keys: variantOf names a non-variant key, optional, dir null, same layer and tiles as the base; base states/anim reference only its own variants" | registry rules |
| `src/lib/sprites/registry.test.ts` (new) › "no variant key in paletteEntries, LIBRARY_ITEMS, DEVICE_SPRITE_FAMILIES, spriteInfo, spriteChoices / spriteAllowedFor" | A3 five enumerators |
| `paint.test.ts` › "paintWalkers fills a pulse op at its whole-pixel screenRect with PULSE_FILL, frames unchanged" | pulse paint |
| `paint.test.ts` › "paintWalkers draws painters in order: an idle mask erases before ambient ops are drawn" (call order in the fake ctx) | z-order with masks |
| `paint.test.ts` › "paintRoom ignores `list.ambient`" | AC5 |
| `committed-atlas.test.ts` › "every pre-GAME-009 frame is unchanged" | constraint |
| `committed-atlas.test.ts` › "prop.mug carries anim over fx.steam.0..2 (export); no `device.monitor.*.on` frame and no `states` in the committed manifest" | pack outcome |

## Approach
1. **Base snapshot and fixture first** (before any art or registry change):
   `mkdir -p .cache/sprites/base-009; git show origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/base-009/office.png` (same for `office.json`).
   Generate `scripts/sprites/fixtures/atlas-before-game-009.json` with a one-off `node --input-type=module -e` that
   imports `frameDigest` from `scripts/sprites/pack.mjs` and runs over every key (GAME-007 impl-log "Commands"). Record the
   key count; GAME-007 left 238 frames, so confirm the number.
2. **Types and registry (A3).** Add the types (types.ts). Add the 7 variant entries and the `anim`/`states` fields in
   `keys.json`. Add `isPlaceableKey` / `PLACEABLE_ENTRIES` in registry.ts. Use them at the five enumerators (palette.ts:24,
   library.ts:25, device-sprites.ts:7, validate/layout.ts:79-83, map-items/art.ts:25). `spriteAllowedFor` covers
   `spriteChoices` and the server edit check. Variant naming: `<base>.on` for the on state and `fx.<name>.<i>` for over
   frames; `dir` is always null, so `resolveFrameKey` and every `key.slice(0,-2)` never see a variant.
3. **Validator** (`sprite-manifest.ts`), with the same rules mirrored in pack `selfCheck`:
   - `states` is an object with only `on`, a string that is a key in `frames`, and `REGISTRY[on].variantOf === key`.
   - `anim` is an object with only `mode` (`"over"` or `"replace"`), `frames` (2–8 strings, each in `frames` and a variant
     of this key, except that frame 0 of `replace` may be the key itself), `ms` (an integer, a multiple of 125,
     125 ≤ ms ≤ 10000) and optional `offset` (an integer pair, each in −64..64).
   - Neither field is allowed on a variant key or on `avatar.*`.
   - A manifest without these fields gives exactly today's result.
4. **Pack.**
   - `resolveSources`: after the export and map branches, `if (registry[key].variantOf) continue;` (no placeholder).
   - `buildManifest`: set `frames[k].states` / `frames[k].anim` from the registry when every referenced key is in
     `items` with source `map`/`export`. Otherwise leave them out, so the key draws as today. This means the
     `device.monitor.*.on` variants (no art) are absent and no `states` ship.
   - Export `selfCheck` for tests.
   - Update `pack.test.ts:179`.
5. **Steam art (A4).**
   - Write `assets/art/derive/fx-steam-{0,1,2}.json`: CC0 2dPig cell, `clear` all of it, `paint` a 3-frame wisp of about
     7×9 in `#eef1f5`/`#dfe3ea` with no outline.
   - Run `pnpm sprites:derive assets/art/derive/fx-steam-0.json assets/art/derive/fx-steam-1.json assets/art/derive/fx-steam-2.json`.
     Pass only these files; a bare `runDerive()` re-renders every file.
   - Tune `prop.mug.anim.offset` by eye so the wisp rises from the cup rim (mug frame 15×17 at anchor [8,5]). Start at
     about `[4, -8]` and record the final value in impl-log.
   - Then run `pnpm sprites:pack --keep-atlas` (no `--force`), `pnpm format`, and `pnpm sprites:contact` plus a one-off
     crop at 4x for Ming's review (in `.cache/`, not committed).
6. **Pure picker** `src/lib/sprites/ambient.ts`. It imports types only from `./placement` and `./types`, the same pattern
   as idle.ts.
   - `ambientIndex(n, ms, now, seed)`: `k = max(1, floor(ms/125))`, `tick = floor(now/125)`,
     `mod(floor((tick + seed % (n*k)) / k), n)`. Every boundary falls on the global 125 ms grid (architect R-B). Ambient
     alone therefore changes the key at most 8 times a second, for any number of items (A1).
   - `ambientFrameKey(items, now)`: the indexes joined.
   - `ambientPainters(items, now, manifest)` returns `{ ops, alpha: 1 }[]`:
     - "frames" items give a `FrameOp` (`layer: "overlay"`, `tint: null`, w/h from the manifest; skipped if missing).
     - "pulse" items give a `PulseOp` (`{ type: "pulse" } & Rect`) on index 1 only.
   - `ambientOn({ presenceView, reduced, failed })` is a copy of `idleOn`. `ambientTicking({ items, hidden })`.
7. **Placement** (opt-in `art.ambient`, A2):
   - `AmbientItem = { id; seed; ms; n; x; y } & ({ kind: "frames"; keys: string[] } | { kind: "pulse"; w; h })`.
   - `emitItem` (524-559): when `art.ambient`, the item has no `custom`/`image`, and
     `manifest.frames[item.key].anim?.mode === "over"` with every frame present, push a frames item. Its x/y are the
     emitted op's top-left plus `offset`, and its seed is `fnv1a(item.id)`. `item.key` is the resolved art key, so admin
     remaps are followed and custom art never animates. The static op is untouched. `replace` is ignored here
     (GAME-009.1).
   - Device loop (439-470): a seat is on when `art.presence?.[seat.id] === "present"` and its view has an `avatarSeed`.
     For a monitor with frame art (`d.art.type` neither image nor placeholder) whose
     `manifest.frames[d.key].states?.on` exists in the manifest, `addItem` the on key and push no monitor rect. That
     means no screen op and no pulse. Otherwise behaviour is as today.
   - Seat loop (600-604): next to each `screen` op, when `art.ambient`, push a pulse item over the same rect with
     `ms: 500`, `n: 2` and seed `fnv1a(`${s.id}:screen:${i}`)`. The static `screen` op stays as the base and the fallback
     (A4, A6).
   - Return `...(art.ambient ? { ambient } : {})`. Ambient rects are not unioned into `bounds`, so the fit and canvas size
     do not depend on motion settings. Steam over a mug in row 0 may be clipped at the room edge; this is accepted.
8. **Overlay** (WalkLayer.tsx, paint.ts):
   - `paintWalkers` painters accept `FrameOp | PulseOp`. A pulse is `fillRect` at `screenRect` with
     `PULSE_FILL = "rgba(214,232,255,.35)"` (§3 glare `#d6e8ff`).
   - Painter order is `[...idlePainters, ...ambientPainters, ...walkers]`. Ambient goes after idle because an idle seat's
     desk mask (`destination-out`) would otherwise erase a pulse on that desk's monitor. This matches the static layer,
     where `screen` ops sit on the `overlay` layer above avatars. The frontend consult's "ambient first" is therefore
     adjusted.
   - `lastKey` = `idleFrameKey + "|" + ambientFrameKey`. The 50 ms interval repaints only when that combined key changes.
   - `ticking = idleTicking({ seats: idle.length, hidden }) || ambientTicking({ items: ambient.length, hidden })`, so the
     interval is cleared while the tab is hidden.
   - On paint failure, call `onIdleFail` if idle is non-empty and `onAmbientFail` if ambient is non-empty.
   - Add `ambient` to the layout-effect deps.
   - **State in the plan and in a code comment:** while a walk runs, the existing rAF loop repaints at up to 60 fps
     (PRE-07 walk behaviour). Ambient frames ride along without adding repaints. The ≤ 8 fps cap (A1) applies to ambient
     animation: ambient alone never causes more than 8 repaints a second. Idle blink and typing timing are unchanged.
9. **RoomMap** (141-162, 241-251):
   - Add `const [ambientFailed, setAmbientFailed] = useState(false)` and
     `ambientEnabled = ambientOn({ presenceView: presenceView !== undefined, reduced, failed: ambientFailed })`.
   - Pass `ambient: ambientEnabled` to `buildDrawList` and add it to the memo deps. Set `ambient = list?.ambient ?? []`.
   - Mount the overlay when `walks || idle || ambient` is non-empty. Pass `ambient` and
     `onAmbientFail={() => setAmbientFailed(true)}`.
   - Under reduced motion or after a failure, nothing ambient is built or mounted (A6).
   - EditorCanvas, thumbnails, the sign-in scene and small-world never pass the option.
10. **Shadow audit (A5).** List the registry keys with `blocks: true` on `furniture` that have `shadow: false`, and record
    them in impl-log. Do not change `keys.json` shadows here, because that is a visual change to static rendering (AC1).
    Any candidates go to a follow-up.
11. **Docs.** Add the style guide §8b "Ambient frames (GAME-009)" section and the §7 row.
12. **Checks.** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- R1: picker and types in `src/lib/sprites/`; ui imports lib only; no server code.
- R3: no config.
- R4: plant sway, shadow fixes and the idle-on-grid change are follow-ups.
- R5: tests above.
- R6, R7, R2: not touched.
- D78: display only.
- UI copy: none (the canvas is `aria-hidden`).

## Specialist input used
- Architect finding 1 (glow and shadows already ship): **adopted**. AC2 builds on the static `screen` op, and shadows are
  audit only.
- Architect R-A (registry `states`/`anim`, `variantOf`, `isPlaceableKey` at five enumerators, pack skips art-less
  variants, validator/selfCheck): **adopted** (A3). The fifth enumerator is wired through `spriteAllowedFor`, which also
  covers the server edit path the architect did not list.
- Architect R-B (125 ms global grid, whole-tick fnv1a phases, opt-in `ambient`, presence view only): **adopted** (A1, A2).
- Architect R-C: "over" **adopted**. The `states` static path is **adopted** with fixtures (A4). "replace" runtime is
  **deferred** to GAME-009.1; the validator accepts it now.
- Architect R-D option (a) (pack-time Imersa variants): **rejected**. All art is original paint (A4). Option (b), plant
  sway as a follow-up, is **adopted**.
- Architect finding 6 (do not derive from `office.png`): **adopted**. Steam is painted over a fully cleared CC0 cell.
- Frontend: keep `paintRoom` static, extend the overlay canvas, use one interval with repaint on the combined key, add a
  fail path, and do not mount under reduced motion. All **adopted**.
- Frontend: "ambient before idle/walkers": **adjusted** to idle → ambient → walkers because of `eraseMask` (frontend
  risk 2).
- Frontend: WalkLayer fake-timer component test: **replaced**. Vitest runs `environment: "node"` without jsdom
  (vitest.config.ts:16). The cap is proven on the pure `ambientFrameKey`, and the wiring is a code read plus Ming's
  manual check.
- Frontend: dirty-rect clearing: **not adopted** (measure first; follow-up if Ming's busy-room check shows cost).

## Assumptions
Planner assumptions for Ming (non-blocking; from the orchestrator's brief):
- **A1** The 8 fps cap is for ambient animation only. A global 125 ms tick grid with whole-tick fnv1a phases keeps
  ambient at ≤ 8 repaints a second however many items there are. Idle blink (150 ms) and typing (250 ms) are unchanged, so
  the overlay's total rate can exceed 8/s when idle characters are present. During walks the overlay repaints at 60 fps,
  as it already does today.
- **A2** Ambient runs only on the check-in presence view, through the opt-in `ambient` option of `buildDrawList`
  (spec 1339 "On the check-in view map"). The plain room page, editor, thumbnails, sign-in scene and small-world stay
  static.
- **A3** Data model per architect R-A: `states`/`anim` on base entries in `keys.json`, variant keys with `variantOf`,
  `isPlaceableKey` at all enumerators with tests, pack skips art-less variants, and validator plus selfCheck rules.
- **A4** Original paint only (no Imersa-derived pixels, no separate Imersa crops committed). Steam `fx.steam.0..2` is an
  "over" anim on `prop.mug`. The monitor "glow pulse" is code-drawn (a 2-frame rect pulse over the static screen rect, no
  art), because a frame per monitor direction is not cheap. Monitor-on keeps today's static `screen` rect as base and
  fallback. The `states.on` path is implemented and tested with fixture manifests; the `device.monitor.*.on` registry
  variants ship without art, so pack leaves `states` out of the real manifest. Plant sway is GAME-009.1.
- **A5** Contact shadows stay as today's rects (§4: 18% `#202a3a`, 4 px). Audit only; missing `shadow: true` keys are
  listed in impl-log for a follow-up, not changed.
- **A6** Under reduced motion (or after an overlay failure) the ambient overlay does not mount: "over" frames (steam) and
  the pulse disappear, and static states stay (the static screen glow, the base mug).
- Ambient fallback: `ambientFailed` mirrors `idleFailed`, so a failed overlay paint turns ambient off and the map stays
  static.
- Over-frame placement: the over frame's top-left = the base op's top-left + `anim.offset`; its own anchor is ignored.
  The steam frame `ms` is 250 (2 ticks). Pulse `ms` is 500.
- Deploy skew: an open tab running the old client that fetches the new `office.json` will reject `anim` and the
  `fx.steam.*` keys (strict validator) until reload. Earlier GAME tickets that added keys had the same exposure; accepted.
- Atlas churn: new frames repack coordinates (large `office.png/json` diff). The `--keep-atlas` byte-for-byte test and
  the new pre-GAME-009 fixture test prove that no old frame changed.
- Z-order: overlay ambient draws above all static furniture and above idle characters (steam may cross a seated head
  next to a mug). Accepted, and consistent with static `screen` ops on the overlay layer.
- Hotspots:
  - `placement.ts` and the layout-editor/library enumerators are also touched by `SIM-109` (PLANNING, draws desk-only and
    chair-only seats) and `SIM-108` (PLANNING, layout editor seat sets) on `main`. Expect a rebase when
    `feature/change-game-ui` merges into `main`.
  - `GAME-010` (BACKLOG, depends on this ticket) will build on WalkLayer, RoomMap and paint.ts.

## Blocking questions
None.

## Split proposal
- **This ticket (GAME-009):** manifest states/anim mechanism (registry, validator, pack, selfCheck), placeable-key
  filter, ambient picker and overlay wiring, steam art, monitor pulse, states.on path (fixtures), shadow audit, docs.
- **Follow-up GAME-009.1 Plant sway (P3, S/M):**
  - Runtime `replace` mode: the item leaves the static list for the overlay when ambient is on, with a z-order review.
  - Original sway frames for `plant.small`/`plant.large`. Ming decides whether Imersa-derived variants may live only
    inside the atlas (architect open question 2).
  - Plus any monitor-on art (`device.monitor.*.on`).
- **Possible follow-ups:**
  - Shadow fixes from the A5 audit.
  - Idle blink/typing on the 125 ms grid, if Ming wants the cap to cover the whole overlay.
  - Dirty-rect overlay clearing, if the busy-room check shows cost.
