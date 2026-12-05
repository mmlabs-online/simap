# Consult: ux-architect (GAME-015, 2026-12-04)

## Findings

Repo facts I checked, and what they imply:

- **Nav.** `/home/user/simap/src/lib/nav.ts` holds the Admin entries: `NavId`, `NAV_ITEMS`, `minTier: "admin"`, `placement: "rail"`, e.g. `deviceTypes` and `mapItems`. GAME-015 adds a `characters` id with href `/characters` and an icon from `IconName`. `src/lib/nav.test.ts` needs a case for it. Pages sit at `src/app/(app)/<route>/page.tsx` as thin wrappers (`<MapItemsPage />` from `@/ui`).
- **Closest pattern: `src/ui/mapItems/SeatSetsSection.tsx`.** It has:
  - A pure `…SectionView` (data and handlers as props) plus a stateful wrapper using `useList(api.list)`, which returns a `ListState`.
  - A header with h2, intro text and an "add" Button.
  - A `Card` containing `ul.divide-y` rows.
  - A `Pill` for "Hidden".
  - Tonal `sm` Buttons with per-row `aria-label`s.
  - A per-row `busyId`, a `role="alert"` row error, a `role="status"` line, and a skeleton and error+Retry card.
  - Copy from `mapItemsCopy.seatSets`, with the shared `apiErrorMessage` and `groupsCopy.retry`.
  - A settle helper in a `*-state.ts` file that maps an API result to `{kind:"error", message}`.
  - Reuse all of this. Do not invent new chrome.
- **Closest preview pattern: the POR-06 stage.** `src/ui/portal/LookStage.tsx` and `LookPreview` take an `Atlas` and a `PixelLook` (index form) and draw via `previewOps`. The Front/Back toggle uses `FilterChips`. The stage has a dotted background, a 4x figure and small 1x and 2x copies, and `atlasFailed` falls back to a text line.
- **Preview constraint.** `PixelLook` is index-based (skin, hair, style and shirt are indexes into the built-in ramps). `lookFromChoice`, `fromAvatarLook` and `resolveCharacter` accept tints. The preview needs a path that takes arbitrary hex tints, not indexes (pants and shoes colour is new). That is likely a new small adapter over `CharacterLook`. `headOpsOf(manifest, look: CharacterLook)` already takes a `CharacterLook`, so the adapter should target that.
- **Tone derivation exists.** `rampFor(hex)` in `src/lib/sprites/palette.ts` returns [light, mid, dark] by multiplying the index greys into the colour. It is pure `lib` code, so the UI can call it directly for the "derived tones" display. Use it and do not duplicate it.
- **Hex handling.** `normaliseHex` (in `src/lib/validate/character-options.ts`) trims, lowercases and requires `#rrggbb`. The client should mirror this. The name limit is 40 characters (`CHARACTER_OPTION_LIMITS.name`). A bad name or hex returns 422 `invalid_option`. A PATCH needs `name` and/or `hidden`, and an empty body is 400.
- **Spec constraints.**
  - VIS-06 says clean UI kit (D52, D139). Pixel styling is allowed only in the preview, which is already the POR-06 pattern.
  - The server never deletes; options are only hidden.
  - OQ-97 default (D143): free `#rrggbb`, light and dark tones derived, live preview on a sample character, no contrast rule.
  - OQ-100: seeded options start visible.

## Recommendations

**1. Information architecture** (AC: Admin only, uses the clean UI kit)
- Route `/characters`, Admin-only nav entry (copy "Characters"). The page is not a tabbed view.
- Page h1 "Characters" with a one-line intro. Below it, two h2 sections:
  - "Colours" holds four sub-sections with h3s: Skin, Hair, Shirt, Pants and shoes. Each is a `Card` with its own list and its own "Add colour" button.
  - "Hair styles" is one `Card` list with no add button and a short note ("Built-in styles. You can rename, hide, show and reorder them.").
- Leave a documented slot for "Items" (GAME-019). Do not render a placeholder heading now.
- Desktop layout is two columns:
  - Left, lists, in a single column of sections.
  - Right, a sticky preview card.
- Mobile layout is one column, with the preview first in flow and sticky at the top only if it stays compact. Safer: not sticky on mobile, and put the preview directly under the h1.
- Non-Admin access: follow how `/map-items` and `/device-types` guard the page (UX only; the API enforces).

**2. Row anatomy** (left to right)
- Drag-free reorder control, then the swatch, then the name with a "Hidden" `Pill`, then actions.
- **Swatch:**
  - 32 px square, `rounded-md`, with a `border-divider` ring so light colours stay visible.
  - Show the three derived tones as a small 3-segment strip: the main swatch plus three 8 px chips, or one swatch split into thirds.
  - The hex goes in `text-caption`, monospace, next to the name or below it.
  - A swatch is decorative. Colour is never the only identifier: the name and hex are always text.
- **Name:** `text-label font-medium`, `break-words`, with the hex in caption under it.
- **Hidden:** a `Pill` "Hidden" plus muted row text (opacity 0.7 only on the swatch and name, not the actions). Never rely on dimming alone (D98: status is never colour-only).
- **Actions:** tonal `sm` buttons, "Rename" (inline edit, see below) and "Hide" / "Show", plus Move up and Move down.
- **Hair-style rows:**
  - Show a small front-facing head preview thumbnail in place of the swatch, rendered with the same renderer as the preview at scale 1 on the default sample look.
  - Fall back to the name alone if the atlas fails.

**3. Rename**
- Use an inline edit, not a dialog. Clicking "Rename" turns the name into a text input (maxLength 40) with Save and Cancel. Enter saves and Escape cancels. Focus returns to the Rename button after.
- Do client validation: trim, non-empty, at most 40 characters.
- On 409 `option_name_taken`, show an inline field error: "Another colour in this list already uses that name."

**4. Add-colour flow** (OQ-97)
- Per-list "Add colour" opens an inline form row at the end of that list. A modal is not needed because the form is short. If the kit's dialog is the house style for creation (SeatSetDialog), either is acceptable, but inline keeps the preview visible, which matters here.
- Fields:
  - Name, a text input, max 40, with a live counter only near the limit.
  - Colour, a native `<input type="color">` paired with a text field for the hex. Both stay in sync.
- The native picker alone is not enough: it gives no keyboard-typed value on some browsers and cannot show an invalid state. The hex text field alone is unfriendly. Do both.
- The text field accepts `#rrggbb` with or without the leading `#`. Normalise as the server does (trim, lowercase, add `#`). Show an inline error for anything else: "Enter a colour like #a1b2c3."
- The native picker's value is always valid. Seed it from the text field when valid, else keep the last valid value.
- Derived tones: show the three tones from `rampFor(hex)` as labelled chips ("Light", "Mid", "Dark", each with its hex) next to the input.
- The preview card updates live to show the draft colour on the sample character, in the layer for the list being edited. This is the draft shown with a "Preview" label until saved. Cancel restores the saved look.
- No contrast rule (OQ-97). Add a caption: "The colour is shaded into three tones, so very light or very dark colours may look flat."
- Submit "Add colour". Disable it while saving or while the name or hex is invalid.
- On success, the new row appears at the end of the list, as visible. Show a status line "Added <name>." and move focus to the new row's heading or Add button.
- Because there is no recolour after create (GAME-014), the edit surface for an existing row deliberately has no colour control. State this in a caption: "A colour cannot be changed after it is added. Add a new one instead." That avoids Admins hunting for it.
- At 100 options (409 `option_limit`): disable Add and show an inline note "This list has reached its limit of 100 colours. Hide colours you do not need; they still count." Hidden rows count toward the 100 and nothing is deleted. Say that explicitly.

**5. Reorder** (a full-list PUT)
- Use Move up / Move down buttons, not drag and drop. Reasons: keyboard and screen-reader accessible by default, no drag library, matches the kit, and a full-list PUT maps to "compute a new order, send it".
- Optional pointer drag can come later as follow-up; do not put it in this ticket.
- Each button has an accessible name with the row name and position: "Move Teal up" and "Move Teal down". The first row's Up and the last row's Down are disabled via `aria-disabled` with `aria-describedby` for the reason, or simply `disabled`.
- Include hidden rows in the order. The PUT must send the full list including hidden ids, or it will be refused (`invalid_order`). Confirm the exact body in `validateColourOrder`.
- After a move:
  - Keep focus on the same moved button, or its counterpart when the button becomes disabled at an edge.
  - Announce in the `role="status"` region: "Moved Teal up. Position 2 of 8."
- Optimistic vs not: apply the new order locally, send the PUT, and revert and show the error on failure. A simpler, safer alternative: disable the list's reorder buttons while the PUT is in flight (per-list `busy`) and reload on success. Prefer this simpler one. It avoids stale-order races (a second move before the first PUT returns) and follows the `busyId` pattern.
- A stale order (another Admin changed the list) can return `invalid_order`. On any failure, reload the list and show "The list changed. It has been reloaded; try again."

**6. Hidden rows** (GET returns them flagged)
- Show hidden rows inline in their place in the order, with a "Hidden" Pill and the "Show" action. Do not move them to a separate "hidden" group, because order is shared and reorder requires the full list.
- Add one per-page toggle "Show hidden options" only if lists are long. Default to showing everything: an Admin has to be able to find and re-show options, and the lists are capped at 100. Skip the toggle in this ticket. Note as a follow-up if lists become unwieldy.
- Also show a per-list count in the header: "6 visible, 2 hidden".
- Hidden options still draw on maps for members who already wear them. Put this as a one-line hint in the page intro or the Hide button's tooltip text: "Hidden options are no longer offered to members. Members who already wear one keep it."
- No confirm dialog for Hide (it is reversible). Show a status line instead.

**7. Hide of the last visible option** (409 `last_option`) (AC: refusal is shown clearly)
- Do not rely on the server alone. Compute client-side whether a row is the last visible one in its list. If it is, the Hide button stays enabled but uses `aria-disabled="true"` with `aria-describedby` pointing at a visible reason, exactly as `SeatSetsSection` does for the default set: "Keep at least one visible colour. Show another colour before hiding this one."
- The server remains the authority. If another Admin changed things and the API returns 409 `last_option`, show the same sentence as a `role="alert"` row error next to the list and reload the list.
- Apply the same for Hair styles with "style" wording.
- Hint: the copy should name the list. For example "Keep at least one visible skin colour." works better than a generic sentence.

**8. Sample-character preview**
- Placement: a card titled "Preview", right column on wide screens, placed above the lists on narrow ones. Reuse the `LookStage` visual (dotted stage, 4x figure, 1x and 2x copies, Front/Back chips). Do not fork it; extract or parameterise it if it only accepts `PixelLook`. The Characters preview needs `CharacterLook` with hex tints.
- What drives it. One "selection" per list: the colour the Admin last interacted with in that list.
  - Clicking a row (a "Preview this colour" action, or the swatch as a button) sets that list's preview colour.
  - Adding a colour previews the draft.
  - A "Hair styles" row selection sets the preview style.
  - Hovering is not enough: it is not keyboard accessible and not touch friendly. So use an explicit select.
- Make the selected row visible: a check icon plus a `ring-2` border, and `aria-pressed="true"` on the swatch button. Avoid colour alone.
- Defaults for the other layers, in this order:
  1. The first visible option of each list (the order the members see).
  2. If none is selected for a list, use the first visible. A list always has at least one visible option (`last_option`), so this always exists.
  3. Default hair style: the first visible style.
- A hidden option may be selected for preview: allow it. That lets an Admin see what they are about to show. Label the preview caption with "(hidden)".
- Persistence: preview selection is local UI state only, not stored.
- Honest caption: "Preview only. Maps and profiles use the same colours." Remove any claim about pants and shoes until the renderer really draws them (check that the layered renderer has pants-and-shoes recolour; VIS-01 says so but this ticket depends on the art being present).
- If a sprite frame is missing (`previewOps` returns null) or the atlas fails, show the same text fallback as `LookStage` ("Preview unavailable") and keep the lists fully usable. The management page must not depend on the preview.
- AC "Changes persist and show in the preview": after add, rename, hide or reorder, the list reloads from the server and the preview is derived from the reloaded data. Hiding the selected option moves the preview selection to the first visible option.

**9. Loading, empty and error states**
- Loading: the same pulsing `Card` skeleton as `SeatSetsSection`, `aria-busy`, per list.
- Load error: `role="alert"` with `apiErrorMessage(code)` and a Retry button (`groupsCopy.retry`). A failure in one list does not block the others, so use one `useList` per list or per kind. Colours come as one endpoint filtered by kind (check the GAME-014 client), so prefer one fetch for all colours and one for hair styles, with a single error state per fetch.
- Empty list: should not occur (the seed gives rows and `last_option` keeps one visible), but handle it: "No colours yet. Add one." with the Add button.
- Per-row errors: a `role="alert"` line under the section (same as seat sets).
- Map API codes in the settle helper:
  - 409 `last_option`: the sentence above.
  - 409 `option_name_taken`: "Another {kind} already uses that name."
  - 409 `option_limit`: "This list is full (100 options)."
  - 422 `invalid_option`: "Check the name (1 to 40 characters) and colour."
  - Anything else: `apiErrorMessage`.
- Per R7 the 401 and 403 codes are handled by the shared `apiFetch` and `apiErrorMessage`; do not special-case them.

**10. Copy for `src/ui/copy/characters.ts`** (English, one exported `charactersCopy` object, functions for interpolation, like `mapItemsCopy`)

- `nav`: "Characters"
- `title`: "Characters"
- `intro`: "Choose the colours and hair styles members can pick for their pixel character. Hiding an option removes it from the picker; members who already wear it keep it."
- `loading`: "Loading characters"
- `retry`: reuse `groupsCopy.retry`
- `preview`: `heading` "Preview", `stageLabel` "Sample character", `caption` "Preview only. Nothing is saved to a member.", `unavailable` "Preview unavailable.", `views` { front: "Front", back: "Back" }, `viewToggleLabel` "Preview view", `hiddenNote` "(hidden)", `selected` (name) => `Previewing ${name}`
- `colours`: `heading` "Colours", `intro` "Each colour is shaded into light, mid and dark tones."
- `kinds`: skin "Skin", hair "Hair", shirt "Shirt", pants "Pants and shoes"
- `kindsLower` for sentences (skin, hair, shirt, pants and shoes colour)
- `counts`: (visible, hidden) => `${visible} visible, ${hidden} hidden`
- `hairStyles`: `heading` "Hair styles", `intro` "Built-in styles. You can rename, hide, show and reorder them."
- `row`: `hidden` "Hidden", `rename` "Rename", `renameLabel` (n) => `Rename ${n}`, `hide` "Hide", `show` "Show", `hideLabel` (n) => `Hide ${n}`, `showLabel` (n) => `Show ${n}`, `moveUp` (n) => `Move ${n} up`, `moveDown` (n) => `Move ${n} down`, `previewLabel` (n) => `Preview ${n}`, `save` "Save", `cancel` "Cancel", `nameLabel` "Name", `tones` { light: "Light", mid: "Mid", dark: "Dark" }
- `add`: `button` "Add colour", `title` (kind) => `Add ${kind} colour`, `nameLabel` "Name", `hexLabel` "Colour", `pickerLabel` "Pick a colour", `hexHint` "Format #rrggbb", `hexError` "Enter a colour like #a1b2c3.", `nameError` "Enter a name of 1 to 40 characters.", `tonesLabel` "Derived tones", `flatNote` "Very light or very dark colours may look flat.", `submit` "Add colour", `fixed` "A colour cannot be changed after it is added. Add a new one instead."
- `status`: added, renamed, hidden, shown, moved (name, direction, position, total), each a function with the name. Keep wording plain, e.g. "Hidden Teal."
- `errors`: `lastOption` (kindLower) => `Keep at least one visible ${kindLower}. Show another before hiding this one.`, `lastStyle` "Keep at least one visible hair style. Show another before hiding this one.", `nameTaken` (kindLower) => `Another ${kindLower} already uses that name.`, `limit` "This list is full (100 options). Hide the ones you do not need; hidden options still count.", `invalidOption` "Check the name (1 to 40 characters) and the colour.", `staleOrder` "The list changed. It has been reloaded; try again."
- Put the `last_option` sentence once as a function so both the client precheck and the server-refusal path show identical text.

**11. Testing hooks** (R5; test plan says "state reducers and view tests")
- Pure state module `characters-state.ts`: `canHide(list, id)` (last visible check), `moveOrder(list, id, dir)` returning the full-order array, `previewLook(selection, lists)` with defaults, `settleOption(result)` mapping codes to copy, `normaliseHexInput`. Test each.
- View tests: row with hidden Pill, last-visible Hide being `aria-disabled` with the reason text, Move buttons at the edges, inline rename error on `option_name_taken`, Add form hex validation and tones.

## Risks

- **Preview renderer gap.** The POR-06 preview takes an index-based `PixelLook`. Admin colours are arbitrary hex plus a pants-and-shoes layer. Unless GAME-012/013 already exposes a hex-tinted `CharacterLook` path with the new art, the preview needs new adapter code, and the "pixel-art for pants and shoes" art may not exist yet. Confirm early, and keep the preview a progressive extra (text fallback) so the page ships regardless.
- **Tone derivation fidelity.** `rampFor` multiplies fixed greys into the colour, so near-black colours produce nearly identical tones and near-white colours a washed-out dark. OQ-97 accepted no contrast rule, so show the tones honestly rather than correct them.
- **Reorder races.** A full-list PUT can overwrite another Admin's concurrent change or fail as `invalid_order`. Mitigated by disabling reorder while busy and reloading on any failure.
- **Hidden rows counting toward 100.** An Admin can hit `option_limit` with many hidden rows and cannot delete. State this in the limit message; do not hide it.
- **R6/R7.** Nothing special on the client, but confirm the page shows no data when the token's org differs (handled by the API). Do not infer admin tier from client state beyond UX hiding.
- **Layer rule (R1).** UI may import `lib` (`rampFor`, validators, types) but not `server`. `rampFor` and `normaliseHex` are in `lib`, so this is fine.
- **Colour-only meaning.** Swatches, hidden state and selection must each carry a text or icon cue (D98).

## Open questions

1. Does the sprite atlas and renderer already draw pants and shoes and take hex tints for all four layers? If not, should the preview show only the layers that render, and say so?
2. Does the colours endpoint return all four kinds in one list or one call per kind? This decides one `useList` vs four. I recommend one fetch.
3. Reorder PUT body: confirm it is the full id list for one kind and must include hidden ids (see `validateColourOrder` / `validateHairStyleOrder`).
4. Is the GAME-014 client (`character-options-api.ts` equivalent) in place under `src/ui/`, or does GAME-015 write it? I found only the server, route and validator files; no UI client yet.
5. Are Add and Rename best as inline forms (my recommendation, keeps the preview visible) or a dialog like `SeatSetDialog`, for consistency? Either satisfies the ACs.
6. Nav icon: needs a name from `IconName` in `src/lib/icons`; I did not check which exist (`face`, `palette` or `person` would suit).

Files referenced: /home/user/simap/work/tickets/GAME-015/ticket.md, /home/user/simap/src/lib/nav.ts, /home/user/simap/src/ui/mapItems/SeatSetsSection.tsx, /home/user/simap/src/ui/portal/PixelLookPicker.tsx, /home/user/simap/src/ui/portal/LookStage.tsx, /home/user/simap/src/ui/portal/pixel-look-preview.ts, /home/user/simap/src/lib/sprites/palette.ts, /home/user/simap/src/lib/validate/character-options.ts, /home/user/simap/docs/spec-v1.md (VIS-06 at line 1352, OQ-97 at line 1750).
