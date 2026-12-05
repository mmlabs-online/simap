Status: READY

# Plan: GAME-019: Characters page: Items section

Track: GAME (D142). Branch `ticket/GAME-019` from `origin/feature/change-game-ui`. Diff base `origin/feature/change-game-ui`. One PR into `feature/change-game-ui`. Fast lane (Size S, Gate none, no consult files). **UI only:** no server, API, migration, dependency, nav, route or shell change. **No High path** is touched. GAME-015 (page), GAME-017 (items API) and GAME-018 (`previewOpsOfPose`, `LookGrid`, `src/lib/character-look/**`) are merged.

## Scope summary
- Ticket (`work/tickets/GAME-019/ticket.md`):
  - "Items section: list by slot, rename, reorder, hide/show, preview."
  - Out of scope: "Upload (GAME-023)."
  - Acceptance: "Only Admins see the section." / "Changes persist and preview correctly." / "Plain UI kit."
- Spec VIS-06 (docs/spec-v1.md:1352-1370), as quoted in GAME-015 plan: "An Admin has a "Characters" management page (clean UI kit, D52) with sections Colours, Hair styles and Items. Any member reads the org's options (the map needs them); only an Admin changes them." and "**Hidden, never deleted** (as D107). Hiding removes an option or item from the member picker; members who already wear it keep it [...]." Hiding the last visible option is refused only for colour lists and hair styles (409 `last_option`). Items have no such rule (GAME-017: hiding all items is allowed).
- OQ-98 / D143 recolour rule (`src/lib/wardrobe/types.ts:22-26`): "a `recolourable` top takes the member's shirt colour; a `recolourable` outfit takes the shirt colour and, for its pants part, the pants colour. Headwear and face items are never recolourable". No colour is stored on an item.
- D139 / D52: management screens use the clean UI kit; pixel art only inside the preview canvas.
- CLAUDE.md R1 (ui imports lib only; `check:layers`), D36 (copy in `src/ui/copy/characters.ts`), R4 (no upload, no extra scope).
- API (GAME-017), read from `src/app/api/wardrobe-items/**`: `GET /api/wardrobe-items` (user+) returns `WardrobeItemsDto` = `{items: Record<slot, WardrobeItemDto[]>}`, display order, hidden included. `PATCH /api/wardrobe-items/{id}` `{name?, hidden?}` (admin; 404 `not_found`, 422 `invalid_option`). `PUT /api/wardrobe-items/order` `{slot, ids}` (admin, full slot list) answers `{items: WardrobeItemDto[]}`; 422 `invalid_order`. Item names carry no uniqueness rule (grep `src/server/wardrobe`: no `name_taken`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admins see the section. | Code read: the Items section is rendered only in the `access === "ok"` ready branch of `CharactersView`, and `CharactersPage` returns the forbidden view before mounting `CharactersLoaded` (so no `GET /api/wardrobe-items` for a non-Admin; `CharactersPage.tsx:60-79`). The nav entry is already Admin-only (GAME-015, `nav.test.ts`). `CharactersView.test.tsx › forbidden: no Items heading, no item rows, no wardrobe fetch props`. Local run: as User or Manager, `/characters` shows only the no-access card. |
| 2 | Changes persist and preview correctly. | `wardrobe-api.test.ts` (method, path, body, result per call). `characters-state.test.ts › lookWithItem` (per slot, recolour rule, parity with `characterOfStored` for every bundled item) and `› sampleLook with an item`. `CharactersView.test.tsx › items: Preview aria-pressed …`. Code read: every successful item write ends in `await reloadItems()` inside `holdLock`, and the preview is derived from the reloaded DTO. Local run (`pnpm dev`, seeded org): rename, hide, show and move an item, reload the browser, confirm it persisted. Preview "Red uniform", "Casual" (recolours with the selected shirt and pants), "Peaked cap" (hair trimmed) and "Glasses" on the sticky sample, front and back. |
| 3 | Plain UI kit. | `CharactersView.test.tsx › clean UI kit: no pixel classes` extended to the ready markup with the Items section (no `class` containing `pixel` or `px-outline`; `Card`/`Button`/`Pill` markers present). Code read: only kit components. Pixel art only inside `CharacterPreview` (D139). |
| 4 | List by slot, rename, reorder, hide/show (ticket scope). | `CharactersView.test.tsx › items: four slot lists (Tops, Outfits, Headwear, Face) in `WARDROBE_SLOTS` order, empty slot note`, `› items rows`, `› items move buttons`, `› items inline rename`, `› items busy`, `› items row error`. |

## Ming verification after merge
- None. Everything is checkable in a local run with the seeded starter items.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/characters/useLoaded.ts` | Create. Generic `useLoaded<T>(load)` = the body of `useCharacterOptions.ts:14-42` with `T` in place of `CharacterOptionsDto`. | Second GET (items) needs the same stale-guard hook; avoids a copy. | No |
| `src/ui/characters/useCharacterOptions.ts` | Reduce to `export const useCharacterOptions = (load) => useLoaded<CharacterOptionsDto>(load)`. Same signature and return. | One implementation. | No |
| `src/ui/characters/wardrobe-api.ts` | Create. `createWardrobeApi(fetcher)`: `load`, `patchItem(id, body: OptionPatchValue)`, `reorderItems(slot, ids)`. Built on `apiCall` as `characters-api.ts:26-54`; never throws. Export `WardrobeApi`. | Persisting changes (AC2). | No |
| `src/ui/characters/wardrobe-api.test.ts` | Create. Fake fetcher, as `characters-api.test.ts`. | R5. | No |
| `src/ui/characters/test-wardrobe.ts` | Create. Fixtures `item(slot, i, over?)` and `wardrobeItems(over?)` returning `WardrobeItemsDto`. | Shared by state and view tests (as `test-options.ts`). | No |
| `src/ui/characters/characters-state.ts` | Modify (append; existing exports unchanged except `sampleLook` gains an optional 4th param). Add: `itemsOf(dto, slot)`, `itemCounts` (reuse `counts`), `canPreviewItem(item)`, `lookWithItem(base, item)`, `itemErrorMessage(code)`, `settleItem(result)`, types `ItemEditing`, `ItemError`. `sampleLook(options, selection, draft, item?: WardrobeItemDto \| null)`. | Pure logic first (planner rule 6). | No |
| `src/ui/characters/characters-state.test.ts` | Modify. Add the item tests below. | R5. | No |
| `src/ui/characters/ItemList.tsx` | Create. Pure. One slot: `section` + h3 + counts + `Card` > `ul` rows (Preview toggle, name, Hidden and Recolourable pills, Rename, Hide/Show, Move up/down) with inline rename and row error; empty-slot note. Modelled on `OptionList.tsx:50-198` minus swatch, last-visible hint and Add. | List UI (AC4). | No |
| `src/ui/characters/CharactersView.tsx` | Modify. New required prop `items: ItemsViewProps` (`load`, `data`, `selectedId`, `error`, `editing`, `handlers`); new Items `section` (h2 + intro + one `ItemList` per `WARDROBE_SLOTS`, or its own loading/error+Retry card) after Hair styles and before the `role="status"` line. `CharactersHandlers` gains item handlers. | AC1-AC4. | No |
| `src/ui/characters/CharactersView.test.tsx` | Modify. Add `items` to the shared base props; add the Items tests below. | R5; the new required prop. | No |
| `src/ui/characters/CharactersPage.tsx` | Modify. Add `useLoaded(wardrobeApi.load)`, `itemPick`, `itemEditing`, `itemError`; `writeItem` (same `holdLock` pattern as `write`, shared `busy` lock, reloads items); item handlers; pass the picked item to `sampleLook`; extend the focus-restore effect deps with the items data; forbidden branch passes inert `items`. | Container wiring (AC1, AC2). | No |
| `src/ui/copy/characters.ts` | Modify. Add `items` block (see Approach 2) and extend `preview` only if needed for the item caption. | D36. | No |

No other file is touched. `src/ui/index.ts`, `src/lib/nav.ts`, `src/ui/copy/shell.ts`, `src/lib/icons.ts` (arrow icons exist from GAME-015) and the route page are unchanged.

## Data model / migration
None.

## API contract
None changed. GAME-017 endpoints as used:

| Method | Path | Request | Response | Codes the UI handles | Permission |
|---|---|---|---|---|---|
| GET | `/api/wardrobe-items` | none | `WardrobeItemsDto` (body is the DTO) | any code → Items error card plus Retry (colours stay usable) | user+ (UI only calls it for Admin) |
| PATCH | `/api/wardrobe-items/{id}` | `{name}` or `{hidden}` | `WardrobeItemDto` | 422 `invalid_option` (row error), 404 `not_found` (treated as done plus reload) | admin |
| PUT | `/api/wardrobe-items/order` | `{slot, ids}` (full slot list, hidden included) | `{items: WardrobeItemDto[]}` | 422 `invalid_order` (error plus reload) | admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `characters-state.test.ts › itemsOf: returns the slot list in order; missing slot → []` | list by slot |
| `characters-state.test.ts › canPreviewItem: builtinKey set → true; builtinKey null → false; headwear with hairMode null → false` | uploaded or incomplete items |
| `characters-state.test.ts › lookWithItem: top recolourable takes shirt hex, non-recolourable gets NO_RECOLOUR; outfit sets top and pants (pants takes pants hex when recolourable, else NO_RECOLOUR); headwear sets {item, hairMode}; face sets key; other layers untouched` | AC2, OQ-98 |
| `characters-state.test.ts › lookWithItem parity: for every bundled item, lookWithItem(sample look, row) equals characterOfStored({v2 refs incl. the item}, lookOptionsOf(options, items))` | preview equals what members see (uses `seededOptions()` from `src/lib/character-look/test-options.ts`; guards drift from `resolve.ts:66-89`) |
| `characters-state.test.ts › sampleLook with an item: look includes the item, parts end with the item name; hidden item marked "hidden"; an uploaded (no builtinKey) item is ignored; a valid draft hex still tints the recolourable item; item null → unchanged result` | AC2, existing behaviour kept |
| `characters-state.test.ts › itemErrorMessage / settleItem: ok → done; not_found → done; invalid_order → error staleOrder + reload; invalid_option → error, no reload; unknown code → apiErrorMessage` | error mapping |
| `characters-state.test.ts › moveId on item ids keeps hidden items in the full list` | reorder body |
| `wardrobe-api.test.ts › load: GET /api/wardrobe-items parses the DTO; missing items object → internal; error code returned` | AC2 |
| `wardrobe-api.test.ts › patchItem: PATCH with encoded id, JSON body and content-type` | AC2 |
| `wardrobe-api.test.ts › reorderItems: PUT /api/wardrobe-items/order with {slot, ids}; reads the `items` key; 422 invalid_order code` | AC2 |
| `wardrobe-api.test.ts › a thrown ApiAccessError resolves to its code, never throws` | robustness |
| `CharactersView.test.tsx › forbidden: no Items heading, no item rows` | AC1 |
| `CharactersView.test.tsx › items: h2 Items after Hair styles; four h3 lists Tops, Outfits, Headwear, Face in order; an empty slot shows its note` | AC4 |
| `CharactersView.test.tsx › items loading: aria-busy inside the section only; items error: role=alert with Retry while colour lists still render` | independent load |
| `CharactersView.test.tsx › items rows: name, Hidden pill on hidden, Recolourable pill, counts "N visible, M hidden"` | rows |
| `CharactersView.test.tsx › items move buttons: first Up and last Down disabled per slot; names "Move <name> up/down"; no last-visible hint on a lone visible item` | reorder, no `last_option` rule |
| `CharactersView.test.tsx › items Preview: aria-pressed true only on the picked item; disabled with the no-preview note when the item cannot be previewed` | preview |
| `CharactersView.test.tsx › items inline rename: input maxLength 40 with Save, Cancel and its error` | rename |
| `CharactersView.test.tsx › items row error renders role=alert inside the clicked row; slot-level error under the list` | errors |
| `CharactersView.test.tsx › busy: every mutating item button disabled while any write is in flight` | shared lock |
| `CharactersView.test.tsx › clean UI kit: no pixel classes` (existing, now includes the Items section) | AC3 |
| Existing `copy.test.ts` (globs `characters.ts`: non-empty NFC), `characters-api.test.ts`, `CharacterPreview.test.tsx`, `pixel-look-preview.test.ts` | stay green, no change |

Not unit-testable (node env, no jsdom): canvas drawing, focus restore after an item move, Enter/Escape in the rename form. The implementer lists these as manual checks in `impl-log.md`.

## Approach
1. **Hook and API.** Add `useLoaded<T>` and make `useCharacterOptions` a thin wrapper. Add `wardrobe-api.ts` (`load` checks `items` is a non-null object, else `internal`; `reorderItems` reads key `items`).
2. **Copy** (`charactersCopy.items`, all non-empty NFC):
   - `heading` "Items", `intro` ("Starter items members can wear. Hidden items are no longer offered to members. Members who already wear one keep it. Uploading items comes later."; the last sentence is dropped if it reads as a promise), `loading`.
   - `slots` {top "Tops", outfit "Outfits", headwear "Headwear", face "Face"} (`satisfies Record<WardrobeSlot, string>`) and `slotsLower`.
   - `empty(slotLower)` "No items in this slot yet.", `recolourable` "Recolourable", `noPreview` "No preview for this item yet.".
   - Reuse `row.*` labels (rename, hide, show, move, preview), `counts`, `hidden`, `status.*` and `errors.invalidOption/staleOrder`, `groupsCopy.retry`, `apiErrorMessage`.
3. **State** (pure, appended to `characters-state.ts`):
   - `lookWithItem(base, item)` mirrors the item part of `fromRefs` (`src/lib/character-look/resolve.ts:66-89`) using the base look's own shirt (`base.top.colour`) and pants (`base.pants.colour`) hexes, so a draft colour also tints a recolourable item:
     - top: `top = {item: key, colour: recolourable ? shirt : NO_RECOLOUR}`;
     - outfit: same top, plus `pants = {item: key, colour: recolourable ? pantsHex : NO_RECOLOUR}`;
     - headwear: `{item: key, hairMode}`;
     - face: `key`.
   - `canPreviewItem` is false when `builtinKey` is null, or for headwear with `hairMode` null (the same refusals as `fromRefs`).
   - `sampleLook` applies a previewable item after building the base look and appends `{name, mark: hidden ? "hidden" : null}` to `parts`.
   - `settleItem(result)` → `{kind:"done"} | {kind:"error", message, reload}` (reload on `invalid_order`).
   - Reuse `moveId`, `renamePlan`, `hiddenToggle`, `counts`, `holdLock` unchanged (`hiddenToggle` and `renamePlan` take an `OptionRow`-like `{name, hidden}`; widen their parameter type structurally if the compiler needs it, no behaviour change).
4. **Views (clean kit only).**
   - `ItemList` is pure and takes `slot`, `rows`, `selectedId`, `busy`, `error`, `editing`, `handlers`.
   - Preview toggle: `Button` `aria-pressed`, `check` icon when picked, `disabled` plus `noPreview` caption when `!canPreviewItem`.
   - Hide/Show is never blocked and has no last-visible hint.
   - Rename form is inline, as `OptionList` (Enter submits, Escape cancels).
   - Move buttons carry `data-move="<id>:up|down"`, so the existing focus restore works.
   - `CharactersView` renders the Items section with its own loading (`aria-busy`) and error (`role="alert"` plus Retry) states, so a failing items GET does not blank the colour lists.
5. **Container** (`CharactersPage.tsx`, rules R1 and R7 unchanged: UI calls `/api/*` only through `apiFetch`):
   - State: `items = useLoaded(wardrobeApi.load)`, `itemPick: string | null`, `itemEditing`, `itemError`.
   - The picked item is resolved from the loaded DTO by id; a vanished id means no item.
   - Toggling the same Preview button clears the pick. One item at a time, so a Top and an Outfit never fight.
   - `writeItem(slot, rowId, key, run, onDone)`: `setBusy(key)`, clear messages, `holdLock(() => setBusy(null), …)`: `settleItem(await run())`, then `await items.reload()` on done (and on error when `reload`). It uses the same single `busy` lock as colour writes (assumption 5), so `ids` are never stale.
   - Reorder sends `moveId(itemsOf(dto, slot).map(i => i.id), id, ±1)` (full slot list). Status line reuses `status.moved(name, pos, total)`.
   - Focus-restore effect: add the items data to its deps; it still returns early while `busy`.
   - `sampleLook(options, selection, draftOf(adding), pickedItem)`. The sticky preview now shows the item on the selected sample colours, with the "(hidden)" mark when relevant and `samplePreview` unchanged. If the atlas lacks the item's frames the existing `unavailable` text shows.
6. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (ui → lib only; `lookOptionsOf`/`characterOfStored` used only in a test), R2 (no schema), R3/R6 (no change), R7 (client never maps 401/403; PATCH and PUT are idempotent so `apiFetch`'s single re-send is safe), R4 (no upload, no new endpoints), R5 (tests above).

## Specialist input used
None (fast lane, no consult files).

## Assumptions
Decisions for Ming. All are non-blocking and reversible in a follow-up.
1. **One shared sticky preview.** The Items "Preview" toggle puts the item on the same sample character the colour lists drive (selected colours, draft hex, front/back, 1x/2x/4x). No second preview card. One item at a time; toggling it again clears it. The caption lists it after the style. Selection is local UI state, not stored.
2. **Preview equals what members see.** `lookWithItem` copies the production rule (`resolve.ts:66-89`) rather than importing it, because that function is private and needs id refs, and a draft hex cannot be expressed as a ref. A parity test against `characterOfStored` over the seeded options fails if the two drift. No lib change.
3. **Item names are not unique.** The API has no `name_taken` for items, so rename only has the blank / 40 character check (same `renamePlan`).
4. **No `last_option` for items.** Hiding every item of a slot is allowed (GAME-017), so Hide is never disabled and there is no hint.
5. **One page-wide `busy` lock for colours and items.** Any write disables every mutating button until the reload lands (the GAME-015 review fix). Simple and safe, at the cost of a brief disable on unrelated lists.
6. **Items load independently.** A failed items GET shows an error card with Retry inside the section; the colour and hair lists keep working, and vice versa.
7. **Uploaded items (no `builtinKey`) cannot be previewed yet.** Their frame keys arrive with GAME-022/023. The Preview button is disabled with a note. Today only the seven bundled items exist (all previewable), so this path is only exercised by tests.
8. **Empty slot** (for example Tops: `BUNDLED_ITEMS` ships none) shows "No items in this slot yet." under its heading rather than hiding the list.
9. **No exact-list test changes.** No nav, shell or route change, so `nav.test.ts` and `AppShellView.test.tsx` stay as they are. `CharactersView.test.tsx` needs its shared base props updated for the new required `items` prop. `copy.test.ts` picks up the new copy automatically.
10. **Hotspots.** No other GAME ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board: GAME-020 to GAME-023 are `BACKLOG`; GAME-016 to GAME-018 are `MERGED`), so no rebase is expected. GAME-023 (upload UI) will later edit `CharactersView.tsx`, `CharactersPage.tsx`, `characters.ts` and `ItemList.tsx`.
11. **Size.** About 300-350 changed product lines (state ~70, api ~40, hook ~35, ItemList ~150, view ~60, page ~90, copy ~25) plus tests. Within one implement/review cycle.

## Blocking questions
None.

## Split proposal
None.
