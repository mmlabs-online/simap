Status: READY

# Plan — GAME-023: Admin wardrobe upload UI (slice 1 of 2: upload and replace dialog)

The whole ticket is too large for one cycle, mainly because of the worn preview (see *Split proposal*). **This plan
covers slice 1:** an upload dialog in create and replace mode, with the template download, the file pick, the browser
checks, a plain preview of the picked sheet at 1× and 2×, the licence checkbox, the error copy and the API calls.
**Slice 2 (GAME-023.1, proposed)** adds the preview of the item worn by the sample character in every pose at 1× and 2×
(AC 2). Approving this plan accepts the split and every default under *Decisions for Ming*.

## Scope summary
Spec VIS-07 (docs/spec-v1.md:1476-1493), quoted:
- "**Template per slot.** The Admin downloads a PNG template for the slot (VIS-03 template: grid, head-anchor guides,
  one cell per frame, required cells marked). Required: headwear and face, one frame per direction `s`, `e`, `n` (`w`
  mirrored), plus the headwear's hair mode; top and outfit, every P1 body pose (stand, walk steps, sit, type) for `s`,
  `e`, `n`. Optional: `w` overrides and P2 frames."
- "**Upload checks.** PNG only (no APNG: an `acTL` chunk is refused), exactly the template's size, transparent
  background, at most 64 KB [...] a missing required frame is refused with 422 `missing_frame` (naming the cells) [...]
  A recolourable item must use the template's three index colours [...] (422 `no_index_colours`)."
- "**Preview before save.** The item is shown on a sample character in every direction and animation at 1× and 2×,
  from the local file, before it is uploaded." (slice 2; slice 1 shows the sheet itself at 1× and 2×)
- "**Licence.** The Admin confirms they have the right to use the art (D45 applies to org uploads); without the
  confirmation the upload is refused (422 `licence_not_confirmed`)."
- "**Storage.** [...] The Admin can replace an item's sheet (same checks); open maps show it at the next layout load."
- D137 (work/decisions.md:144): "Admins upload wardrobe items (template sheet per slot, validation, preview, licence
  confirmation [...])."
- D139 (work/decisions.md:146): "Management screens stay on the clean UI kit (D52 kept)."
- D36: UI copy in English, in copy files. D144: GAME tickets branch from and PR into `main`.
- Server contract: GAME-022 plan (work/tickets/GAME-022/plan.md:101-109, decisions D-E, D-F, D-G, D-I, D-J), quoted in
  *API contract* below.
- CLAUDE.md R1 (ui → lib only), R3, R4, R5.

Ticket ACs: 1, 3 and 4 are in this slice, and so is the "replace sheet" scope item. AC 2 ("Preview shows the item on a
sample character in every pose") moves to GAME-023.1.

## Decisions for Ming (each has a default; approving the plan accepts the defaults)

| # | Question | Default | Why |
|---|---|---|---|
| U-A | Split | **Two slices.** Slice 1 (this plan): dialog, checks, create, replace, licence, copy, plain sheet preview. Slice 2 (GAME-023.1): the worn preview in every pose at 1× and 2× plus preview of uploaded items from the Items list. | Slice 1 alone is about 560 changed source lines plus about 380 test lines. The worn preview needs a new lib frame mapping, a second atlas source in the canvas and a pose grid (about 250 more source lines). |
| U-B | Licence wording (D45) | Checkbox label: **"I confirm that I have the right to use this art in this organisation."** Help line under it: **"For example, you drew it yourself or its licence allows this use. Your confirmation is recorded with your account."** | It says who confirms (the signed-in Admin) and what (the right to use this art in this org). The "recorded" sentence is true: the server writes the audit row with `actor_sub` (GAME-022 D-A). |
| U-C | Where the dialog opens | A per-slot **"Upload item"** button in each Items slot header. The slot is fixed by the button (shown in the dialog title), so there is no slot selector. A **"Replace sheet"** button on every uploaded row (`builtinKey === null`) only. | No re-check when the slot changes, and no slot field to validate. Built-in rows never show Replace (the server refuses them with 422 `not_allowed`, D-F). |
| U-D | Slot at its cap | "Upload item" is disabled when the slot has `WARDROBE_LIMITS.perSlot` (100) rows, hidden included, with the note "This slot has 100 items, the limit. Hidden items count; items are never deleted." A server 409 `option_limit` shows the same limit text and reloads the list. | The server cap counts hidden rows (GAME-022 D-I). |
| U-E | Browser pixel check is advisory | If the browser cannot read the pixels (`getImageData` fails or no canvas), the file counts as passing with the note "This browser could not read the pixels. The server will check them on upload." If `createImageBitmap` rejects, the file is refused as `image_not_png`. The server's refusal (same copy, with its `cells`) is always shown. | Privacy-hardened browsers can add canvas noise or block reads. The server stays authoritative (frontend consult, Risks). |
| U-F | Cell list length | At most 8 cell labels, then "and N more". | Keeps the alert short (frontend consult, Risks). |
| U-G | Uploaded items in the Items list | Slice 1 keeps today's "No preview for this item yet." on uploaded rows. Slice 2 extends `canPreviewItem` with the fetched sheet. | Fetching the sheet behind the bearer and drawing it is the slice 2 machinery. |
| U-H | Slice 2 preview form | **Static grid, no animation:** rows `s`, `e`, `n`, `w` (a missing `w` cell shows the mirrored `e`, as the renderer does), columns stand, walk 0–3, sit, type, for every slot (headwear and face move with the head), at 1× and 2×. | Static frames need no reduced-motion handling and are testable. An animate toggle can follow. |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Invalid sheets are explained before upload | `wardrobe-upload.test.ts` › the `readSheetFile` and `sheetVerdict` cases (too large without reading, read failure, not PNG, APNG, wrong size with "yours is W × H", decoder rejects → not PNG, missing_frame with cell labels, background_not_transparent with cell labels, no_index_colours only when recolourable, ok) and the `uploadErrorMessage` cases. `ItemUploadDialog.test.tsx` › "an invalid file shows the message in role=alert, referenced by the file input's aria-describedby, and Upload stays disabled". Local run: `pnpm dev`, Characters → Tops → Upload item; pick `public/wardrobe-templates/top.png` (it has an opaque cell grid) and an empty 160×336 PNG, and see the messages before any request in the network tab. |
| 2 | Preview shows the item on a sample character in every pose | **Moved to GAME-023.1** (U-A). Slice 1 only: `ItemUploadDialog.test.tsx` › "a ready file shows the sheet at 1x and 2x with pixelated rendering and alt text". |
| 3 | Upload is disabled until the licence box is ticked | `wardrobe-upload.test.ts` › `uploadGate` cases (licence unticked → `licence`; no ready file, bad name, headwear without hair mode, busy → blocked; replace mode needs only file + licence). `ItemUploadDialog.test.tsx` › "Upload has disabled until licence is ticked; the hint id is the submit's aria-describedby". `wardrobe-upload.test.ts` › "createQuery has licence=confirmed and passes validateWardrobeCreateQuery". |
| 4 | Plain UI kit | Code review: `EntityFormDialog`, `DialogField`, `DialogSelect`, `DialogCheckbox`, `Button`, `Pill` only; no new dependency; `pnpm test` (includes the `scripts/check-tokens.mjs` token guard: no hex literals or arbitrary sizes) and `pnpm check:layers` green. |
| — | Replace sheet (scope item) | `wardrobe-api.test.ts` › "replaceSheet PUTs /api/wardrobe-items/<enc id>/sheet?licence=confirmed with an image/png Blob". `wardrobe-upload.test.ts` › `uploadOutcome` (`image_changed` → reload, `not_found` → gone). `ItemUploadDialog.test.tsx` › "replace mode hides name, recolourable and hair mode, and shows the keeps note". `CharactersView.test.tsx` › "Replace sheet shows on uploaded rows only". |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- On a deployment with Google Drive configured: upload a valid top (recolourable) and a headwear item, then replace one
  sheet. Each appears in the Items list, and the audit log has `wardrobe_item.create` / `wardrobe_item.sheet_replace`
  with `licenceConfirmed: true`. (A local run without Drive config gets 503 `images_unavailable` from the server; the
  reviewer checks everything up to the request.)
- "Wear it" (ticket manual test): an uploaded item can be picked by a member, but the room map still draws the base
  layer for it, because no ticket draws uploaded sheets on maps yet (GAME-018 plan:351). See *Assumptions*.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/characters/wardrobe-upload.ts` (new) | Pure: `readSheetFile(file, slot, decode)`, `sheetVerdict(slot, recolourable, pixels)`, the form type and `uploadGate(form, verdict, busy)`, `createQuery(form)`, `REPLACE_QUERY`, `uploadErrorMessage(code, slot, extra)`, `uploadOutcome(result)`, `cellList(cells)`. | Logic lives in node-testable code (R5) | No |
| `src/ui/characters/wardrobe-upload.test.ts` (new) | Unit tests below. | R5 | No |
| `src/ui/characters/sheet-decode.ts` (new) | Browser-only decoder `decodeSheet(bytes)` (`createImageBitmap` + canvas `getImageData`). Thin; not node-tested. | Pixels for the browser check | No |
| `src/ui/characters/useItemUpload.ts` (new) | Client hook: dialog state, object URL create/revoke, decode with a stale-request counter, submit through the page's busy lock, outcome handling. Thin; logic delegated to `wardrobe-upload.ts`. | Keeps `CharactersPage.tsx` small | No |
| `src/ui/characters/ItemUploadDialog.tsx` (new) | Pure view on `EntityFormDialog` (wide, scrollable): template link, file field, check status/alert, sheet preview 1×/2×, name, recolourable, hair mode, licence, submit hint. | AC 1, 3, 4 | No |
| `src/ui/characters/ItemUploadDialog.test.tsx` (new) | `renderToStaticMarkup` view tests below. | R5 | No |
| `src/ui/characters/wardrobe-api.ts` | Add `createItem(query, bytes)` (POST, raw PNG) and `replaceSheet(id, bytes)` (PUT `[id]/sheet?licence=confirmed`), both reading a `WardrobeItemDto`. | Create and replace calls | No |
| `src/ui/characters/wardrobe-api.test.ts` | Tests for the two calls, and `cells` surviving a 422. | R5 | No |
| `src/ui/mapItems/map-items-api.ts` | `MapItemsResult` failure gets `cells?: string[]`; `errorOf` (lines 12-24) copies `error.cells` when it is an array of strings. Additive; map item callers ignore it. | Server cell names reach the UI (GAME-022 D-G) | No |
| `src/ui/mapItems/map-items-api.test.ts` | One test: a 422 body with `cells` gives `{ ok: false, code, cells }`; a non-array `cells` is dropped. | R5 | No |
| `src/ui/characters/ItemList.tsx` | Header: "Upload item" button (disabled when `busy` or at the cap, with the cap note). Uploaded rows: "Replace sheet" button (disabled when `busy`). `ItemListHandlers` gains `onUpload(slot)` and `onReplace(item)`. | U-C, U-D | No |
| `src/ui/characters/CharactersView.tsx` | No logic change; `ItemsViewProps["handlers"]` type picks up the new handlers through `ItemListHandlers` (line 49). Only touched if the type needs it. | Type pass-through | No |
| `src/ui/characters/CharactersView.test.tsx` | Add `onUpload`/`onReplace` noops to the handler fixtures (lines 18-19, 32-33); tests for the buttons. | R5 | No |
| `src/ui/characters/CharactersPage.tsx` | Add the two noops to `NO_ITEMS` (lines 57-66); call `useItemUpload(...)`; wire `onUpload`/`onReplace`; render `<ItemUploadDialog>` after `CharactersView`. | Wiring | No |
| `src/ui/copy/characters.ts` | New `upload` block, `row.replace` / `row.replaceLabel`, `status.replaced`, `items.intro` mentions uploads. All strings quoted in *Approach* step 7. | D36 | No |

**High paths touched: none.** No file outside `src/ui/**`.

## Data model / migration
None.

## API contract
No endpoint change. The UI calls these existing endpoints (GAME-022, merged; GAME-022.1, merged before this ticket is
implemented):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/wardrobe-items?slot=&name=&recolourable=&hairMode=&licence=confirmed` | Raw PNG body, `Content-Type: image/png`, ≤ 65536 bytes. `recolourable` only sent for top/outfit; `hairMode` only for headwear. | 201 `WardrobeItemDto` | 400 `invalid_request`; 422 `invalid_option`, `licence_not_confirmed`, `image_not_png`, `image_too_large`, `image_bad_size`, `missing_frame` + `cells`, `background_not_transparent` + `cells`, `no_index_colours`; 409 `option_limit`; 502 `drive_error`; 503 `images_unavailable` / `unavailable` | Admin |
| PUT | `/api/wardrobe-items/[id]/sheet?licence=confirmed` (GAME-022.1) | Raw PNG body; no other query parameter (D-J: any other is 400) | 200 `WardrobeItemDto` | Same 4xx as POST minus the create parameters; 404 `not_found`; 422 `not_allowed` (builtin); 409 `image_changed` | Admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `wardrobe-upload.test.ts` › readSheetFile: size > 65536 → `image_too_large` without calling `arrayBuffer` | AC 1 |
| › arrayBuffer throws → `read_failed` | AC 1 |
| › bytes that are not a PNG → `image_not_png`; an APNG (`pngOf(160, 336, { before: [pngChunk("acTL", …)] })` from `src/test/photo-fixtures.ts`) → `image_not_png`; decoder not called | AC 1 |
| › a valid PNG of 160 × 48 for slot top → `image_bad_size` with `px {160, 48}`; decoder not called | AC 1 |
| › decoder rejects → `image_not_png`; decoder resolves null → ok with `pixels: null` (U-E) | AC 1, U-E |
| › valid 160 × 336 PNG + decoder returning a synthetic sheet → ok with bytes (same bytes, not re-encoded) and pixels | AC 1 |
| › sheetVerdict: `pixels: null` → ok with `unchecked: true` | U-E |
| › sheetVerdict: an empty required cell → `missing_frame` with its labels (e.g. `walk.e.2`); a fully opaque required cell → `background_not_transparent` with its label | AC 1 |
| › sheetVerdict: a sheet without index colours is ok when not recolourable and `no_index_colours` when recolourable (same pixels, flag flipped) | AC 1 |
| › uploadGate (create): blocked `file` without a ready file or with a failing verdict; `name` for "" / "   " / 41 code points; `hairMode` for headwear with null; `licence` when unticked; `busy` while busy; open when all set. A Vietnamese name ("Áo dài đỏ") is valid. | AC 3 |
| › uploadGate (replace): needs only a ready, passing file and the licence | AC 3, replace |
| › createQuery: top recolourable → `slot=top&name=…&recolourable=true&licence=confirmed`; headwear sends `hairMode` and no `recolourable`; face sends neither; every result passes `validateWardrobeCreateQuery(new URLSearchParams(q))` with the same name (Vietnamese diacritics kept, NFC) | AC 3, server contract |
| › uploadErrorMessage: `image_too_large` says 64 KB (not 100 KB); `image_bad_size` says 160 × 336 for top and 160 × 48 for face, plus "yours is W × H" when px is given; `option_limit` says the 100-item slot limit (not "100 colours"); `missing_frame` / `background_not_transparent` list cells, capped at 8 + "and N more"; `no_index_colours`; `image_not_png` mentions APNG; `licence_not_confirmed` and an unknown code fall back to `apiErrorMessage` | AC 1, U-F |
| › uploadOutcome: ok → saved; `not_found` → gone; `image_changed` → reload; `option_limit` → reload; `missing_frame` with server `cells` → error naming them; `unavailable` → error, form kept | replace, U-D |
| `ItemUploadDialog.test.tsx` › create mode: title names the slot; template link `href="/wardrobe-templates/top.png"` with `download`; size hint 160 × 336 | Scope |
| › file input is `type="file" accept="image/png"` inside a label with visible text | a11y |
| › Upload has `disabled` until licence is ticked; the hint id is the submit's `aria-describedby` | AC 3 |
| › an invalid file shows the message in `role="alert"`, the file input has `aria-invalid` and `aria-describedby` to it, and Upload stays disabled | AC 1 |
| › checking state: `aria-busy` and "Checking <file name>" | States |
| › a ready file shows the sheet at 1x and 2x (`<img>` with the object URL, `image-rendering: pixelated`, widths 160 and 320, alt text) | Preview (slice 1) |
| › recolourable checkbox only for top and outfit; hair mode select only for headwear, with the three options | Form |
| › replace mode hides name, recolourable and hair mode, shows the keeps note and the "Replace sheet" submit label | Replace |
| › submitting: submit label "Uploading…", fields disabled | States |
| `wardrobe-api.test.ts` › createItem POSTs `/api/wardrobe-items?<query>` with `content-type: image/png` and a Blob body of the same size; returns the DTO | API |
| › replaceSheet PUTs `/api/wardrobe-items/a%2Fb/sheet?licence=confirmed` with an image/png Blob | API |
| › a 422 `missing_frame` body gives `{ ok: false, code: "missing_frame", cells: [...] }` | D-G |
| `map-items-api.test.ts` › errorOf keeps an array-of-strings `cells`, drops any other `cells` | D-G |
| `CharactersView.test.tsx` › each slot header has "Upload item"; disabled at 100 rows with the cap note; "Replace sheet" only on rows with `builtinKey: null`; both disabled while busy | U-C, U-D |

Synthetic sheets: a local `sheet(slot, fill)` helper in `wardrobe-upload.test.ts`, built like
`src/lib/validate/wardrobe-sheet.test.ts:9-21` (paint a few transparent-edged pixels into each template `rect`).
Colours in tests come from `INDEX_COLOURS` (`@/lib/sprites/palette`) and plain number arrays, never hex strings
(token guard).

## Approach
0. **Precondition.** Confirm GAME-022.1 is merged on `origin/main`: `src/app/api/wardrobe-items/[id]/sheet/route.ts`
   exports `PUT`, and re-read `work/tickets/GAME-022.1/plan.md` and that route for the final query and codes. If it
   is not merged, **stop** and record it in impl-log (the orchestrator escalates). If its contract differs from the
   table above, follow the merged code and note the difference in impl-log.
1. **API (`map-items-api.ts`, `wardrobe-api.ts`).** Widen `MapItemsResult`'s failure with `cells?: string[]` and read it
   in `errorOf`. In `createWardrobeApi` add:
   - `createItem: (query: string, bytes: Uint8Array<ArrayBuffer>) => call<WardrobeItemDto>(\`${base}?${query}\`, png("POST", bytes))`;
   - `replaceSheet: (id, bytes) => call<WardrobeItemDto>(\`${base}/${encodeURIComponent(id)}/sheet?licence=confirmed\`, png("PUT", bytes))`;
   - `png(method, bytes)` = `{ method, headers: { "content-type": "image/png" }, body: new Blob([bytes], { type: "image/png" }) }`, as `device-types-api.ts:70-79`.
2. **Pure state (`wardrobe-upload.ts`).**
   - `type SheetPixels = { width; height; data: Uint8Array | Uint8ClampedArray }`;
     `type SheetDecoder = (bytes) => Promise<SheetPixels | null>` (reject = undecodable, null = pixels unreadable).
   - `readSheetFile(file: { size; arrayBuffer() }, slot, decode)` follows `checkMapItemImage`
     (`src/ui/mapItems/map-item-image.ts:23-43`): `file.size > WARDROBE_LIMITS.sheetBytes` → `image_too_large`; read →
     `read_failed`; length check; `parsePng` (`@/lib/validate/png`, rejects APNG) → `image_not_png`; size ≠
     `wardrobeTemplate(slot)` → `image_bad_size` + `px`; `decode` in try/catch → reject = `image_not_png`. Returns
     `{ ok: true, bytes, pixels | null }`.
   - `sheetVerdict(slot, recolourable, pixels | null)` → `{ ok: true, unchecked: boolean }` or
     `{ ok: false, code, cells? }` via `validateWardrobeSheet` (`wrong_size` → `image_bad_size`). It is computed at
     render from the stored pixels, so ticking Recolourable re-checks without re-reading the file.
   - Form: `{ mode: "create" | "replace"; slot; itemId: string | null; itemName: string | null; name; recolourable;
     hairMode: HairMode | null; licence: boolean; file: FileState }`, with `FileState` = `none` | `checking {name}` |
     `refused {name, code, px?}` | `ready {name, bytes, pixels, url}`. Replace takes `slot` and `recolourable` from the
     stored item (D-J). `recolourable` is forced false for headwear and face.
   - `uploadGate(form, verdict, busy)` → `{ open: true } | { open: false; reason: "file" | "name" | "hairMode" |
     "licence" | "busy" }`. The name is checked with `text(raw, WARDROBE_LIMITS.name)` (`@/lib/validate/map-item`, the
     server's own normaliser).
   - `createQuery(form)` builds a `URLSearchParams` (`slot`, `name` (normalised), `recolourable=true` only when true
     for top/outfit, `hairMode` only for headwear, `licence=confirmed`) and returns `toString()`.
   - `uploadErrorMessage(code, slot, { cells?, px? })` overrides `image_too_large`, `image_not_png`, `image_bad_size`,
     `read_failed`, `missing_frame`, `background_not_transparent`, `no_index_colours`, `option_limit`, `image_changed`,
     `invalid_option` (existing `charactersCopy.errors.invalidOption`); any other code → `apiErrorMessage`. `api.ts` is
     not edited.
   - `uploadOutcome(result)` → `saved {item}` | `gone` (`not_found`) | `reload {message}` (`image_changed`,
     `option_limit`, `not_allowed`) | `error {message}`.
3. **Decoder (`sheet-decode.ts`, browser).** `createImageBitmap(new Blob([bytes], { type: "image/png" }),
   { premultiplyAlpha: "none", colorSpaceConversion: "none" })`; draw on an `OffscreenCanvas` when available, else a
   `document.createElement("canvas")`, with `getContext("2d", { willReadFrequently: true })`; `getImageData` in
   try/catch → null on failure; always `bitmap.close()`. A rejection of `createImageBitmap` propagates (→
   `image_not_png`).
4. **Hook (`useItemUpload.ts`).** Inputs: `wardrobeApi`, `reloadItems`, `busy` / `setBusy` (the page's lock),
   `setStatus`, `setItemError`. Holds the form; `openCreate(slot)`, `openReplace(item)`, `close()`, `pick(file)`,
   field setters, `submit()`.
   - `pick`: bump a sequence number, set `checking`, `await readSheetFile(file, slot, decodeSheet)`, ignore the result if
     the sequence moved; on success create the object URL (`URL.createObjectURL(new Blob([bytes], { type: "image/png" }))`).
   - Revoke the previous URL on a new pick, on close and on unmount.
   - `submit`: only when `uploadGate` is open; `setBusy("upload")` and `holdLock` (`characters-state.ts:166`) around
     `createItem(createQuery(form), bytes)` or `replaceSheet(itemId, bytes)`, then `uploadOutcome`:
     - `saved`: reload the items, set the status (`charactersCopy.status.added(name)` or `upload.status.replaced(name)`)
       and close;
     - `reload`: reload the items and show the message in the dialog;
     - `gone`: reload, close, and `setItemError({ slot, rowId: null, message })`;
     - `error`: show the message and keep every field and the file, so a retry works.
   - Upload stays disabled while the request is in flight (no duplicate create).
5. **View (`ItemUploadDialog.tsx`, pure).** It is an `EntityFormDialog` with `wide`, `scrollable`,
   `dismissible={!submitting}`, `submitDisabled={!gate.open}` and `submitDescribedBy` pointing at the hint (shown only
   while blocked). Content, top to bottom:
   - Replace mode: the keeps note.
   - The template link: `<a href={\`/wardrobe-templates/${slot}.png\`} download>`, styled as the kit's tonal link
     text, plus the size hint.
   - The file field, as `DeviceTypeImageField.tsx:40-55`: a label with visible text and an `sr-only` input
     `accept="image/png"`, plus the file name or "No file chosen".
   - A status line: `aria-busy` while checking; ready text; the unchecked note (U-E).
   - The refusal `<p role="alert" id=…>`, referenced by the input's `aria-describedby`, with `aria-invalid`.
   - When ready, a `<figure>` with the sheet as `<img>` at 1× and 2× (`width`/`height` from `wardrobeTemplate`,
     `style={{ imageRendering: "pixelated" }}`) and a caption.
   - Create mode: `DialogField` name (`maxLength={WARDROBE_LIMITS.name}`); `DialogCheckbox` Recolourable (top/outfit
     only); `DialogSelect` hair mode (headwear only, empty first option).
   - `DialogCheckbox` licence plus the help line.

   No hex literals, no arbitrary Tailwind sizes; inline `style` only for the image pixel sizes, as `PreviewCanvas`
   does.
6. **List and page.** In `ItemList`:
   - the header row (lines 183-188) gets `<Button size="sm" variant="tonal" icon="upload">` (check the icon name in
     `@/lib/icons`, else no icon) with `aria-label={copy.upload.buttonLabel(slotName)}`; it is disabled when `busy` or
     when `rows.length >= WARDROBE_LIMITS.perSlot`, and the cap note goes under the header;
   - `Row` gets "Replace sheet" when `row.builtinKey === null` (after Preview, line 119).

   In `CharactersPage`, `itemHandlers` gets `onUpload: upload.openCreate` and `onReplace: upload.openReplace`, and the
   page returns `<>{CharactersView}{<ItemUploadDialog … />}</>`.
7. **Copy (`src/ui/copy/characters.ts`).** Every string is new unless marked. Values are derived from `WARDROBE_LIMITS`
   and `wardrobeTemplate`, never literals:
   - `items.intro`: "Starter and uploaded items members can wear. Hidden items are no longer offered to members. Members
     who already wear one keep it."
   - `upload.button` "Upload item"; `upload.buttonLabel(slot)` "Upload an item to {slot}"; `upload.capNote(n)` "This
     slot has {n} items, the limit. Hidden items count; items are never deleted."
   - `upload.slotOne` { top: "top", outfit: "outfit", headwear: "headwear", face: "face" }; `upload.titleCreate(slot)`
     "Upload a {slot} item"; `upload.titleReplace(name)` "Replace the sheet of {name}"; `upload.keepsNote` "Replace keeps
     the slot, the name, the hair mode and whether the item is recolourable."
   - `upload.template` "Download the template"; `upload.templateHint(w, h, kb)` "PNG, exactly {w} × {h} pixels, at most
     {kb} KB, transparent background. Draw in every cell marked as required; the w column is optional (it mirrors e)."
   - `upload.fileLabel` "Sheet (PNG)"; `upload.choose` "Choose a file"; `upload.noFile` "No file chosen";
     `upload.checking(name)` "Checking {name}…"; `upload.ready(name)` "{name} passed the checks. The server checks it
     again on upload."; `upload.unchecked` "This browser could not read the pixels. The server will check them on
     upload."
   - `upload.previewCaption` "Your sheet as uploaded. The preview on the sample character comes in a later update.";
     `upload.previewAlt(scale)` "Your sheet, {scale}x"
   - `upload.nameLabel` "Name"; `upload.nameError` (reuse `row.nameError`); `upload.recolourable` "Recolourable: takes
     the member's shirt colour (an outfit's pants part takes the pants colour)"
   - `upload.hairMode` { label: "Hair under this item", choose: "Choose…", full: "Full hair", trim: "Trimmed hair (top
     rows cut)", hidden: "No hair" }
   - `upload.licence` (U-B label); `upload.licenceHelp` (U-B help line)
   - `upload.submit` "Upload"; `upload.submitReplace` "Replace sheet"; `upload.submitting` "Uploading…"
   - `upload.blocked` { file: "Choose a sheet that passes the checks.", name: "Enter a name of 1 to 40 characters.",
     hairMode: "Choose how the hair is drawn.", licence: "Tick the licence confirmation to upload.", busy: "Another
     change is being saved." }
   - `upload.errors`:
     - tooLarge: "The sheet is too large. The limit is {kb} KB."
     - notPng: "This file is not a valid PNG image. Animated PNG (APNG) is not accepted."
     - readFailed: "The file could not be read. Choose it again."
     - badSize(w, h, got?): "The sheet must be {w} × {h} pixels{; yours is got}."
     - missingFrame(list): "These required frames are empty: {list}. Draw something in every required cell; the w column
       is optional."
     - background(list): "These cells have no transparent pixel: {list}. Clear the background around the drawing."
     - noIndex: "A recolourable item must use the template's three index colours where it takes the member's colour. Use
       them, or untick Recolourable."
     - more(n): "and {n} more"
     - limit(n): "This slot has reached the limit of {n} items. Hidden items count."
     - changed: "Another admin replaced this sheet. The list has been reloaded; try again."
     - gone: "This item no longer exists. The list has been reloaded."
   - `row.replace` "Replace sheet"; `row.replaceLabel(name)` "Replace the sheet of {name}"; `status.replaced(name)`
     "Replaced the sheet of {name}. Open maps show it at the next layout load."
8. Run the checks.

Rules:
- R1: new files are in `src/ui/**` and import only `@/lib/**` and `../` ui modules (`pnpm check:layers`).
- R3: no config.
- R4: `api.ts`, the server and the member picker are untouched.
- R5: every pure function is tested, and the browser-only code (`sheet-decode.ts`, `useItemUpload.ts`) stays thin.

## Specialist input used
- **frontend-developer**, adopted:
  - the `readSheetFile` pipeline with an injected decoder;
  - the decode options;
  - "`createImageBitmap` failure is `image_not_png`";
  - the copy overrides kept out of `api.ts`;
  - `cells` widening in `apiCall`;
  - the raw-bytes API calls;
  - one shared form with `mode`;
  - the Replace button only on uploaded rows, with the stored slot/recolourable;
  - Upload disabled while in flight;
  - the cell list cap;
  - the a11y items;
  - the split shape (slice 1 / slice 2).
- **frontend-developer**, rejected or changed:
  - the slot selector, replaced by a per-slot button (U-C, less state);
  - the draft-atlas helper and pose grid, which move to slice 2;
  - "ship create-only if 022.1 is not merged": per the batch order, 022.1 merges first and the implementer stops
    otherwise.
- **ux-architect**, adopted:
  - the file module split (state / decode / view);
  - re-checking on a Recolourable change without re-reading (kept pixels);
  - the bytes sent as picked, never re-encoded;
  - the per-slot cap counting hidden rows (U-D);
  - the replace flow (keeps note, licence again, `image_changed` → reload, 404 → reload);
  - the states (checking/invalid/ready/saving/failure keeps data);
  - a native file input with a visible label;
  - a real `<form>` via `EntityFormDialog` (focus trap and return built in);
  - the `role="alert"` pattern;
  - the stale-request counter;
  - revoking object URLs.
- **ux-architect**, rejected or deferred:
  - the error-summary focus move and the template-grid overlay of bad cells (optional, R4);
  - "focus the new row" after save (the dialog returns focus to its opener);
  - the full pose preview, which moves to slice 2 (U-H gives its default).
- Both consults flagged the ticket's branch line. It is already fixed to `main` (D144).

## Assumptions
- **GAME-022.1 is built and merged before this ticket is implemented** (batch 2026-12-05-1 run order). `replaceSheet`
  follows the contract fixed in the GAME-022 plan (work/tickets/GAME-022/plan.md:106, D-F, D-J) and the 022.1 ticket.
  `work/tickets/GAME-022.1/plan.md` did not exist yet when this plan was written; step 0 re-checks it. If 022.1 is not
  merged, the implementer stops (no create-only fallback).
- The server sends `cells` at `error.cells` (checked: `src/app/api/wardrobe-items/route.ts:40-44`).
- `public/wardrobe-templates/{top,outfit,headwear,face}.png` exist and are served as static files (checked).
- `URLSearchParams` encodes Vietnamese names in UTF-8, and the server normalises with the same `text()`.
- Hotspots:
  - `src/ui/mapItems/map-items-api.ts` is shared with the map item UI; the change is additive. No other open ticket
    edits `src/ui/characters/**`.
  - GAME-022.1 edits only server/route files (and maybe `src/lib/api/error.ts`), so no rebase conflict is expected.
- **Gap outside this ticket:** members can pick an uploaded item (GAME-018), but no ticket draws uploaded sheets on
  room maps or in the member picker yet (GAME-018 plan:351). Proposed follow-up: "Draw uploaded wardrobe items on maps
  and in the picker". It reuses the slice 2 sheet-to-frames helper. The orchestrator should add it to the board for Ming.

## Blocking questions
None.

## Split proposal
- **Slice 1, this plan (GAME-023):** everything above. ACs 1, 3, 4 and replace. About 560 source lines and 380 test
  lines.
- **Slice 2, GAME-023.1 "Wardrobe upload: worn preview" (Size M, Areas ui), depends on GAME-023.** AC 2 plus U-G and
  U-H.
  - A pure lib helper `src/lib/sprites/wardrobe-sheet-frames.ts`, `sheetFrames(slot, keyPrefix, baseManifest, present)`,
    maps template cells to `SpriteFrame`s under `itemKeyPrefix` keys:
    - top/outfit: the full 32 × 32 cell, with the anchor copied from the base `avatar.body.<suffix>` frame (stand/walk
      `[0, 0]`, sit/type `[0, -lift]`, public/sprites/office.json);
    - headwear/face: the cell cropped from the base `avatar.head.<d>` anchor (the head-box origin, `[8, 1]` today) to
      `(32 - ox) × (32 - oy)`, because `resolveCharacter` places head-group layers at the body's head point
      (src/lib/sprites/character.ts:239-245);
    - empty optional cells are omitted, so `w` falls back to the mirrored `e` (character.ts:92-98, VIS-01).
  - A draft `Atlas` = `{ manifest: { ...office, frames: sheetFrames(...) }, image: <HTMLImageElement from the object
    URL> }`. `PreviewCanvas` gets an optional `overlay?: Atlas | null`; an op whose key is in the overlay manifest is
    drawn from it. That is a two-line change, and the existing tests stay green.
  - The look is `lookWithItem(sample, { ...draftItem, builtinKey: "upload-preview" })` on the merged manifest via
    `posePreview`.
  - A static grid, rows s/e/n/w by columns stand, walk 0–3, sit, type, at 1× and 2× (U-H), in the dialog.
  - `canPreviewItem` is extended for uploaded rows, with the sheet fetched by `GET [id]/sheet` (blob → object URL →
    image, cached by id, dropped after a replace).
- Default: split as above. If Ming prefers one PR, slice 2 is specified well enough to append, at about 250 more source
  lines.
