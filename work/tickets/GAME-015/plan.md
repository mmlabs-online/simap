Status: READY

# Plan: GAME-015: Characters page: Colours and Hair styles

Track: GAME (D136). Branch `ticket/GAME-015` from `origin/feature/change-game-ui`. Diff base `origin/feature/change-game-ui`. One PR into `feature/change-game-ui`. **UI only:** no server, API, migration or dependency change. GAME-014 (the API) is merged. **No High path** is touched (checked against `.claude/loop.config.md` → High paths).

## Scope summary
- Spec VIS-06 (docs/spec-v1.md:1352-1370):
  - "An Admin has a "Characters" management page (clean UI kit, D52) with sections Colours, Hair styles and Items. Any member reads the org's options (the map needs them); only an Admin changes them."
  - "**Colours.** Four lists: skin, hair, shirt, pants and shoes. The Admin adds a colour (name at most 40 characters, unique within the list, case- and space-insensitive; colour input: OQ-96), renames, reorders, hides or shows it. The three tones are derived from the colour and previewed on a sample character."
  - "**Hair styles.** The built-in styles (VIS-03). The Admin chooses which are offered (hide/show), their names and order. Hair styles are not uploaded."
  - "**Hidden, never deleted** (as D107). Hiding removes an option or item from the member picker; members who already wear it keep it [...]. Hiding the last visible option of a colour list or of hair styles is refused (409 `last_option`)."
  - Items are out of scope (GAME-019).
- POR-06 (docs/spec-v1.md:817): "A live preview shows the character front and back at 1× and 2× before saving". The Characters preview reuses this stage pattern: front/back, 1×/2× plus a large figure.
- OQ-96, answered by D137 (docs/spec-v1.md:1750): "a free `#rrggbb` colour, with the light and dark tones derived and a live preview on a sample character; no contrast rule."
- D133: "Management screens stay on the clean UI kit (D52 kept). Only places that already show the pixel character (room maps, chat avatar fallback, Online cards, welcome card, POR-06 preview) get the new character." So the page uses the clean kit, and pixel art appears only inside the preview canvas.
- D52: "The pixel/game style is used only on end-user surfaces [...] Management screens [...]" use the clean kit.
- CLAUDE.md:
  - R1: pages (`src/app/**`) import ui and lib; ui (`src/ui/**`) imports lib only.
  - Conventions: "UI copy: English, in `src/ui/copy/<feature>.ts` (D36)".
- Ticket scope:
  - Admin nav entry "Characters", with sections Colours (four lists) and Hair styles.
  - Add, rename, reorder, hide and show, with a live preview on a sample character.
  - Copy goes in `src/ui/copy/characters.ts`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admins see the page. | `nav.test.ts › characters is admin only` (present for admin, absent for manager and user) and the updated rail-order and count tests. `AppShellView.test.tsx › admin on /rooms/A1: nav landmark, 12 links, …` lists `/characters`. `characters-state.test.ts › canManageCharacters` (admin true; manager, user, null, undefined false). `CharactersView.test.tsx › forbidden: no-access alert, no lists, no add, no preview slot`. Code read: `CharactersPage` returns the forbidden view before mounting `CharactersLoaded`, so a non-Admin deep link makes no fetch (same split as `MapItemsPage.tsx:23-29`). Local run: as a User or Manager, `/characters` shows the no-access card and the nav has no entry. |
| 2 | Changes persist and show in the preview. | `characters-api.test.ts`: every method sends the right method, path and JSON body and parses the result or error code. `characters-state.test.ts › sampleLook …`: the selected ids, the defaults, a hidden selection, the draft hex, and the look rebuilt from reloaded data. `characters-state.test.ts › samplePreview …` (pants fallback). `pixel-look-preview.test.ts › previewOpsOfLook …`. `CharacterPreview.test.tsx`. Code read: every successful write ends in `reload()` of the one options fetch, and the preview is derived from the reloaded DTO. Local run (`pnpm dev`): add, rename, hide, show and move, reload the browser, and confirm the change is still there and the preview reflects the selected or draft colour. |
| 3 | `last_option` refusal is shown clearly. | `characters-state.test.ts › settleOption: last_option names the list and asks for a reload`. `CharactersView.test.tsx › last visible row: Hide stays enabled, hint linked by aria-describedby` and `› row error renders role=alert inside the row that was clicked`. Local run: hide every option of a list except one, then click Hide on the last one. The row shows the alert "Keep at least one visible skin colour. …", and the list reloads unchanged. |
| 4 | Uses the clean UI kit, not pixel styling. | `CharactersView.test.tsx › clean UI kit: no pixel classes` (no `class` containing `pixel` or `px-outline` in the ready markup, plus `Card`/`Button` kit markers present). Code read: only kit components (`Card`, `Button`, `Pill`, `FilterChips`, `DialogField`) are used. The only pixel art is the preview canvas (D133). |

## Ming verification after merge
- None. Everything above is checkable in a local run, and nothing needs a hosted service or device. (Ming may still eyeball the page on the feature-branch preview.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/(app)/characters/page.tsx` | Create. Three lines, `<CharactersPage />` from `@/ui`, as `src/app/(app)/map-items/page.tsx`. | Route `/characters` (AC1). | No |
| `src/ui/index.ts` | Add `export { CharactersPage } from "./characters/CharactersPage";` after line 37. | Pages import only `@/ui` (R1). | No |
| `src/lib/nav.ts` | Add `"characters"` to `NavId` (line 4-17). Add `{ id: "characters", href: "/characters", icon: "palette", minTier: "admin", placement: "rail" }` right after `mapItems` (line 56). | Admin nav entry (AC1). | No |
| `src/lib/nav.test.ts` | Line 36 `toHaveLength(12)` → `13`. Add `"characters"` after `"mapItems"` in the rail-order list (line 67). Add a `characters is admin only` case next to lines 49-53. | The exact-list tests (AC1). | No |
| `src/ui/copy/shell.ts` | Add `characters: "Characters"` to `nav` (lines 55-69, `satisfies Record<NavId, string>`). | Nav label. Typecheck forces it. | No |
| `src/ui/AppShellView.test.tsx` | Lines 156-171: rename the test to "12 links" and add `"/characters"` after `"/map-items"`. | Exact href list (AC1). | No |
| `src/lib/icons.ts` | Add `"arrow_downward"` (before `"arrow_forward"`) and `"arrow_upward"` (after it), alphabetical. `icons.test.ts:7` checks the sort. | Up/down reorder buttons (assumption 5). | No |
| `src/ui/copy/characters.ts` | Create. One `charactersCopy` object (see Approach step 2). | D36 copy file. | No |
| `src/ui/characters/characters-api.ts` | Create. `createCharactersApi(fetcher)`, built on `apiCall` from `../mapItems/map-items-api` (lines 5-7, 27). | Persisting changes (AC2). | No |
| `src/ui/characters/characters-api.test.ts` | Create. Fake fetcher, as `src/ui/mapItems/seat-sets-api.test.ts`. | R5. | No |
| `src/ui/characters/characters-state.ts` | Create. Pure logic: guard, list helpers, move, hex input, rename and add plans, error mapping and settle, preview selection and sample look, `samplePreview`. | Pure logic first (planner rule 6). | No |
| `src/ui/characters/characters-state.test.ts` | Create. | R5. | No |
| `src/ui/characters/test-options.ts` | Create. Fixture builders `colour(kind, i, over?)`, `style(key, over?)` and `options(over?)` returning a `CharacterOptionsDto` (as `src/ui/mapItems/test-items.ts`). | Shared by the state and view tests. | No |
| `src/ui/characters/useCharacterOptions.ts` | Create. A copy of the `useList` stale-guard pattern (`src/ui/groups/useList.ts:9-37`) holding `CharacterOptionsDto \| null`. | The GET returns an object, not `T[]`. | No |
| `src/ui/characters/CharactersPage.tsx` | Create. Tier guard plus `CharactersLoaded` container: state, handlers, `useAtlas()` and focus restore after a move. | AC1, AC2, AC3. | No |
| `src/ui/characters/CharactersView.tsx` | Create. Pure view: header, forbidden, loading, error with Retry, and ready. The ready state renders the Colours h2 with four `OptionList`s, Hair styles h2 with one `OptionList`, the `preview` slot, and the `role="status"` line. | AC1, AC3, AC4. | No |
| `src/ui/characters/CharactersView.test.tsx` | Create. `renderToStaticMarkup` view tests. | R5. | No |
| `src/ui/characters/OptionList.tsx` | Create. Pure. One list `Card` with h3, counts, `ul` of rows, inline rename, the Add button or `AddColourForm`, and the list-level error. Row anatomy is in Approach step 6. | Lists UI. | No |
| `src/ui/characters/AddColourForm.tsx` | Create. Pure controlled inline form: name, text hex, `<input type="color">`, derived-tone chips from `colourTones`, field errors and Add/Cancel. | Add colour (OQ-96). | No |
| `src/ui/characters/AddColourForm.test.tsx` | Create. | R5. | No |
| `src/ui/characters/CharacterPreview.tsx` | Create. Pure stage: dotted background, Front/Back `FilterChips`, a 4× figure plus 1× and 2× copies, a "Previewing …" caption and the pants note. It uses `PreviewCanvas`. | Live preview (AC2, POR-06 pattern). | No |
| `src/ui/characters/CharacterPreview.test.tsx` | Create. Fake atlas, as `src/ui/portal/LookStage.test.tsx:9-27`. | R5. | No |
| `src/ui/portal/PreviewCanvas.tsx` | Create. Moves the draw effect and placeholder out of `LookPreview.tsx:22-60` into `PreviewCanvas({ atlas, box, scale, label, decorative })`. | One draw loop for both previews, with no copy. | No |
| `src/ui/portal/LookPreview.tsx` | Modify the body only. It keeps computing `box` with `previewOps` and renders `<PreviewCanvas …/>`. **Props and output markup are unchanged**: `LookStage.test.tsx` must pass untouched. | Shares the canvas without changing a GAME-008/POR-06 signature. | No |
| `src/ui/portal/pixel-look-preview.ts` | Add exported `previewOpsOfLook(manifest, look: CharacterLook, view: AvatarView): Boxed \| null` (strict: null when `missing` is non-empty). `previewOps` (lines 51-62) becomes `return previewOpsOfLook(manifest, fromAvatarLook(lookFromChoice(look)), view)`, with the same signature and behaviour. | A hex-tinted preview path with one source of truth. | No |
| `src/ui/portal/pixel-look-preview.test.ts` | Add a `describe("previewOpsOfLook")` block. The existing `previewOps` tests stay and guard the refactor. | R5. | No |

No other file is touched. The hair-style thumbnail is left out (see assumption 6), so `PixelHead` and `headOpsOf` are not changed.

## Data model / migration
None.

## API contract
None changed. GAME-014 endpoints as used, read from `src/app/api/character-options/**` and `src/lib/character-options/types.ts`:

| Method | Path | Request | Response | Codes the UI handles | Permission |
|---|---|---|---|---|---|
| GET | `/api/character-options` | none | `CharacterOptionsDto` (body is the DTO itself, `route.ts:12`; arrays in display order, hidden included) | any code → error card plus Retry | user+ (the UI only calls it for Admin) |
| POST | `/api/character-options/colours` | `{kind, name, hex}` | 201 `ColourDto` | 409 `option_name_taken`, 409 `option_limit`, 422 `invalid_option` | admin |
| PATCH | `/api/character-options/colours/{id}` | `{name}` or `{hidden}` | `ColourDto` | 409 `last_option`, 409 `option_name_taken`, 422 `invalid_option`, 404 `not_found` (treated as done plus reload) | admin |
| PATCH | `/api/character-options/hair-styles/{id}` | `{name}` or `{hidden}` | `HairStyleDto` | 409 `last_option`, 422 `invalid_option`, 404 | admin |
| PUT | `/api/character-options/colours/order` | `{kind, ids}` (full list, hidden included) | `{colours}` | 422 `invalid_order` | admin |
| PUT | `/api/character-options/hair-styles/order` | `{ids}` (full list) | `{hairStyles}` | 422 `invalid_order` | admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `characters-state.test.ts › canManageCharacters: admin true; manager, user, null, undefined false` | AC1 |
| `characters-state.test.ts › listOf / counts: per kind and hairStyles; visible and hidden counts` | list helpers |
| `characters-state.test.ts › isLastVisible: true only for the single visible row; false for hidden rows and when 2+ visible` | AC3 hint |
| `characters-state.test.ts › hiddenToggle: flips hidden` | hide and show body |
| `characters-state.test.ts › moveId: middle up and down; first up null; last down null; unknown id null; hidden ids kept in place in the full list` | reorder |
| `characters-state.test.ts › hexInput: "#A1B2C3" → "#a1b2c3"; "a1b2c3" → "#a1b2c3"; " #a1b2c3 " trimmed; "#abc", "zzzzzz", "" → null` | OQ-96 input. Uses `normaliseHex`. |
| `characters-state.test.ts › renamePlan: blank or >40 → invalid; same name (after trim/space collapse) → noop; "Da  nâu " → patch {name:"Da nâu"} NFC` | rename, diacritics (Domain focus) |
| `characters-state.test.ts › addPlan: bad name → invalid name; bad hex → invalid hex; list at 100 → limit; valid → create {kind, name, hex lowercased}` | add, cap |
| `characters-state.test.ts › errorMessage: last_option names the list (skin colour / hair style); option_name_taken names the list; option_limit; invalid_option; invalid_order; unknown code → apiErrorMessage` | AC3, error copy |
| `characters-state.test.ts › settleOption: ok → done; not_found → done; last_option → error + reload; invalid_order → error + reload; option_name_taken → error, no reload` | AC3, AC2 |
| `characters-state.test.ts › defaultSelection: first visible of each list (skips a hidden first row); style = first visible style` | preview defaults |
| `characters-state.test.ts › sampleLook: selected ids drive skin/hair/shirt/pants hex and style; an unknown (removed) id falls back to the first visible; a hidden selected row is used and marked hidden; a valid draft overrides its kind and is marked draft; an invalid draft is ignored; an empty list → null` | AC2 |
| `characters-state.test.ts › sampleLook after reload: rebuilt from a new DTO (renamed row) gives the new name in parts` | AC2 (persisted data drives the preview) |
| `characters-state.test.ts › samplePreview: manifest with pants frames → pantsDrawn true and a pants op tinted with the pants hex; manifest without avatar.pants.* → box without pants op, pantsDrawn false; a missing body frame → null` | assumption 4 |
| `characters-api.test.ts › load: GET /api/character-options, parses DTO; non-object or missing hairStyles → internal; error body code returned` | AC2 |
| `characters-api.test.ts › createColour: POST /api/character-options/colours with JSON body and content-type` | AC2 |
| `characters-api.test.ts › patchColour / patchHairStyle: PATCH with encoded id and body; 409 last_option → {ok:false, code:"last_option"}` | AC2, AC3 |
| `characters-api.test.ts › reorderColours / reorderHairStyles: PUT …/order with {kind, ids} / {ids}; 422 invalid_order code` | AC2 |
| `characters-api.test.ts › a thrown ApiAccessError resolves to its code, never throws` | robustness (as seat-sets-api.test.ts) |
| `pixel-look-preview.test.ts › previewOpsOfLook: tints equal the look's hexes (body/head skin, top shirt, hair hair, pants pants)` | preview path |
| `pixel-look-preview.test.ts › previewOpsOfLook: style 5 selects avatar.hair.5.* frames` | hair style preview |
| `pixel-look-preview.test.ts › previewOpsOfLook: pants set but no avatar.pants frame → null; previewOps unchanged for an index look` | strictness, no regression |
| `CharactersView.test.tsx › forbidden: no-access alert, no lists, no add, no preview slot` | AC1 |
| `CharactersView.test.tsx › loading: aria-busy; error: role=alert with apiErrorMessage and a Retry button` | states |
| `CharactersView.test.tsx › ready: h1 Characters; Colours h2 with four h3 lists (Skin, Hair, Shirt, Pants and shoes); Hair styles h2; preview slot rendered` | layout |
| `CharactersView.test.tsx › rows: name, hex text, three tone hexes, Hidden pill on hidden rows, counts "N visible, M hidden"` | rows, D98 (no colour-only meaning) |
| `CharactersView.test.tsx › move buttons: first row Move up disabled, last row Move down disabled, accessible names "Move <name> up/down"` | reorder |
| `CharactersView.test.tsx › last visible row: Hide stays enabled, hint linked by aria-describedby` | AC3 |
| `CharactersView.test.tsx › row error renders role=alert inside the row that was clicked; list error under the list otherwise` | AC3 |
| `CharactersView.test.tsx › Preview button: aria-pressed true on the selected row of each list` | preview selection |
| `CharactersView.test.tsx › hair styles: no Add control; colour lists: one Add colour button each; at 100 rows Add is disabled with the limit note` | scope, cap |
| `CharactersView.test.tsx › inline rename: editing row shows the name input (maxLength 40) with Save and Cancel and its field error` | rename |
| `CharactersView.test.tsx › busy: every mutating button disabled while a write is in flight` | single in-flight lock |
| `CharactersView.test.tsx › clean UI kit: no pixel classes` | AC4 |
| `AddColourForm.test.tsx › renders name and hex inputs, colour picker synced to a valid hex, tone chips with hex text from colourTones; invalid hex shows the hex error and no tone chips; the fixed-colour note` | OQ-96 |
| `CharacterPreview.test.tsx › atlas null → aria-busy placeholders, no canvas; atlasFailed → unavailable text; ready → 3 canvases with front labels; back view labels; caption lists the parts with (hidden)/(draft); pants note shown when pantsDrawn is false` | AC2 preview |
| `nav.test.ts › characters is admin only` plus the updated count and rail order | AC1 |
| `AppShellView.test.tsx › admin on /rooms/A1: nav landmark, 12 links, one aria-current` | AC1 |
| Existing `LookStage.test.tsx`, `pixel-look-preview.test.ts › previewOps …`, `icons.test.ts`, `copy.test.ts` stay green with no change | no regression |

Not unit-testable (node env, no jsdom): canvas drawing, focus restore after a move or rename, and Enter/Escape in the inline forms. The implementer lists these as manual checks in `impl-log.md`.

## Approach
1. **Nav, icons, route** (R1). Edit `nav.ts`, `shell.ts` (nav label), `icons.ts`, `ui/index.ts` and `src/app/(app)/characters/page.tsx`, then update the exact-list tests. The page file imports only `@/ui`.
2. **Copy** `src/ui/copy/characters.ts` (D36). Start from the UX consult §10 list. Key entries:
   - `title`, `intro` (includes "Hidden options are no longer offered to members. Members who already wear one keep it."), `noAccess` ("Only admins can manage characters."), `loading`.
   - `kinds` {skin "Skin", hair "Hair", shirt "Shirt", pants "Pants and shoes"} and `kindsLower` {skin "skin colour", hair "hair colour", shirt "shirt colour", pants "pants and shoes colour"}.
   - `colours` {heading, intro}, `hairStyles` {heading, intro "Built-in styles. You can rename, hide, show and reorder them."}, `counts(v, h)`.
   - `row` labels, all functions of the name: rename, hide, show, move up and down, preview, "Previewing". Also `lastVisibleHint(kindLower)` "Last visible <kindLower>. Hiding it will be refused."
   - `add` {button, title(kind), name and hex labels, pickerLabel, hexError "Enter a colour like #a1b2c3.", nameError, tonesLabel, tones {light, mid, dark}, flatNote, fixed "A colour cannot be changed after it is added. Add a new one instead.", limitNote}.
   - `preview` {heading "Preview", stageLabel "Sample character", views, viewToggleLabel, label(view, scale), unavailable, parts caption pieces, hiddenMark "(hidden)", draftMark "(draft)", pantsNote "Pants and shoes are not drawn on the sample yet: the character art has no pants layer.", caption "Preview only. Nothing is saved to a member."}.
   - `status` functions: added, renamed, hidden, shown, moved(name, pos, total).
   - `errors`: `lastOption(kindLower)` "Keep at least one visible <kindLower>. Show another before hiding this one.", `nameTaken(kindLower)`, `limit`, `invalidOption`, `staleOrder` "The list changed. It has been reloaded; try again."
   - Reuse `groupsCopy.retry` and `apiErrorMessage` (`src/ui/copy/api.ts:99-103` already covers the five codes as fallback).
   - Every string must be non-empty NFC (`copy.test.ts` globs it).
3. **API** `characters-api.ts`. Write `createCharactersApi(fetcher: ApiFetch)` with these methods:
   - `load` (GET; check `colours` is an object and `hairStyles` an array, else `internal`)
   - `createColour(body: ColourCreateValue)`
   - `patchColour(id, body: OptionPatchValue)`
   - `patchHairStyle(id, body)`
   - `reorderColours(kind, ids)`
   - `reorderHairStyles(ids)`

   All go through `apiCall` and `encodeURIComponent(id)`, and none of them throws. Export `type CharactersApi`.
4. **State** `characters-state.ts`. Write these pure functions (each listed in Tests):
   - Guard and lists: `canManageCharacters(tier)` (`atLeastTier(tier,"admin")`, local: do not import from mapItems), `type ListKey = ColourKind | "hairStyles"`, `listOf`, `counts`, `isLastVisible`.
   - Writes: `hiddenToggle`, `moveId(ids, id, -1|1)`, `hexInput(raw)` (prefix `#` if missing, then `normaliseHex` from `@/lib/validate/character-options`), `renamePlan` and `addPlan` (both use `text(v, CHARACTER_OPTION_LIMITS.name)` from `@/lib/validate/map-item`, as the server validator does at `character-options.ts:43`).
   - Errors: `errorMessage(code, list)` and `settleOption(result, list)` → `{kind:"done"} | {kind:"error", message, reload}`.
   - Preview: `type Selection = Record<ListKey, string | null>`, `defaultSelection(options)`, `sampleLook(options, selection, draft: {kind, hex} | null)` → `{ look: CharacterLook, parts: PreviewPart[] } | null` (`top: {item:null, colour: shirt}`, `pants: {item:null, colour: pants}`, `face/headwear/hand: null`, `style: HairStyleDto.styleKey`), and `samplePreview(manifest, look, view)`.
     - `samplePreview` calls `previewOpsOfLook` with the full look. If that is null and `look.pants` is set, it retries with `pants: null` and returns `{ box, pantsDrawn: false }`.
     - Tones are never computed here except through `colourTones` (the add form). Rows use `ColourDto.tones` from the API.
5. **Data hook** `useCharacterOptions(load)`: `{ status, data, errorCode, reload }` with the counter and mounted guard of `useList.ts`.
6. **Views (clean kit only, D52/D133)**, modelled on `SeatSetsSection.tsx:35-188`:
   - **`CharactersView`.** Header (h1 plus intro). Forbidden renders `Card` + `role="alert"` `noAccess` and nothing else. Loading is a pulsing `Card` with `aria-busy`. Error is `role="alert"` with `apiErrorMessage` and Retry. Ready renders:
     - a grid `lg:grid-cols-[minmax(0,1fr)_20rem]`;
     - the `preview` slot in an `<aside>` that comes first in the DOM, `lg:order-2 lg:sticky lg:top-4` (above the lists on narrow screens);
     - the Colours section with four `OptionList`s, then the Hair styles section;
     - one page `role="status"` line.
   - **`OptionList`.** h3, a counts caption, then `Card` > `ul role="list" divide-y`. Each row has:
     - A `Preview` toggle button (`aria-pressed`, `check` icon when selected).
     - For colours, a swatch: an `aria-hidden` span with `backgroundColor: hex` and a `border-divider` ring, plus the three tone chips. Name and hex are always shown as text. Hair styles have no swatch.
     - The name and a `Pill` "Hidden".
     - Rename, Hide/Show, and Move up/down (`Button variant="tonal" size="sm"`, icons `arrow_upward`/`arrow_downward`, `aria-label` "Move <name> up"). The first Up and last Down are `disabled`.
     - When `isLastVisible`, Hide **stays enabled** and gets `aria-describedby` → a visible caption `lastVisibleHint`.
     - A `role="alert"` line inside the row when the page error targets that row id.
     - The rename-in-progress row replaces the name with `DialogField` (from `../EntityFormDialog`, `maxLength=40`), plus Save and Cancel in a `<form>` (Enter submits, Escape cancels) and its field error.
     - Colour lists end with "Add colour" (disabled with `limitNote` at 100 rows) or the open `AddColourForm`. Hair styles have no Add.
   - **`AddColourForm`.** A `DialogField` for the name and a `DialogField` for the hex text. An `<input type="color">` with `aria-label` from `pickerLabel`, whose value is the last valid hex and which writes back to the text field. Tone chips from `colourTones(hex)` (Light/Mid/Dark plus hex text), the `flatNote`, and the `fixed` note. Errors use `aria-describedby`, as `SeatSetDialog`. Submit and Cancel buttons.
   - **`CharacterPreview`.** Mirrors `LookStage.tsx:24-73` (dotted `bg-tile` stage, `FilterChips` Front/Back, 4× plus 1× and 2× `PreviewCanvas`), but takes `sample: { box, pantsDrawn } | null` (the result of `samplePreview` for the current view; one box serves all three scales) and `parts`. Caption lines: "Previewing Skin 2 · Hair 1 (hidden) · Shirt 3 · Pants 1 (draft) · Style 4", then `pantsNote` when `!pantsDrawn`, then `caption`. Shows `unavailable` when the atlas failed or the sample is null. Pixel art lives only in this canvas (D133).
7. **Container `CharactersPage`.**
   - The guard is `useSession()` → `canManageCharacters`. Otherwise it renders `CharactersView access="forbidden"` with no hook mounted (as `MapItemsPage.tsx:23-29`).
   - `CharactersLoaded` holds: options (`useCharacterOptions(api.load)`), `selection`, `view`, `busy: string | null` (one page-wide lock, so moves stay serial and `ids` are never stale locally), `error: {list, rowId|null, message} | null`, `status`, `editing: {list, id, draft, error} | null` and `adding: {kind, name, hex, error} | null`.
   - **Every write** clears error and status, sets `busy`, awaits, and runs `settleOption`. On done it sets `status` and calls `reload()`. On error it shows the message on the row (or the form for rename/add codes) and calls `reload()` when `reload` is true.
   - No optimistic updates: the server is the judge of `last_option`, uniqueness and the cap.
   - **Reorder** sends `moveId(listOf(options, list).map(o => o.id), id, delta)`, which is the full list including hidden rows. After the reload it restores focus to `[data-move="<id>:<dir>"]`, or to the other direction if that one became disabled.
   - The preview look is `sampleLook(options, selection, adding && hexInput(adding.hex) ? {kind, hex} : null)`, memoised. `samplePreview` runs on `atlas.manifest` from `useAtlas()`.
   - `tintedFrame`'s LRU (512) bounds the cache while the native picker is dragged. No debounce is needed, and only valid hexes reach the preview.
8. **Preview plumbing.**
   - Add `previewOpsOfLook` and make `previewOps` delegate to it (same signature).
   - Extract `PreviewCanvas` and make `LookPreview` use it. Its props stay unchanged, and `LookStage.test.tsx` must still pass unmodified.
9. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- R1: UI imports only `@/lib/*` (types, `normaliseHex`, `text`, `colourTones`, `atLeastTier`, sprites) and other `src/ui` modules. There is no `src/server` import, and `check:layers` confirms it.
- R3 and R6: no change.
- R7: the client never maps 401/403 itself. `apiFetch`'s single re-send is safe because PATCH `hidden`/`name` and PUT order are idempotent. POST create could duplicate only in the documented re-send case, and the server's name uniqueness then returns `option_name_taken`.
- R4: Items section, thumbnails and drag are out.
- R5: the tests above.

## Specialist input used
- **frontend-developer:**
  - Adopted:
    - The `MapItemsPage` guard split and the 3-line route.
    - Nav entry `palette` after `mapItems`, and the exact-list test updates.
    - The `apiCall`-based API.
    - A `useList`-style hook for the object DTO.
    - Refetch, not optimistic updates, with a single in-flight lock.
    - `moveId` over the full id list, hidden included.
    - Focus restore and status announcements.
    - `previewOpsOfLook` reusing `boxOf`, plus a sibling preview component rather than generalising `LookPreview`'s props.
    - The pants manifest check.
    - Tones from `ColourDto.tones` or `colourTones`.
    - Hidden rows selectable for preview.
    - The test layout.
  - Adapted:
    - Instead of a duplicated draw loop, the draw effect is extracted into `PreviewCanvas` (same `LookPreview` props), so there is one copy.
    - `shellCopy.pages.characters` is not added: the title lives in `charactersCopy`, because `pages.*` is only read by each page's own view.
  - Rejected: `EntityFormDialog` for rename/add (see assumption 2).
- **ux-architect:**
  - Adopted:
    - The IA: h1, Colours h2 with four h3 lists, Hair styles h2, no Items placeholder.
    - The two-column layout with a sticky preview and the preview first on narrow screens.
    - The row anatomy, the swatch with hex text and tone chips (D98), the Hidden pill and the counts.
    - Inline rename and add.
    - Text plus native colour input, kept in sync.
    - The fixed-colour, flat-tones and limit notes.
    - Up/down buttons, disabled at the ends.
    - Reload plus `staleOrder` on `invalid_order`.
    - An explicit Preview selection with `aria-pressed`, and hidden rows shown inline.
    - The copy list (§10), with the `last_option` text as one function naming the list.
  - Rejected or changed:
    - `aria-disabled` on the last visible Hide: the button stays enabled with a visible hint, so the server refusal is what the Admin sees (assumption 1).
    - Using `rampFor` directly: tones use `colourTones` (assumption 7).
    - The per-row hair-style head thumbnail (assumption 6).
    - Auto-moving the preview selection when the selected row is hidden: the selection is kept and marked "(hidden)" (assumption 3).
    - One fetch per list: the API has one GET for everything, so there is one fetch and one error state.

## Assumptions
Decisions for Ming. All are non-blocking and reversible in a follow-up.
1. **Hiding the last visible option.**
   - The Hide button stays **enabled**. A visible caption "Last visible skin colour. Hiding it will be refused." is linked by `aria-describedby`.
   - On click, the server's 409 `last_option` shows as a `role="alert"` inside that row: "Keep at least one visible skin colour. Show another before hiding this one." The list then reloads.
   - This makes the refusal itself visible (AC3) and also covers concurrent Admins.
2. **Inline forms, not a dialog.**
   - Add colour opens an inline form at the end of its list, and Rename turns the row's name into an input with Save and Cancel.
   - Reason: the live preview must stay visible while the Admin types a hex, and `EntityFormDialog` is a modal that covers it. The forms are short: one or two fields.
   - Consistency with `SeatSetDialog` is traded for the preview requirement in VIS-06 and OQ-96.
3. **One shared preview card.**
   - Each list has an explicit "Preview" toggle per row (`aria-pressed`). The default is the first visible option of each list.
   - While Add colour is open with a valid hex, that kind shows the draft live, marked "(draft)".
   - A hidden row can be previewed, marked "(hidden)". Hiding the selected row keeps it selected rather than jumping.
   - Selection is local UI state, not stored.
4. **Pants in the preview.**
   - `public/sprites/office.json` has **no `avatar.pants.*` frames** (grep: 0 matches; only body, hair, head, shadow and shirt). The pants layer is therefore skipped, not the whole preview.
   - `samplePreview` retries without pants and the caption says "Pants and shoes are not drawn on the sample yet: the character art has no pants layer."
   - The pants list still shows each colour's swatch and tones. When pants art lands (likely GAME-016), the layer draws with no code change.
5. **Reorder with Move up/down buttons** using icons `arrow_upward`/`arrow_downward`. Adding them to `src/lib/icons.ts` is two alphabetical entries in the font subset, which is cheap. No drag (no library, D2).
6. **No hair-style thumbnail.**
   - `PixelHead` takes an index `PixelLook`, so a thumbnail needs a new `CharacterLook` head canvas per row. That is not cheap given this ticket's size (see Split proposal).
   - The hair style's "Preview" button shows it on the large sample instead. This is a follow-up candidate.
7. **Tones.**
   - Rows show `ColourDto.tones` from the API.
   - The add form shows `colourTones(hex)` from `@/lib/character-options/tones`.
   - The formula (`rampFor` multiply) is never copied or called directly.
8. **Hex text input** accepts `#rrggbb` with or without `#`, in any case. It is normalised with lib `normaliseHex` before the preview or submit. The native picker always holds the last valid value.
9. **Hotspots.** No other GAME ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board: GAME-016 to GAME-023 are `BACKLOG`), so no rebase is expected. Two shared files are likely to be touched again: GAME-019 (Items section) will edit `CharactersView.tsx` and `characters.ts`, and GAME-018 will touch `pixel-look-preview.ts`.
10. `shellCopy.pages` gets no `characters` entry. Nothing reads `pages.*` generically (grep), so this is safe.

## Blocking questions
None.

## Split proposal
- **Size estimate:**
  - About 900-1,000 changed product lines (copy ~90, state ~170, api ~60, hook ~35, page/container ~170, view + list ~260, add form ~90, preview ~100, canvas extract and small edits ~50).
  - About 600 test lines.
  - This is above the ~400-line guide.
- **No split in this plan.** The caller requires one PR for this ticket. AC2 ties the lists to the preview, and the Size M ticket was cut that way.
- **Fallback if the reviewer or Ming wants it smaller:**
  - Slice A: nav, route, lists, add, rename, hide/show, reorder and `last_option` (AC1, AC3, AC4).
  - Slice B: `CharacterPreview`, `previewOpsOfLook`, `PreviewCanvas` and the draft preview (AC2 preview half).
- The implementer should commit in that order (A then B) so a split stays mechanical.
