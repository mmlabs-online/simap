# GAME-015 consult: Characters page (frontend). Read-only, no files changed.

## Findings

**Templates**
- **Route:** `src/app/(app)/map-items/page.tsx` and `device-types/page.tsx` are 3-line server files returning `<XPage />` imported from `@/ui`. The barrel is `src/ui/index.ts` (line 37 exports `MapItemsPage`).
- **Guard:** `MapItemsPage` (`src/ui/mapItems/MapItemsPage.tsx`) reads `useSession()` and checks `canManageMapItems(tier)` (`atLeastTier(tier, "admin")`, in `map-items-state.ts`). Below Admin it renders the pure view with `access="forbidden"` (title plus `role="alert"` no-access text). It mounts no data hook, so no fetch happens. The data part is a separate `...Loaded` component, so hooks never run for non-Admins.
- **Nav:** `src/lib/nav.ts` has `NavId`, `NAV_ITEMS` (`minTier: "admin"`, `placement: "rail"`) and `navItemsFor`. Labels are in `shellCopy.nav` (`src/ui/copy/shell.ts:55-69`), which is `satisfies Record<NavId, string>`. Page titles are in `shellCopy.pages` (line 107+). Tests that list ids or hrefs exactly: `src/lib/nav.test.ts` (the "rail items keep seatMGT order" list, plus a per-id tier test) and `src/ui/AppShellView.test.tsx:156-171` (admin href list, "11 links").
- **Icons:** `Icon` accepts only names in `src/lib/icons.ts`, which is alphabetical and feeds the Google Fonts subset. `palette` already exists. There is no `arrow_upward`, `arrow_downward`, `visibility` or `visibility_off`.
- **Data layer:**
  - `createSeatSetsApi(apiFetch)` is a thin wrapper over `apiCall` (`map-items-api.ts:27`). It resolves to `{ok:true,value}` or `{ok:false,code}` and never throws. It maps `ApiAccessError` to a code, reads `error.code` from the body, and returns `internal` on parse failure.
  - `useApiFetch()` comes from `../auth/api-fetch-context`. `useList(load)` (`src/ui/groups/useList.ts`) gives `{status: loading|error|ready, items, errorCode, reload}`. It guards against a stale response with a counter and a mounted flag.
  - The page pattern is a pure `*View` taking props, plus a container with `useState`. Example: `SeatSetsSectionView`/`SeatSetsSection` with `busyId`, `rowError`, `status`.
  - Mutations are not optimistic. They set `busyId`, await the result, run it through `settleSeatSet(result)` (`not_found` counts as done), show `rowError` or a `role="status"` line, then call `void sets.reload()`.
  - Seat-set rows use `Button variant="tonal" size="sm"`, `Pill`, `Card`, `ul role="list" divide-y`, and `text-danger` with `role="alert"` for errors. Create and rename use `EntityFormDialog` (`DialogField`, `DialogSelect`). Copy is in `src/ui/copy/mapItems.ts`.
- **GAME-014 API** (`src/lib/character-options/types.ts`):
  - `GET /api/character-options` returns `CharacterOptionsDto {colours: Record<kind, ColourDto[]>, hairStyles: HairStyleDto[]}`. Arrays are in display order and include hidden rows. `ColourDto` has `id`, `kind`, `builtinKey`, `name`, `hex`, `tones {light, mid, dark}` and `hidden`. `HairStyleDto` has `id`, `styleKey`, `name`, `hidden`. Neither exposes `sort`.
  - POST `/colours` takes `{kind, name, hex}` and returns 201 `ColourDto`.
  - PATCH `/colours/[id]` and `/hair-styles/[id]` take a non-empty `{name?, hidden?}`. There is no hex edit (A1).
  - PUT `/colours/order` takes `{kind, ids}` and returns `{colours}`. PUT `/hair-styles/order` takes `{ids}` and returns `{hairStyles}`. `ids` must be the full list, hidden included. Any mismatch is 422 `invalid_order`.
  - Shared limits are `CHARACTER_OPTION_LIMITS` (name 40, perList 100). Validators are `normaliseHex` and `validateColourCreate` in `src/lib/validate/character-options.ts`. Tones come from `colourTones` in `@/lib/character-options/tones`, which GAME-014's plan says GAME-015 must use rather than copy the formula.
  - Error copy for the 5 codes is already in `src/ui/copy/api.ts`. `apiErrorMessage(code)` already returns "At least one option in this list must stay visible." for `last_option`, and the other four codes are covered the same way.
- **Preview code:**
  - `previewOps` and `LookPreview` (`src/ui/portal/`) take a `PixelLook`, which is indices into the fixed SKIN/HAIR/SHIRT ramps. That cannot express a free hex or the pants colour.
  - The pipeline underneath is hex-friendly. `resolveCharacter(look: CharacterLook, pose, manifest)` takes `CharacterLook {skin: hex, hair: hex, style: number, top: {item: null, colour: hex} | null, pants: {item: null, colour: hex} | null, ...}`. It tints per slot (`body` and `head` get skin, `hair` gets hair, `top` and `pants` get their colours). The `pants` slot draws only when `look.pants` is non-null, and `fromAvatarLook` sets pants to null.
  - `boxOf` is private in `pixel-look-preview.ts`. `headOpsOf(manifest, CharacterLook)` is exported. `tintedFrame(atlas, key, hex)` remaps with `rampFor` and caches by `key|hex` (LRU 512).
  - Hair styles 4 to 7 have atlas frames (32 `avatar.hair.[4-7]` keys in `public/sprites/office.json`). `hairCandidates` uses `avatar.hair.${look.style}`.
  - `useAtlas()` (`../roomlayout/useAtlas`) returns `{atlas, failed}`. Components draw into a `<canvas>` in `useEffect`. A placeholder box shows while the atlas is null.
- **Tests:** vitest is `environment: "node"` with no jsdom. Component tests use `renderToStaticMarkup` from `react-dom/server`, with pure View components and props. Examples: `MapItemsView.test.tsx`, `LookStage.test.tsx` (a fake atlas with a hand-built manifest and `image: {} as HTMLImageElement`) and `AppShellView.test.tsx`. State and API logic is tested as plain `*.test.ts` (`seat-sets-state.test.ts`, `seat-sets-api.test.ts`). Canvas drawing and effects are not run. Tests assert on the placeholder or `<canvas ... width height>` markup and on pure op-computation functions.

## Recommendations

1. **Structure (AC 1, AC 4)**
   - Add `src/app/(app)/characters/page.tsx` (3 lines, `<CharactersPage />` from `@/ui`) and export `CharactersPage` from `src/ui/index.ts`.
   - Under `src/ui/characters/`:
     - `CharactersPage.tsx`: tier guard plus `CharactersLoaded`, same split as `MapItemsPage`.
     - `CharactersView.tsx`: pure view with access, loading, error and ready states.
     - `ColourSection.tsx`, `HairStyleSection.tsx`.
     - `OptionRow.tsx`.
     - `ColourAddForm.tsx`.
     - `CharacterPreview.tsx`.
     - `characters-api.ts`.
     - `characters-state.ts`.
   - Guard: `canManageCharacters(tier)` can reuse `canManageMapItems`'s logic, or you can generalise to a shared admin check. Do not import across features if a tiny local function is cleaner. A non-Admin who deep-links sees the no-access alert and no fetch happens.
   - Nav: add `"characters"` to `NavId`, and add `{id: "characters", href: "/characters", icon: "palette", minTier: "admin", placement: "rail"}` after `mapItems`. Add `nav.characters: "Characters"` and `pages.characters` to `shellCopy`.
   - Update `nav.test.ts` (new admin-only test and the rail order list) and `AppShellView.test.tsx` (hrefs list and "11 links" to 12).
   - R1: `src/app/(app)/characters/page.tsx` imports only `@/ui`. UI imports `@/lib/character-options/*` and `@/lib/validate/character-options` only (lib). It must never import `src/server`.
   - Copy: new `src/ui/copy/characters.ts` (D36). Reuse `groupsCopy.retry` and `apiErrorMessage`.

2. **Data fetching**
   - `createCharactersApi(fetcher)` reuses `apiCall`. Methods: `load`, `createColour`, `patchColour(id, body)`, `patchHairStyle(id, body)`, `reorderColours(kind, ids)` and `reorderHairStyles(ids)`.
   - `load` reads the whole `CharacterOptionsDto` once. Adapt `useList`, or write `useOptions`, because `useList` is typed for `T[]` and the GET returns an object. Simplest is a copy of the same counter and mounted pattern holding `CharacterOptionsDto | null`. Alternatively `useList` over a one-element array is hacky and not recommended.
   - Use refetch, not optimistic update. This is the repo pattern, and the server is the sole judge of `last_option`, name uniqueness and the cap. Hide and show are one round trip and rare.
   - Settle each write with a `settleOption(result)` that returns `done` or `{error message}`. On done, reload and show a `role="status"` message. On `last_option` or `invalid_order`, also reload so the list matches the server.
   - Have the PATCH and PUT responses update the local list where cheap. Reorder returns the new kind list and could replace it without a reload, but a reload is simpler and consistent. Keep a single in-flight lock (`busyId` or `busyKey`) so two clicks cannot race. This also keeps reorder sends serial and avoids a stale `ids` set.
   - R7: `apiFetch` re-sends once on 401 or 403, so every write here is guarded server-side and idempotent enough (PUT order, PATCH hidden). No client change is needed.

3. **Reorder UX: use Up and Down buttons, not drag**
   - There is no drag library in the stack. Buttons are keyboard and screen-reader complete, and they avoid adding a dependency (the stack must not change without Ming).
   - Each row gets "Move up" and "Move down" tonal icon buttons with per-row `aria-label`s such as `Move "Skin 2" up`. The first row's Up button and the last row's Down button use the `aria-disabled` plus visible-reason pattern or `disabled`.
   - A pure `moveId(ids, id, delta): string[] | null` in `characters-state.ts` swaps neighbours and returns null at the ends. Send `ids` as the FULL kind list, hidden rows included (`order` must equal the set exactly). Take ids from the loaded DTO array, never from a filtered view.
   - Move focus back to the moved row's button after the reload, otherwise focus is lost when the list is re-rendered. Use stable `key={id}` and a ref or `data-` id to refocus.
   - Announce the result in the `role="status"` region, for example "Skin 2 moved to position 1 of 4".
   - Needed icons: add `arrow_upward`, `arrow_downward` to `icons.ts` (alphabetical). Text buttons ("Up" and "Down") are an acceptable fallback.

4. **Rows and add form**
   - A row shows a swatch (a decorative `aria-hidden` span with `style.backgroundColor = hex`, plus the hex as text, because colour alone must not carry meaning), name, a "Hidden" `Pill`, Rename, Hide or Show, and Up and Down.
   - Rename uses an inline field or `EntityFormDialog`, and sends only `{name}` when it changed (`submitPlan` pattern with a noop case).
   - Hide and show use `hiddenToggle`. Do NOT pre-disable the last visible Hide button as authoritative. You may add a client hint when the list has one visible row. The server is the judge, and the AC wants the refusal displayed. Keep the button enabled so the refusal shows (or disabled with a visible reason; pick one and test it).
   - The add colour form (per kind) has a name field and a colour input. Use `<input type="color">` plus a text `#rrggbb` field, both validated with `normaliseHex` and `text(name, 40)` from lib before submit. `type="color"` always yields lowercase `#rrggbb`. Show field errors with `aria-describedby`, as in `SeatSetDialog`.
   - The hex is not editable after creation (A1). Say so in the copy.
   - Show the count against the cap of 100, and surface `option_limit` from the server.
   - Hair styles have no add form (not uploaded) and no uniqueness. Their rows get Rename, Hide or Show and reorder only.
   - Clean UI kit only (`Card`, `Button`, `Pill`, `FilledInput`, `TabBar` or section headings): no pixel styling or pixel fonts. Use `TabBar` or four stacked `section`s for skin, hair, shirt, pants and shoes. Stacked sections with `aria-labelledby` are simpler to test and read.

5. **Live preview (AC 2)**
   - Add to `pixel-look-preview.ts` an exported `previewOpsOfLook(manifest, look: CharacterLook, view)` that reuses `viewPose`, `resolveCharacter` and `boxOf`. This is about 6 lines and makes `previewOps` a thin wrapper, so there is no second source of truth.
   - Build the sample `CharacterLook` in a pure function `sampleLook(selection)` in `characters-state.ts`. Skin, hair, `style` (from `HairStyleDto.styleKey`), `top: {item: null, colour: shirtHex}` and `pants: {item: null, colour: pantsHex}`. Check that `avatar.pants.*` frames exist, since `resolveCharacter` reports `missing` for pants and `previewOps` then returns null. If missing, the preview shows only the placeholder. Verify against `public/sprites/office.json` before choosing pants behaviour.
   - Selection is a page-local `{skin, hair, shirt, pants, style}` state, defaulting to the first visible option of each list and following the clicked or selected row. Clicking a swatch row ("Preview") or focusing a row sets that part of the sample. While adding a colour, the draft hex in the form drives that part of the preview live, which gives "Changes persist and show in the preview" for new colours as well as existing ones.
   - Render with `LookPreview`-style canvas. Make a `CharacterPreview` that mirrors `LookPreview` but takes a `CharacterLook`, or generalise `LookPreview`'s `look` prop to a union. Generalising risks touching GAME-008 and the portal, so prefer a sibling component sharing `tintedFrame` and the draw loop. Use the front and back views at 1x and 2x like POR-06, with an `aria-label` in copy.
   - Show the three tones as three small swatches from `ColourDto.tones` (API) or `colourTones(hexDraft)` (client, for the draft before save). Show hex text next to each.
   - Hidden options must remain selectable for preview. Hidden is a member-picker concern only.
   - Performance: `tintedFrame` caches by `key|hex`, so dragging the colour input fills the LRU cache (cap 512). Acceptable, but prefer committing the draft on `change` or after a short debounce rather than every `input` event.
   - Check the atlas: use `useAtlas()` and show the placeholder (`aria-busy`) while null or failed, with a short note on failure.

6. **Errors**
   - Row-level `rowError` in a `role="alert"` paragraph beneath the section (as in `SeatSetsSection`). The text is `apiErrorMessage(code)`: `last_option` gives the "At least one option..." line, `option_name_taken` and `invalid_option` are shown at the add or rename form, `option_limit` at the add form, and `invalid_order` triggers a reload plus its message.
   - For `last_option` specifically, name the list, for example in `characters.ts` a `lastOption(listLabel)` that wraps the API text ("Skin: at least one option must stay visible"), and put the alert next to the row that was clicked rather than only at page level. Keep `apiErrorMessage` as the fallback for unknown codes.
   - Initial load failure uses the Card with `role="alert"` plus a Retry button, as in `SeatSetsSectionView`. Do not show a successful status after a refused write.

7. **Tests (R5)**
   - Pure `characters-state.test.ts`: `moveId` (ends, middle, unknown id), `sampleLook`, `canManageCharacters(tier)` (user, manager, admin, null), the `submitPlan` equivalent for rename and add (invalid name, bad hex, noop, trimmed), `settleOption` (`done`, `not_found` as done, `last_option` message), the hide and show body builder, and `visibleCount`.
   - `characters-api.test.ts`: as `seat-sets-api.test.ts`, with a fake fetcher checking the method, path, JSON body and error code parsing.
   - View tests with `renderToStaticMarkup` (`CharactersView.test.tsx`): forbidden shows the alert and no sections or Add buttons, loading is `aria-busy`, error has a Retry, ready shows four colour sections plus Hair styles, hidden rows show a Hidden pill, the first Up and last Down buttons are disabled, no Add control on hair styles, and `rowError` renders in `role="alert"`.
   - `nav.test.ts` and `AppShellView.test.tsx` updates (see 1).
   - `previewOpsOfLook` test in `pixel-look-preview.test.ts` with a small hand-made manifest (as `LookStage.test.tsx` does): tints equal the supplied hexes, pants present when set, a different `style` selects `avatar.hair.<n>` frames, null when a frame is missing.
   - `CharacterPreview` markup test with a fake atlas (placeholder when `atlas` is null, `<canvas>` and `aria-label` otherwise). Canvas drawing and focus restoration are not testable here. List them under manual checks.
   - Manual: as an Admin, add, rename, hide, show and move; try hiding the last visible option; check the preview after each; check a User and a Manager see no nav entry and get the no-access page at `/characters`.
   - Checks to run: `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build`.

## Risks
- **Last-option hint vs server.** If the client disables Hide on the last visible row it could hide the AC "last_option refusal is shown clearly". Keep the server as the only authority and still handle the 409 (concurrent Admins).
- **Reorder staleness.** `ids` must be exactly the server's set. A second Admin adding a colour causes 422 `invalid_order`. Handle it with reload plus the message; do not retry silently.
- **Preview pants.** If `avatar.pants.*` frames are missing for some poses, `resolveCharacter` reports `missing` and `previewOps` returns null, so the whole preview would blank. Decide whether the preview should tolerate missing frames (use `ops` anyway) or fall back to the placeholder; check the manifest first.
- **Touching shared preview code.** Editing `LookPreview` or `previewOps` could break GAME-008 and the portal tests. Add new functions rather than changing signatures.
- **Existing exact-list tests** (`nav.test.ts` order list, `AppShellView.test.tsx` hrefs and count) will fail until updated. Missing icons cause a typecheck failure if `arrow_*` names are used without adding them.
- **Colour only meaning.** Swatches must come with hex text and names (D98 style: status never by colour alone).
- **Mobile layout.** Four lists plus a preview on a narrow screen. Put the preview in a sticky or top card on wide screens and an in-flow card on narrow ones.
- **Tint-cache growth** while dragging the native colour picker.

## Open questions
1. Where should the preview live: one sticky preview card driven by the last-selected option of each part, or a preview inside each colour section? Recommendation: one shared card.
2. Do you want Hide to be client-disabled when it would hit `last_option`, or enabled with the server refusal? Recommendation: enabled, with the server refusal shown (matches AC 3).
3. How should the preview treat pants if the atlas has no pants frames: skip the layer or show the placeholder? Needs a manifest check.
4. May `ICON_NAMES` gain `arrow_upward`, `arrow_downward` (and optionally `visibility`, `visibility_off`)? Otherwise use text buttons.
5. Name display for hair styles: show the `styleKey` thumbnail (a tiny head from `headOpsOf`, as in `PixelHead`) next to each style name, or only the name? A thumbnail helps Admins identify built-in styles, since renamed styles lose their identity. Recommendation: draw a small head per style using the current sample skin and hair colour.

Key files: `/home/user/simap/work/tickets/GAME-015/ticket.md`, `/home/user/simap/src/ui/mapItems/MapItemsPage.tsx`, `/home/user/simap/src/ui/mapItems/SeatSetsSection.tsx`, `/home/user/simap/src/ui/mapItems/seat-sets-api.ts`, `/home/user/simap/src/ui/mapItems/seat-sets-state.ts`, `/home/user/simap/src/ui/groups/useList.ts`, `/home/user/simap/src/lib/nav.ts`, `/home/user/simap/src/ui/copy/shell.ts`, `/home/user/simap/src/lib/icons.ts`, `/home/user/simap/src/ui/portal/pixel-look-preview.ts`, `/home/user/simap/src/ui/portal/LookPreview.tsx`, `/home/user/simap/src/ui/checkin/PixelHead.tsx`, `/home/user/simap/src/lib/sprites/character.ts`, `/home/user/simap/src/ui/roomlayout/paint.ts`, `/home/user/simap/src/lib/character-options/types.ts`, `/home/user/simap/src/lib/character-options/tones.ts`, `/home/user/simap/src/ui/AppShellView.test.tsx`, `/home/user/simap/src/lib/nav.test.ts`.
