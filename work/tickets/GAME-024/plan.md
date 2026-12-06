Status: READY

# Plan — GAME-024: Draw uploaded wardrobe items on maps and in the member picker

## Scope summary
Ticket (work/tickets/GAME-024/ticket.md):
- Goal: "A member who wears an uploaded item is drawn with it on room maps, in chat/presence heads and in the member look picker."
- Scope: "Load uploaded sheets (`GET /api/wardrobe-items/[id]/sheet`, bearer, ETag) for items worn on a map / offered in the picker; build frames with the GAME-023.1 sheet-to-frames helper; draw them through the existing character renderer." and "Cache by item id and version; fall back to the base layer while loading or on error."
- Technical notes: "number of sheet fetches per map load; caching; `image_version` is not in the item DTO yet."
- Scope reference: spec VIS-06/VIS-07 (D137). The ticket was approved as a follow-up by Ming (2026-12-05, batch 2026-12-05-1).

The GAME-023.1 plan (*Decisions for Ming* W-D, W-F) and the GAME-023.2 plan (*Assumptions*) already leave these to GAME-024:
- "the server `imageVersion` and the `fromRefs` change";
- R-4 `withLoadedItems`;
- "Whether an uploaded outfit's pants part takes the pants colour".

Rules that apply:
- CLAUDE.md R1 (layers), R2 (no migration needed), R3, R4, R5.
- R6: both changed reads are already scoped by `org_id = $1` through `orgQuery`.
- R7: no route handler changes.
- No new dependency, no hex literals, Vitest node environment.

## Decisions for Ming (each has a default; approving the plan accepts the defaults)
| # | Question | Default |
|---|---|---|
| G-A | Server change (consult OQ 1) | **Yes.** Add `image_version` to the two org-scoped item reads and `imageVersion: number \| null` to `LookOptions.items` and `WardrobeItemDto` (`null` for builtin rows). The member's resolved character carries `u-<uuid>-<version>` as the item key. No migration, no new route, no auth change. This triggers the security reviewer (`src/server/`). |
| G-B | Heads (consult OQ 2) | **Add AC 4:** "Chat authors, Who's here rows and the welcome card draw worn uploaded headwear and face." The @-mention list draws them when the same sheet is already loaded on the page, and the base look otherwise. Its suggestions live inside `ChatComposer`, and lifting them is not worth the extra edit. A follow-up can do it if Ming wants. |
| G-C | Uploaded outfit pants (consult OQ 3, OQ-98) | **Shirt tint only.** The uploaded outfit is one `avatar.top.<key>` layer in the shirt colour (023.1 W-F). `fromRefs` keeps the builtin outfit shape (`pants.item = key`). The atlas has no `avatar.pants*` frames (checked: 0 matches in `public/sprites/office.json`), so the pants part takes no pants colour. |
| G-D | Where the loading fallback happens (consult R-4) | **Inside `resolveCharacter`** (`src/lib/sprites/character.ts:178`). It is the single point that maps, walks, idle, previews and heads all go through. An uploaded key with no frame in the manifest counts as "not loaded" and is drawn as the base layer. This means no extra wiring per surface. See *Specialist input used*. |
| G-E | Fallback colour of a non-recolourable uploaded top while it loads (consult risk) | **Accept.** The base shirt is drawn white until the sheet arrives. |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Room maps draw worn uploaded items. | `resolve.test.ts › fromRefs gives u-<id>-<v> for uploaded top, outfit (top and pants), face, headwear with hairMode`; `worn-sheets.test.ts › uploadedRefsOf …`, `› wornLayers merges only ready entries`; `character.test.ts › uploaded key with frames in a merged manifest resolves to the sheet key`; `look-options.db.test.ts › imageVersion for uploaded rows, null for builtin`. Local run: insert an uploaded item (as in `sheet.db.test.ts:49`), wear it, open a room map, and the item is drawn. |
| 2 | The member look picker shows and previews uploaded items. | `pixel-look-state.test.ts › uploaded items with imageVersion are offered; top group = slot top + outfit` (replaces the case at lines 42-53); `› pickerSheetRefs lists offered and worn uploaded items with versions`; `pickerLookWith` on an uploaded id gives the uploaded key. Local run: the Profile → Character picker lists the uploaded item, and its card and the stage show it once loaded. |
| 3 | Missing or failed sheets fall back to the base look without errors. | `character.test.ts › unloaded uploaded face/headwear are dropped (no missing, hair full); unloaded uploaded top falls back to avatar.shirt; builtin missing face still reported`; `pixel-look-preview.test.ts › headOpsOf / posePreview with an unloaded uploaded face or headwear return the base head/box, not null`; `worn-sheets.test.ts › failed and loading entries add no layer; [] returns the same atlas`. |
| 4 | (G-B) Chat authors, Who's here and the welcome card draw worn uploaded headwear and face. | `worn-sheets.test.ts › checkinRefs collects seat views, chat authors and me`; `pixel-look-preview.test.ts › headOpsOf draws the uploaded headwear key from a merged manifest`. Local run on the check-in page. |

## Ming verification after merge
- On the deployed app with a real Drive-backed upload: wear an uploaded top and an uploaded headwear, then open a room map, the check-in chat and the picker. Replace the sheet and confirm open maps show the new art at the next layout load.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/character-options/look-options.ts` | Items query (lines 35-47): add `image_version` to the select and the row type. Mapping (53-60): `imageVersion: r.builtin_key === null ? r.image_version : null`. | G-A, AC 1. Org-scoped read unchanged (R6). Security review. | no |
| `src/server/wardrobe/wardrobe.ts` | `ItemRow` (14-22) gains `image_version: number`. `ITEM_COLS` (24) gains `image_version`. `itemToDto` (26-34) maps `imageVersion` as above. | G-A, AC 2 (the picker reads `GET /api/wardrobe-items`). Security review. | no |
| `src/server/wardrobe/sheet.ts` | Line 259: `returning ${ITEM_COLS}, image_version` → `returning ${ITEM_COLS}` (avoids a duplicate column; `rows[0].image_version` keeps working). Line 253 row type: `ItemRow` alone. | Follows the `ITEM_COLS` change. Security review. | no |
| `src/lib/wardrobe/types.ts` | `WardrobeItemDto` (29-37) gains `imageVersion: number \| null` with a doc line ("sheet version of an uploaded item; null for builtin"). | G-A. | no |
| `src/lib/character-look/types.ts` | `LookOptions.items` (48-55) gains `imageVersion: number \| null`. | G-A. | no |
| `src/lib/character-look/resolve.ts` | `fromRefs` (66-90): `const keyOf = (i) => i?.builtinKey ?? (i && i.imageVersion !== null ? uploadedItemKey(i.id, i.imageVersion) : null)`. Use it for `topKey` (69), `face` (87) and `headwear` (88-89, still needs `hairMode`). `isOutfit` stays `slot === "outfit" && topKey !== null`, so an uploaded outfit sets `pants.item = key` (G-C). `parseCharacterLook` is unchanged (`ITEM_KEY` already accepts the key). | R-1, AC 1, AC 4. | no |
| `src/lib/sprites/character.ts` | Add exported pure `withLoadedItems(look, manifest)`. For a `top`/`pants`/`face`/`headwear` item that parses with `parseUploadedItemKey` (023.1) and has no own frame among its probe keys, it sets: `top.item`/`pants.item` to `null` (colour kept), and `face`/`headwear` to `null`. Probe keys: top and pants use `avatar.top.<k>.stand.{s,e,n,w}`; face uses `avatar.face.<k>.{s,e,n,w}`; headwear uses `avatar.headwear.<k>.{s,e,n,w}`. It returns the same object when nothing changes. Call it as the first line of `resolveCharacter` (178-186) and use the result for `mode` and the candidates. | R-4 at one point (G-D), AC 3. Builtin keys never parse, so builtin behaviour (including `missing` reports) is unchanged. | no |
| `src/lib/sprites/worn-sheets.ts` (new) | `type WornRef = { id: string; version: number; slot: WardrobeSlot }`. `uploadedRefsOf(looks: Iterable<CharacterLook \| null \| undefined>): WornRef[]` takes `top.item` → slot `top`, `face` → `face` and `headwear.item` → `headwear`. Pants is skipped because it is the same key as the outfit top. Results are deduped by `id@version` and sorted. `refsKey(refs): string` gives a stable memo key. | R-2 pure part; AC 1, AC 4. | no |
| `src/ui/roomlayout/worn-sheets.ts` (new) | Pure `wornLayers(base: Atlas, refs, get)`. `get` is the 023.2 store's `get(id, version)`. Only `{image, present}` entries become `sheetLayer(base.manifest, { slot, key: uploadedItemKey(id, version) }, present, image)`. Returns `withSheets(base, layers)` (023.1), so no ready entries returns `base`, the same object. | R-2/R-3; testable in node. | no |
| `src/ui/roomlayout/useWornSheets.ts` (new) | `useWornSheets(base: Atlas \| null, refs: readonly WornRef[]): Atlas \| null`. It uses 023.2's `useWardrobeSheets()` binding (store plus change counter). An effect keyed by `refsKey(refs)` calls `want(refs)`. A `useMemo` on `[base, refsKey, changeCounter]` returns `wornLayers(…)`. Returns `base` when base is null or `refs` is empty, and then makes no fetch. | Shared hook for the three surfaces. | no |
| `src/ui/roomlayout/RoomMap.tsx` | Line 125: `const { atlas: office, failed, setFailed } = useAtlas()`. Then `const refs = useMemo(() => uploadedRefsOf(Object.values(seatViews).map((v) => v.character)), [seatViews])` and `const atlas = useWornSheets(office, refs)`. Every existing use (149, 172-207, 283 `WalkLayer`) then gets the merged atlas. Walkers come from `seatViews` (`walk.ts:28`, `placement.ts:552`), so they are covered. | R-5, AC 1. Covers every map (check-in, portal, rooms). | no |
| `src/ui/checkin/CheckinPage.tsx` | Line 186: `const { atlas: office } = useAtlas()`. After `me` (295) and before the early returns: `const refs = useMemo(() => uploadedRefsOf([...Object.values(mapView?.seatViews ?? {}).map((v) => v.character), ...chatPanel.view.messages.map((m) => m.author.character), me.character]), [/* memo on refsKey of the result */])` and `const atlas = useWornSheets(office, refs)`. The rest of the file keeps using `atlas` (326, 401, 407, 434). | R-5, AC 4. | no |
| `src/ui/portal/pixel-look-state.ts` | `offered()` item filter (line 84): `!i.hidden && (i.builtinKey !== null \|\| i.imageVersion !== null)`. Update the doc at 53-56 ("items only when they have art"). Add pure `pickerSheetRefs(s: PickerState): WornRef[]`: every item in the `top`/`headwear`/`face` offers (worn notOffered rows included) whose DTO row has `imageVersion !== null`, as `{ id, version, slot }`. Returns `[]` without dtos. | R-5, AC 2. | no |
| `src/ui/portal/usePixelLook.ts` | After line 28: `const refs = useMemo(() => pickerSheetRefs(state), [state.dtos, state.saved])` and `const drawn = useWornSheets(atlas.atlas, refs)`. Return `atlas: drawn` (line 89). | R-5, AC 2. Every picker surface (`ProfileTab` → `PixelLookPicker`, `LookStage`, `LookGrid`) already takes this atlas. | no |
| `src/lib/character-look/test-options.ts` | Seed items get `imageVersion: null` (line 35-42). | Typecheck after the type change. | no |
| `src/ui/portal/test-look.ts` | `item()` (29-44) adds `imageVersion: key === null ? 1 : null`. | Fixture. | no |
| `src/ui/characters/test-wardrobe.ts` | `item()` (11-26) adds `imageVersion: null`, with an `over` override. | Fixture (typecheck). | no |
| Other test literals the typecheck flags (expected: `src/lib/character-look/refs.test.ts` ~97, `src/server/wardrobe/wardrobe-edit.db.test.ts:73` `toEqual`, `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts`, `src/server/wardrobe/sheet.test.ts` mock rows) | Add `imageVersion` / `image_version` only. | Fixture; record each one in impl-log. | no |

No file matches a High path in `.claude/loop.config.md`. The `src/server/` files trigger `security-ai-generated-code-auditor` (review triggers).

## Data model / migration
None. `wardrobe_items.image_version integer not null default 0` already exists (`db/migrations/20261204200000_wardrobe_items.sql:17`). Uploads insert version 1 and replace adds 1 (`src/server/wardrobe/sheet.ts:136,257`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/wardrobe-items` (existing) | unchanged | each item gains `imageVersion: number \| null` (additive) | unchanged | unchanged |
| GET | layout, chat and mentionable answers (existing) | unchanged | `character.top.item` / `pants.item` / `face` / `headwear.item` may now be `u-<uuid>-<version>` for uploaded items. The shape is unchanged and it passes the existing wire check (`resolve.ts:122`). | unchanged | unchanged |

Old clients during a deploy miss the frame and draw the base layer. Their previews and heads may show the grey placeholder for an uploaded face or headwear until reload (consult risk, accepted). The version is a non-secret counter already in the sheet ETag.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/character-look/resolve.test.ts › fromRefs: uploaded top → top.item u-<id>-<v>, shirt colour if recolourable else white` | AC 1 |
| `› uploaded outfit → top and pants carry the key (G-C); pants colour rule as builtin` | G-C |
| `› uploaded face and headwear (hairMode kept) carry the key` | AC 4 |
| `› uploaded row with imageVersion null (defensive) → base, as today` | AC 3 |
| `› builtin results unchanged (existing parity cases green)`; `› parseCharacterLook accepts an uploaded key` | regression, wire |
| `src/lib/sprites/character.test.ts › withLoadedItems: unloaded uploaded face/headwear → null, hair mode back to full, nothing in missing` | AC 3 |
| `› unloaded uploaded top/pants → item null, colour kept; base avatar.shirt drawn` | AC 3 |
| `› loaded (merged manifest from sheetFrames) → sheet keys resolve; headwear w resolves to e flipped` | AC 1 |
| `› builtin face with no frame is still reported missing; same look object returned when nothing changes` | no behaviour change |
| `src/lib/sprites/worn-sheets.test.ts › uploadedRefsOf: top/face/headwear refs, outfit pants not doubled, dedupe across looks, builtin and null ignored, sorted` | R-2 |
| `› refsKey stable for the same set in another order` | churn |
| `src/ui/roomlayout/worn-sheets.test.ts › wornLayers: only ready entries become layers; loading/failed/null add none; no ready entry returns base (same object); keys use uploadedItemKey` | AC 1, AC 3, atomic |
| `src/ui/portal/pixel-look-preview.test.ts › headOpsOf / posePreview: unloaded uploaded face/headwear give the base box (not null); loaded headwear key drawn from a merged manifest` | AC 3, AC 4 |
| `src/ui/portal/pixel-look-state.test.ts › uploaded items with imageVersion are offered; top group = slot top + outfit` (replaces lines 42-53) | AC 2 |
| `› pickerSheetRefs: offered and worn hidden uploaded items with versions; builtin excluded; [] without dtos` | AC 2 |
| `› choose accepts an uploaded id; pickerLookWith gives the uploaded key` | AC 2 |
| `src/server/character-options/look-options.db.test.ts` (new, `pnpm test:db`) `› readLookOptions: imageVersion = image_version for an uploaded row, null for builtin; other org's rows absent` | G-A, R6 |
| `src/server/wardrobe/wardrobe.db.test.ts › listWardrobeItems: uploaded item imageVersion 1, builtin null` | G-A |

## Approach
1. **Preconditions.** Branch `ticket/GAME-024` from `origin/main` (D144). Confirm that GAME-023.1 and GAME-023.2 are merged and expose the names this plan uses (see *Assumptions*). If one is missing, stop and report; do not re-implement it.
2. **Server and types (G-A).** Edit `look-options.ts`, `wardrobe.ts`, `sheet.ts:253,259`, `lib/wardrobe/types.ts` and `lib/character-look/types.ts`. Fix the fixtures the typecheck flags. Add the two DB tests. Every changed read keeps `where org_id = $1` through `orgQuery` (R6). No route, auth or status code changes (R7).
3. **Key in `fromRefs`.** Add `keyOf` with `uploadedItemKey` from `src/lib/sprites/wardrobe.ts` (lib → lib). Add the resolve tests.
4. **Fallback in the renderer (G-D).** Add `withLoadedItems` in `character.ts` and call it first in `resolveCharacter`. Add the character and preview tests. Keep the check cheap: a quick `startsWith("u-")` test before parsing, and at most four `Object.hasOwn` probes per uploaded layer.
5. **Refs and layers.** Add `src/lib/sprites/worn-sheets.ts` (pure), `src/ui/roomlayout/worn-sheets.ts` (pure, on top of 023.1's `withSheets`/`sheetLayer`) and the `useWornSheets` hook (on top of 023.2's `useWardrobeSheets` store; `want`/`get` per its plan).
   - Frames and image arrive together because the store publishes `{image, present}` atomically and `sheetLayer` is only called with a ready entry (consult ordering hazard).
   - A failed `{id, version}` stays failed for the page mount (023.2 store rule) and is never retried on a poll.
6. **Wiring.** `RoomMap` (all maps), `CheckinPage` (chat, Who's here, welcome card, composer, all through the props they already take) and `usePixelLook` with `offered()` and `pickerSheetRefs`. `PreviewCanvas`, `PixelHead` and `paint.ts` need no change: they resolve images through 023.1's `frameSource`.
7. **Fetch count (R-6).**
   - A map load makes one request per distinct uploaded `{id, version}` worn by occupants that the store does not hold yet, and 0 on polls.
   - The picker requests each offered uploaded item once.
   - Orgs without uploads make no request and get no new atlas identity, because `withSheets(base, [])` returns `base`.
   - On the check-in page, `RoomMap` and `CheckinPage` each have their own store, so a sheet can be requested twice per page mount. The second request revalidates with the ETag (304 before Drive, `src/server/wardrobe/sheet.ts:187`). Accepted. A shared store is a follow-up if it shows up in practice.
8. **Rules.**
   - R1: lib files import lib only; the new ui files import lib and ui (`../roomlayout`) via `@/`. Run `pnpm check:layers`.
   - R3: no config. R4: inside this list. R5: the tests above.
   - No hex: no colour is added. No copy is added.
9. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. CI runs `pnpm test:db` for the two DB tests.

Rough size: about 230 source lines (lib ~75, server ~10, ui pure + hook ~80, wiring ~45, picker ~20), plus about 350 test lines and the fixture edits. Below the 600-line split line.

## Specialist input used
`consult-software-architect.md`:
- R-1 (version in the item key; `imageVersion` in `readLookOptions` and `WardrobeItemDto`; no-collision test): adopted. The helper and its no-collision test come from GAME-023.1 (W-D). This plan only calls it.
- R-2 (store keyed by `{id, version}`, at most 4 in flight, shared `getSheet`, atomic publish): adopted through GAME-023.2's `wardrobe-sheets.ts`, `useWardrobeSheets.ts` and `createWardrobeSheetApi`. The consult named the multi-look hook `useWardrobeSheets(baseAtlas, looks)`. 023.2 took that name for the store binding, so this ticket's hook is `useWornSheets`.
- R-3 (`frameSource`, `Atlas.sources`): adopted through GAME-023.1. No paint change here.
- R-4 (`withLoadedItems`): adopted with one change. The "loaded" predicate is the merged manifest itself (does the key have a frame?). It runs once inside `resolveCharacter`, not at every surface, so maps, walks, idle, previews, heads and small-world scenes all get it without wiring. Builtin keys never parse as uploaded keys, so builtin behaviour and `missing` reports are unchanged.
- R-5 (wiring of maps, check-in and picker): adopted. For the @ list, see G-B.
- R-6 (fetch count): adopted (Approach 7).
- R-7 (tests): adopted. The store tests are in GAME-023.2, and the `frameSource` tests are in GAME-023.1.
- Open questions 1-3: defaults G-A, G-B, G-C. OQ 4 was answered by the 023.1 plan (W-D, W-E).
- Split line (024.1 = picker): not needed. The estimate is about 230 source lines because 023.1 and 023.2 deliver the shared layers.

## Assumptions
These pieces from merged GAME-023.1 are used with the signatures in its plan:
- `uploadedItemKey(id, version)` and `parseUploadedItemKey(key)` in `src/lib/sprites/wardrobe.ts`;
- `sheetFrames(slot, keyPrefix, base, present)` and `presentCells(slot, pixels)` in `src/lib/sprites/wardrobe-sheet-frames.ts`, used only indirectly and in tests;
- `Atlas.sources` in `loadAtlas.ts`;
- `frameSource(atlas, key)`, `withSheets(base, layers)` and `sheetLayer(base, { slot, key }, present, image)` in `src/ui/roomlayout/frame-source.ts`;
- `paint.ts` resolving images through `frameSource`.

`wornGrid` is not used. These pieces from merged GAME-023.2 are used with the signatures in its plan:
- `createWardrobeSheetApi` in `src/ui/roomlayout/wardrobe-sheet-api.ts`;
- `createWardrobeSheets` with `want(entries: {id, version, slot}[])`, `get(id, version)` → `{image, present} | "loading" | "failed" | null`, `drop`, `dispose`;
- `useWardrobeSheets.ts`, the React binding.

If the merged binding's return shape differs, for example in the change-counter name, adapt `useWornSheets` and record it in impl-log. Do not edit the 023.2 files unless a change is needed. If one is, it must be additive and recorded.

Other assumptions:
- The store's size check uses `wardrobeTemplate(slot)`. `top` and `outfit` share `BODY_ROWS` (`src/lib/sprites/wardrobe-template.ts:21-26`) and the same `avatar.top.` prefix. So a ref built from a look (layer `top`) and one built from a picker DTO (slot `outfit`) for the same `id@version` give the same sheet and frames. Whichever arrives first is stored.
- Uploaded ids are canonical lowercase UUIDs (Postgres `uuid` text output), which meets `uploadedItemKey`'s precondition. DB constraint `num_nonnulls(builtin_key, image_drive_file_id) = 1` (migration :35) means `builtin_key === null` always comes with a sheet. The `imageVersion !== null` guard is only defensive.
- Uploaded headwear always has `hair_mode` (migration :36).
- The 023.x plans' admin preview uses `lookWithItem` (`pants.item = key` for outfits). That matches this plan's `fromRefs` (G-C), so the admin preview and the map draw an uploaded outfit the same way.
- Hotspots:
  - `src/ui/characters/test-wardrobe.ts` and `src/lib/character-look/test-options.ts` may also be edited by GAME-023.2's tests. Expect a small rebase.
  - `src/ui/roomlayout/*` is GAME-023.1/023.2's base, which is merged before this ticket is built; this ticket only adds files there and edits `RoomMap.tsx`.
  - No ticket in `IN_PROGRESS`, `REVIEW` or `DONE` edits `RoomMap.tsx`, `CheckinPage.tsx`, `usePixelLook.ts`, `pixel-look-state.ts`, `resolve.ts`, `character.ts` or the server files. SIM-132 (DONE) changes the chat emoji picker only.
- Admin Items list: after this ticket, `WardrobeItemDto.imageVersion` exists, so GAME-023.2's client generation could use the server version instead. That change is a follow-up, not in this ticket (R4).
- Hook tests follow the repo style: the logic lives in the pure modules (`worn-sheets.ts` in lib and in ui, `pickerSheetRefs`), and hooks stay thin. No jsdom.

## Blocking questions
None.

## Split proposal
None. About 230 source lines and 350 test lines. If the implementer finds GAME-023.1 or GAME-023.2 merged without the pieces listed under *Assumptions* and the work grows past about 600 lines, apply the consult's agreed split:
- **GAME-024:** server column, key, `withLoadedItems`, refs/layers/hook, maps and check-in heads.
- **GAME-024.1:** the picker (`offered()`, `pickerSheetRefs`, `usePixelLook`).
