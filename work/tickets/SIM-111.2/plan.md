Status: READY

# Plan — SIM-111.2: Seat set Art dialog on the Map items page (slice 2 of SIM-111)

## Scope summary
- `docs/spec-v1.md:749-751` (LAY-07 phase 2): "**Per-set art.** A set may carry its own art per direction for its desk
  and its chair, with the LAY-07 custom image rules; fallback: set art → the item's art (then the "Art per item"
  order)."
- `docs/spec-v1.md:739-740`: "Seat sets are managed in a "Seat sets" section of the Admin "Map items" page (LAY-07).
  Any member reads them (the map needs them); only an Admin changes them."
- `docs/spec-v1.md:743-744`: "placed seats of a hidden set keep drawing and working" (hidden sets keep art, SIM-111 Q9).
- `work/decisions.md:114` D107 (2): "per-set art per direction with fallback to the item art."
- `work/tickets/SIM-111/plan.md:289-293` (Split proposal, S2): "`seat-sets-api.ts` `getArtImage/putImage/deleteImage`;
  "Art" button per row in `SeatSetsSection.tsx`; new `SeatSetArtDialog.tsx` with Desk / Chair sections for the roles
  the mode uses, per-direction choose / remove / 1× and 2× preview, size hint from `SET_ART_ITEM`; extract `Radios`
  from `MapItemEditorAppearance.tsx:43-95`; client check via `seatSetImageFits`; image cache with a
  `set:<id>|<role>|<dir>` id; copy in `src/ui/copy/mapItems.ts`."
- SIM-111 answers that apply (`work/tickets/SIM-111/ticket.md:44`): Q7 art kept on mode/desk/chair change (art of an
  unused role is kept but not shown in the dialog); Q9 hidden sets keep their art (and an Admin can still edit it);
  Q10 the Standard set may have art; Q11 PUT returns the set DTO, DELETE 204; Q12 directions follow `artDirAllowed`.

Server side is already merged (SIM-111 slice 1): `PUT|DELETE|GET /api/seat-sets/{id}/art/{role}/{dir}/image`,
`SeatSetDto.art?` (`src/lib/seat-sets/types.ts:10-26`), pure rules in `src/lib/seat-sets/art.ts:20-52`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin can upload or remove a PNG per role and direction; client checks size, format and 64 KB before sending. | `seat-sets-api.test.ts › putImage PUTs image/png bytes to /api/seat-sets/<encoded id>/art/<role>/<dir>/image and returns the DTO`, `› deleteImage DELETEs the same path and resolves ok null on 204`; `seat-set-art.test.ts › checkSeatSetImage: over 64 KB is image_too_large without reading; non-PNG/APNG image_not_png; desk n 64×32 ok, desk e 64×32 image_bad_size with px; chair 32×64 ok, 32×65 bad` ; `SeatSetArtDialog.test.tsx › desk_chair shows Desk and Chair sections with Choose PNG and Remove; desk-only shows no Chair section; chair-only no Desk section`, `› Remove is disabled when the direction has no image`. Local run: `pnpm dev`, Map items → Seat sets → Art on Standard → upload a 64 × 32 PNG to Desk/South, then Remove; a 63 × 32 PNG or a > 64 KB file shows the art error and no PUT appears in the network tab. |
| 2 | Previews show the stored image and refresh after a change (version bump). | `seat-set-art.test.ts › setArtImageEntries lists set:<id>\|<role>\|<dir> entries only for used roles and allowed dirs, carrying hasImage and imageVersion; a missing art gives hasImage false`; `SeatSetArtDialog.test.tsx › a stored image renders 2× and 1× <img> with pixelated rendering and the hook's URL; hasImage without URL shows Preview not available; no image shows the item-art note`; `item-art.test.ts › setImageId / parseSetImageId round trip …`. Refresh path: after a saved PUT/DELETE the container calls `sets.reload()`; the new `imageVersion` makes `createImageUrlCache.sync` drop and reload the entry (`image-url-cache` behaviour already tested in `src/ui/deviceTypes/image-url-cache.test.ts`). Local run: replace the Desk/South image with a different PNG; the preview changes without closing the dialog. |
| 3 | Errors use the existing art error copy; non-Admins never see the control. | `seat-set-art.test.ts › setArtErrorMessage uses mapItemsCopy.art.errors (image_too_large, image_not_png, read_failed, image_changed, image_bad_size with the direction and expected size) and falls back to mapItemErrorMessage`; `› setArtOutcome: ok saved, not_found gone, image_changed reload, other error`; `SeatSetArtDialog.test.tsx › an error renders as role=alert in its role section`. Gate (unchanged, already tested): `MapItemsView.test.tsx › forbidden: the seatSets slot is not rendered` and `map-items-state.test.ts › canManageMapItems` (`MapItemsPage.tsx:25` mounts nothing below Admin); the server refuses PUT/DELETE for non-Admins (SIM-111 route tests). |
| — | Standard room unchanged (ticket Test plan). | No drawing code changes (`src/lib/sprites/**` gains only the two id helpers; `placement.ts`, `RoomMap`, layout editor untouched). Every existing test stays green. Manual: open a room with Standard seats; it looks as before. |

## Ming verification after merge
- Against real Google Drive (hosted service): as an Admin, Map items → Seat sets → Art on a set → upload a desk image
  for one direction, see the preview, replace it, remove it. (The map does not draw set art until SIM-111.3.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/item-art.ts` | After `parseItemImageId` (`:30-39`) add `setImageId(setId, role, dir)` → `set:<setId>\|<role>\|<dir>` and `parseSetImageId(id)` → `{setId, role, dir} \| null` (prefix `set:`, exactly three `\|`-separated parts, non-empty id, role `desk`/`chair`, dir n/e/s/w; else null). Import-free at runtime (role check inline; `SeatSetArtRole` as `import type` from `@/lib/seat-sets/types` is allowed, it is erased). Respect the import rule at `:6-7`. | Shared `set:` id family (ticket Scope 2); reused by SIM-111.3. | No |
| `src/lib/sprites/item-art.test.ts` | New `describe("set image ids")`. | R5. | No |
| `src/ui/mapItems/seat-sets-api.ts` | Add `getArtImage(id, role, dir)`, `putImage(id, role, dir, bytes)`, `deleteImage(id, role, dir)` mirroring `map-items-api.ts:89-97, 108-123` (path `${base}/${encodeURIComponent(id)}/art/${role}/${dir}/image`; GET checks `blob.type` starts with `image/png`; PUT `content-type: image/png`, `new Blob([bytes], {type:"image/png"})`, reader `json`; DELETE `apiCall<null>` → `{ok:true, value:null}`). | AC 1, 2 (ticket Scope 2). | No |
| `src/ui/mapItems/seat-sets-api.test.ts` | Tests for the three methods. | R5. | No |
| `src/ui/mapItems/map-item-image.ts` | Extract the body of `checkMapItemImage` (`:23-43`) into an exported `checkArtPng(file, fits: (px) => boolean)`; `checkMapItemImage` calls it with `px => mapItemImageFits(item, dir, item.w, item.h, px)`. No behaviour change. | One byte/PNG check for items and sets (no copy of the 64 KB / PNG logic). | No |
| `src/ui/mapItems/seat-set-art.ts` | **New, pure.** `setArtOf(set)` (`set.art ?? emptySetArt()`); `setArtItem(role)` = `{...SET_ART_ITEM[role], directional: true}` (the `ArtItem` shape the existing helpers take); `setArtSections(set)` → `{role, itemKey, dirs}[]` for roles with `setArtRoleUsed(mode, role)`, `dirs = MAP_ITEM_DIRS.filter(d => setArtDirAllowed(key, d))`, sections with no dirs dropped; `setArtDirOptions(sections)` (union, `MAP_ITEM_DIRS` order) and `initialSetArtDir(options)` (`s` if present, else first); `setArtImageEntries(set)` → `ImageEntry[]` with `setImageId`; `checkSeatSetImage(file, role, dir)` = `checkArtPng(file, px => seatSetImageFits(role, dir, px))`; `setArtErrorMessage(code, role, dir, px?)` = `artErrorMessage(code, setArtItem(role), dir, px)`; `setArtOutcome(result, role, dir)` = `artOutcome(result, setArtItem(role), dir)`; `setArtSize(role, dir)` = `expectedImageSize(setArtItem(role), dir)`. | AC 1-3 logic outside React (rule 6). | No |
| `src/ui/mapItems/seat-set-art.test.ts` | **New.** Unit tests below. | R5. | No |
| `src/ui/mapItems/useSeatSetImages.ts` | **New** (~45 lines). `useSeatSetImages(api, set)` → `(role, dir) => string \| null`, copy of `useMapItemImages.ts:12-48`: cache per `api` in one effect (`load` = `parseSetImageId` → `api.getArtImage`, unknown id → `null`; `dispose()` on unmount), `sync(setArtImageEntries(set))` in another (`useMemo` on `set`), getter `cache?.url({id: setImageId(set.id, role, dir), ...setArtOf(set)[role][dir]})`. Mounted by the dialog only, so GETs happen for the open set only. | AC 2. | No |
| `src/ui/mapItems/Radios.tsx` | **New.** `Radios` moved verbatim from `MapItemEditorAppearance.tsx:42-95` (with `CHANGED_DOT` and `ed.changed`), exported. | Direction picker in the dialog (SIM-111 split note). | No |
| `src/ui/mapItems/MapItemEditorAppearance.tsx` | Delete the local `Radios` and `CHANGED_DOT` (`:18`, `:42-95`); `import { Radios } from "./Radios"`. Markup unchanged (`MapItemEditorAppearance.test.tsx` must stay green untouched). | Extraction. | No |
| `src/ui/mapItems/SeatSetArtDialog.tsx` | **New.** `SeatSetArtDialogView` (pure props) and `SeatSetArtDialog` (container). See Approach 4-5. | AC 1-3. | No |
| `src/ui/mapItems/SeatSetArtDialog.test.tsx` | **New.** `renderToStaticMarkup` tests of the view (pattern of `SeatSetDialog.test.tsx`). | R5. | No |
| `src/ui/mapItems/SeatSetsSection.tsx` | `SeatSetsSectionViewProps.onArt`; `Row` gets `onArt` and an "Art" `Button` (`variant="tonal" size="sm" icon="image"` or another existing icon name, `aria-label={copy.art.buttonLabel(set.name)}`, never disabled, also for hidden and default sets) before Edit (`:69-79`); `Dialog` union (`:191`) gains `{kind:"art"; id}`; the "set disappeared" effect (`:207-212`) covers both `edit` and `art`; render `<SeatSetArtDialog key={set.id} api={api} set={live set from sets.items} onReload={sets.reload} onClose onGone />`. | AC 1 (button per row). | No |
| `src/ui/mapItems/SeatSetsSection.test.tsx` | Add `onArt={noop}` to `render` (`:16-31`) and the Art tests below. | R5. | No |
| `src/ui/copy/mapItems.ts` | Add `seatSets.art` block (after `savedStatus`, `:111`): `button: "Art"`, `buttonLabel: (name) => "Art of seat set ${name}"`, `title: (name) => "Art for ${name}"`, `intro: "These images replace the desk or chair item's art for this set only. Without an image, the item's art is used."`, `roles: {desk: "Desk", chair: "Chair"}`, `chooseLabel: (role, dir) => "Choose ${role} image for ${dir}"`, `remove: "Remove image"`, `removeLabel: (role, dir) => "Remove ${role} image for ${dir}"`, `noImage: "No set image. The item's art is used."`, `dirNotUsed: "This item has no art for this direction."`, `noRoles: "This set has no desk or chair that can have art."`, `savedStatus: (role, dir) => "${role} image for ${dir} saved."`, `removedStatus: (role, dir) => "${role} image for ${dir} removed."`, `done: "Done"`. Reuse existing `editor.dirsLabel`, `editor.choosePng`, `art.dirs`, `art.size`, `art.scale1/2`, `art.previewNA`, `art.errors` (no new error copy, AC 3). | D36; AC 3. | No |
| `src/ui/deviceTypes/image-url-cache.ts` | Doc comment `:1` only: list the `set:` id family (`setImageId`). | Id-family registry for SIM-111.3. | No |

Not touched: `src/lib/seat-sets/**`, `src/server/**`, `src/app/api/**`, `src/lib/sprites/placement.ts`,
`useMapItemImages.ts`, `catalog-images*`, map drawing, layout editor, palette (all S3 / SIM-111.3).

## Data model / migration
None.

## API contract
None (client for the existing SIM-111 endpoints only).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/item-art.test.ts › setImageId / parseSetImageId round trip for desk and chair, every dir` | id family |
| `item-art.test.ts › parseSetImageId rejects item: ids, a bare uuid, empty id, unknown role ("seat", "Desk"), unknown dir ("x"), two or four parts` | malformed ids never reach the API (consult risk) |
| `item-art.test.ts › parseItemImageId returns null for a set: id; parseSetImageId returns null for an item: id` | no collision |
| `item-art.test.ts › the inline role list equals SEAT_SET_ART_ROLES` | drift guard |
| `src/ui/mapItems/seat-sets-api.test.ts › getArtImage GETs /api/seat-sets/<encoded id>/art/<role>/<dir>/image; a png blob is ok, another type is internal` | AC 2 |
| `seat-sets-api.test.ts › putImage PUTs image/png bytes to the same path and returns the DTO` | AC 1 |
| `seat-sets-api.test.ts › deleteImage DELETEs the same path and resolves ok null on 204; 409 image_changed returns the code` | AC 1 |
| `src/ui/mapItems/seat-set-art.test.ts › setArtOf returns emptySetArt() when art is missing` | previous-image server |
| `seat-set-art.test.ts › setArtSections: desk_chair → desk and chair with n/e/s/w; desk → desk only; chair → chair only; an unknown item key drops the section` | roles per mode, Q12 |
| `seat-set-art.test.ts › setArtDirOptions is the union in n/e/s/w order; initialSetArtDir prefers s` | picker |
| `seat-set-art.test.ts › setArtImageEntries lists set:<id>\|<role>\|<dir> entries only for used roles and allowed dirs, carrying hasImage and imageVersion; a missing art gives hasImage false` | AC 2, limited GETs |
| `seat-set-art.test.ts › checkSeatSetImage: over 64 KB is image_too_large without reading; non-PNG and APNG image_not_png; desk n 64×32 and 64×64 ok; desk e 64×32 image_bad_size with px; chair 32×32 ok, 32×65 bad` (reuse the PNG builder of `map-item-image.test.ts`) | AC 1 |
| `seat-set-art.test.ts › setArtErrorMessage uses mapItemsCopy.art.errors (too large, not PNG, read_failed, image_changed, image_bad_size names the direction and the role's expected size) and falls back to mapItemErrorMessage` | AC 3 |
| `seat-set-art.test.ts › setArtOutcome: ok saved, not_found gone, image_changed reload, other error` | AC 3 flow |
| `seat-set-art.test.ts › setArtSize: desk n 64×32-64, desk e 32×64-96, chair 32×32-64` | size hint |
| `map-item-image.test.ts` (existing, untouched) | `checkArtPng` extraction keeps behaviour |
| `src/ui/mapItems/SeatSetArtDialog.test.tsx › title names the set; direction radiogroup with the allowed dirs, the current one checked` | AC 1 |
| `SeatSetArtDialog.test.tsx › desk_chair shows Desk and Chair sections with size hint, Choose PNG (labelled) and Remove; desk-only shows no Chair section; chair-only no Desk section` | AC 1, Q7 |
| `SeatSetArtDialog.test.tsx › Remove is disabled when the direction has no image; enabled with one` | AC 1 |
| `SeatSetArtDialog.test.tsx › a stored image renders 2× and 1× <img> with pixelated rendering and the given URL; hasImage without URL shows Preview not available; no image shows the item-art note` | AC 2 |
| `SeatSetArtDialog.test.tsx › busy disables Choose, Remove and the radios; an error renders role=alert in its section; status renders role=status` | AC 3, busy |
| `SeatSetArtDialog.test.tsx › Vietnamese set name (e.g. "Bàn đứng") is shown intact in the title` | domain focus |
| `src/ui/mapItems/SeatSetsSection.test.tsx › every row has an Art button labelled "Art of seat set <name>", enabled for the default and hidden sets and while itemsReady is false` | AC 1, Q9 |
| `MapItemEditorAppearance.test.tsx` (existing, untouched) | `Radios` extraction keeps markup |

## Approach
1. **Ids** in `item-art.ts` (pure lib, R1). Keep it free of runtime imports from `map-items/art`, `library`,
   `placement` (`:6-7`).
2. **API client** in `seat-sets-api.ts`, copying the map item image methods. Never throws (result type).
3. **Pure helpers** `seat-set-art.ts` + the `checkArtPng` extraction in `map-item-image.ts`. The size check uses
   `seatSetImageFits` (role-based, the same rule the server runs), and the messages and outcomes go through the
   existing `artErrorMessage` / `artOutcome` with `setArtItem(role)` (`directional: true`, so `image_bad_size` names the
   direction, e.g. "South needs exactly 64 × 32 px…").
4. **View** `SeatSetArtDialogView` props: `set`, `dir`, `dirOptions`, `sections`, `imageUrl(role, dir)`, `busy`,
   `errors: Partial<Record<role, string>>`, `status`, `onDir`, `onChoose(role, file)`, `onRemove(role)`, `onClose`.
   Shell = `EntityFormDialog` (`open`, `title={copy.art.title(set.name)}`, `submitLabel={copy.art.done}`,
   `showCancel={false}`, `dismissible={!busy}`, `scrollable`, `onSubmit` = preventDefault + close). Body: intro;
   `Radios` (label `editor.dirsLabel`, options `dirOptions` with `art.dirs` labels; hidden when there is one option);
   then per section a `<section aria-labelledby>` with heading `roles[role]`: if `dir` is not in its `dirs` →
   `dirNotUsed`; else 2× and 1× preview (`<img style={{imageRendering:"pixelated", width: size.w * scale}}>` with alt
   `${role} ${dir} ${scale}`, or `art.previewNA` when `hasImage` and no URL yet, or `noImage`), the size hint
   `art.size(...)`, "Choose PNG" button (`aria-label` `chooseLabel`) that clicks a hidden
   `<input type="file" accept="image/png" hidden>` (reset `value` after reading, like `MapItemEditorAppearance.tsx:236-247`),
   "Remove image" (`disabled={busy || !hasImage}`), and the role's error with `role="alert"`. Status line
   `role="status"`. No sections → `noRoles`. All buttons are `type="button"` (Button default), so nothing submits
   the form except Done.
5. **Container** `SeatSetArtDialog({api, set, onReload, onClose, onGone})`: `dir` state from `initialSetArtDir`;
   `imageUrl = useSeatSetImages(api, set)`; one `busy` flag plus an `inFlight` ref (one operation at a time).
   - Choose: `checkSeatSetImage` → on fail set the role error via `setArtErrorMessage(code, role, dir, px)` and stop
     (no request). On pass `api.putImage(set.id, role, dir, bytes)` → `setArtOutcome`: `saved` → `await onReload()`,
     status `savedStatus`; `reload` → `await onReload()`, role error = message; `gone` → `onGone()`; `error` → role
     error.
   - Remove: `api.deleteImage` → same outcome handling with `removedStatus`.
   - Clear the role's error and the status at the start of each action. Closing while busy is blocked (`dismissible`).
   - Refresh: `set` is the live object from `sets.items` (section passes it), so after `reload` the new
     `imageVersion` reaches `useSeatSetImages`, which re-syncs and fetches the new bytes (AC 2).
6. **Section**: Art button and `onArt`; `gone` = close + `sets.reload()`; status lines of the section unchanged.
7. **Copy** block; **Radios** extraction (verbatim move).
8. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (ui → lib and ui only; `useSeatSetImages` and the dialog never import `src/server/**`; ids live in lib), R3
(no config), R4 (only listed files), R5 (tests listed), R6/R7 untouched (server unchanged; the UI adds no tier check
because the page gate already hides the section, `MapItemsPage.tsx:25`). D36: all new copy in `src/ui/copy/mapItems.ts`.

**Estimated diff:** ~800 changed lines: product ~470 (ids 15, api 35, map-item-image 10, seat-set-art 75, hook 45,
Radios move ~10 net, dialog 210, section 40, copy 25, doc 1), tests ~330.

## Specialist input used
- Consult R1 (API client, `encodeURIComponent`, tests): **adopted**.
- R2 (cache hook; mount it in the dialog for the open set only): **adopted** (also answers its Open question 2).
- R3 (dialog sections per `setArtRoleUsed`, dirs per `setArtDirAllowed`, 1×/2× pixelated preview, size hint, Remove
  disabled without image, hidden file input): **adopted**, with one shared direction picker (`Radios`) instead of all
  directions at once, to keep the dialog compact (desk e/w at 2× is 64 × 192 px).
- R4 (upload flow, outcomes, busy, `role="alert"`): **adopted** via `setArtOutcome`.
- R5 (live set from `sets.items`, `key={set.id}`, reload after write): **adopted**.
- R6 (tests): **adopted**; for the gate the plan cites the existing `MapItemsView` / `canManageMapItems` tests instead
  of adding a duplicate.
- Finding 16 (`setImageId` / `parseSetImageId` in `item-art.ts`, `set:<id>|<role>|<dir>`): **adopted**.
- Finding 17 (check function): **adopted as option 2 without duplication**: `checkSeatSetImage` calls
  `seatSetImageFits` directly through the extracted `checkArtPng`; messages reuse `artErrorMessage` with
  `{...SET_ART_ITEM[role], directional: true}`.
- Finding 18 / risk (`Radios` extraction with identical markup): **adopted**.
- Open question 1: both `desk.single` and `chair.office` are directional with n/e/s/w (SIM-111 plan, `art.test.ts ›
  setArtDirAllowed`); a non-directional or NS-only item gets fewer dirs through `setArtDirAllowed`, handled generically.
- Open question 3: sections are skipped when `setArtRoleUsed` is false; a used role always has a key
  (`seatSetItemOk` validator), and a section with no allowed dirs is dropped (`noRoles` if none remain).

## Assumptions
- **Defaults applied (Ming may override in the approval round):**
  - **A1 Layout:** one direction picker for the whole dialog, Desk and Chair sections below it for that direction
    (mirrors the Appearance tab). Alternative: a grid of all four directions per role.
  - **A2 Immediate actions:** Choose uploads at once and Remove deletes at once (no staged Save), with a status line;
    the dialog's only footer button is Done. Alternative: stage and save like the Item editor (much more code).
  - **A3 Remove has no confirm step** (the map item Appearance tab has none either); the image can be uploaded again.
  - **A4 Art button** is always enabled, including for the default and hidden sets (SIM-111 Q9, Q10) and before the
    catalog loads (the dialog needs only the library, not the catalog).
- **SIM-111.3 reuse:** SIM-111.3 (planned in parallel, built after this ticket) will reuse `setImageId` /
  `parseSetImageId` from `src/lib/sprites/item-art.ts`, `seatSetsApi.getArtImage` from `src/ui/mapItems/seat-sets-api.ts`,
  and may reuse `setArtOf` / `setArtImageEntries` from `src/ui/mapItems/seat-set-art.ts`. Names and signatures above
  are the contract; if SIM-111.3's plan names them differently, the later ticket adapts to these.
- **Hotspots:** SIM-111.3 will also edit `src/lib/sprites/item-art.ts` (resolve/placed entries) and its test, after
  this ticket merges — expect a small rebase there. No other open ticket (GAME-034, GAME-035, SIM-121) touches
  `src/ui/mapItems/**`, `src/ui/copy/mapItems.ts` or `item-art.ts` as far as their scopes show.
- The `icon` name for the Art button must exist in `@/lib/icons` (`IconName`); the implementer picks an existing one
  (e.g. the one used for images elsewhere) or omits the icon.
- `seatSet()` in `src/ui/mapItems/test-items.ts` has no `art`; tests pass `art` through its `over` argument (no change
  to that file).

## Blocking questions
None. (A1-A4 under Assumptions have defaults applied.)

## Split proposal
The estimate (~470 product + ~330 test lines) is above the ~400 guide, but the work is one cycle: half is tests and
most code copies existing patterns. If Ming wants smaller PRs: S2a = ids + API client + `seat-set-art.ts` + tests
(~300 lines, no visible change), S2b = hook + `Radios` + dialog + section + copy (~500). Default: one PR for the
whole ticket (this plan).
