# Consult — frontend-developer (SIM-107)

Consult for SIM-107 (Seat sets section on /map-items). Read-only; files read but nothing changed.

## Findings
- **Page structure.** `src/ui/mapItems/MapItemsPage.tsx` is a client component. Below Admin it renders `MapItemsView access="forbidden"` (the no-access card) and mounts no data hook. For Admins, `MapItemsLoaded` builds `createMapItemsApi(apiFetch)` and uses `useList(api.list)`. It also opens the item editor, a native `<dialog>`, via local `Dialog` state. `MapItemsView.tsx` is pure (props only). It renders Header, then the stats Card, the pill TabBar, the search and the card grid. Seat sets can't sit inside `MapItemsList`, because that component is only mounted when items exist.
- **AC 1 resolves to "not at all".** The whole page is Admin-only (`canManageMapItems`), so non-Admins never see Map items controls. Hide the section for them with no extra work, and do not add a read-only variant. The spec says any member may read sets, but that is for the map, not this page.
- **Path mismatch.** The ticket names `src/ui/copy/map-items.ts`, but the real file is `src/ui/copy/mapItems.ts` (`mapItemsCopy`). The ticket's copy path is wrong, and the spec and R4 are unaffected. Put the new copy in a new `seatSets` block in `mapItems.ts`, or in a new file `src/ui/copy/seatSets.ts` (D36 says copy goes in `src/ui/copy/<feature>.ts`). `mapItems.ts` is already large, so I prefer the new file.
- **Reusable patterns.**
  - `map-items-api.ts` has `call()` / `errorOf()`, which return `{ok:false, code, rooms?}` and never throw. A `createSeatSetsApi(fetcher)` can reuse them. `call`/`errorOf` are not exported, so either export them to a shared file or duplicate them minimally. Prefer exporting and reusing.
  - `map-items-state.ts` has `mapItemErrorMessage(code, rooms)` and `settleMapItem`. `item_in_use` with a room count uses `mapItemsCopy.errors.inUse(rooms)`. Otherwise it falls back to `apiErrorMessage(code)`.
  - `apiErrorMessage` maps only known codes to fixed copy, with a generic fallback. The existing `item_in_use` text says "before changing its size", which is wrong for seat sets. The set message must say mode or desk, plus the room count.
  - The kit has `EntityFormDialog` (a native `<dialog>` with an `error` slot as `role=alert`, a submit and cancel footer, `submitting` and `dismissible` props). It also has `DialogField`, `DialogSelect`, `DialogCheckbox`, plus `Card`, `SectionCard`, `Chip` / `Pill`, `SegmentedFilter`, `Button`, `FilledInput` and `Icon`. All of this is clean UI kit (D52).
- **Server messages.** The ticket says "422 errors shown inline with the server message". The existing client reads only `error.code` and `error.rooms`, never a message string. The 422 codes for seat sets (name taken or invalid, missing desk or chair, hide default) are defined by SIM-106 and are unknown to me. `ApiErrorCode` and `apiCopy.errors` are `satisfies Record<ApiErrorCode,string>`, so a new code needs a new entry in `src/ui/copy/api.ts`, or the build fails.
- **Eligible items.** The list `GET /api/map-items` returns `MapItemDto` with `group`, `w`, `h`, `kind` and `hidden`. The desk select can be filtered client-side to `group === "desk" && w===2 && h===1`, and the chair select to `group === "chair"` (1x1). The server rule (SIM-106) is the same: group `desk` at 2x1, group `chair`. Put the filtering in a pure helper in `map-items-state.ts` or a new `seat-sets-state.ts`, with unit tests.
- **Hidden items.** `hidden` only reaches Admins, and a set can probably point at a hidden item. Decide whether to offer hidden items. I suggest offering them but marking them "(hidden)", and always including the currently selected item even if it no longer qualifies.

## Recommendations
1. **Files (stay within ticket scope).**
   - New `src/ui/mapItems/seat-sets-api.ts`: list, create, patch.
   - New `src/ui/mapItems/seat-sets-state.ts`: eligible-item filters, mode to visible-fields mapping, form to payload, error message, default check.
   - New `src/ui/mapItems/SeatSetsSection.tsx`: pure list plus buttons.
   - New `src/ui/mapItems/SeatSetDialog.tsx`: create/edit form on `EntityFormDialog`.
   - Edit `MapItemsPage.tsx`: load the sets and manage the dialog state.
   - Edit `MapItemsView.tsx`: render the section.
   - New copy file, plus new `ApiErrorCode` entries if needed.
   - Tests beside each file.
   - Types: `SeatSetDto` and its payload types live in `src/lib/seat-sets/types.ts`, which SIM-106 should create (R1, `@/lib`). Import them from there. Do not redefine them in `ui`.
2. **Placement.** Put "Seat sets" as a `Card`/`SectionCard` section with an `<h2>`, above or below the item grid. It is independent of the item group tabs and search, so keep it outside `role="tabpanel"`. Show it even when the item list is empty or errored, with its own loading, error and retry states (reuse `ListState`/`useList`). One failure should not hide the other.
3. **List rows (AC 1).** Show name, a mode label (Desk and chair / Desk only / Chair only), the desk item name, the chair item name ("—" when unused), a "Default" Chip on Standard, and a "Hidden" Chip. Actions: Edit and Hide/Show. Resolve item names from the already loaded map items by `builtinKey`, with the key as fallback. Do not request art images, since per-set art is SIM-111.
4. **Form (AC 2).**
   - Fields: name (`DialogField`, `maxLength=60`, trimmed, with a counter or a hint), mode (a radio group or `SegmentedFilter`), desk `DialogSelect`, chair `DialogSelect`.
   - **Hide a field the mode doesn't use.** Don't just disable it, and don't send its value.
   - When switching mode to one that hides a field, keep the hidden field's state in memory so switching back restores it. Send null or omit the unused field, per the SIM-106 payload.
   - Pre-select a sensible default (the Standard desk and chair) on create.
   - Require the used fields before submit. A required-but-empty field gets a client-side inline message, and the server 422 stays the source of truth.
   - In the edit form, show the in-use hint ("Mode and desk can't change while a seat uses this set") as static helper text only if the DTO carries a usage count. Otherwise rely on the 409.
5. **Errors (AC 3).** Pass `error` to `EntityFormDialog` (already `role=alert`). For 409 `item_in_use`, show a message with the room count, built like `errors.inUse(rooms)`, e.g. "N room(s) use this set. Change mode or desk only after removing its seats." For 422, show a message per code. Include the server message if SIM-106 returns one. The `errorOf` helper would need extending to return `message`. Ask SIM-106 to settle the shape of the error body, then reuse it. Errors from the list-row Hide/Show action are not in a dialog, so they need an inline `role="alert"` in the section.
6. **Default set (AC 4).** For the default set, render the Hide button disabled. The reason must be real text, not only a `title`. Use `aria-describedby` pointing at a visible caption ("Standard is the default set and can't be hidden"), or a visible muted line. Native `disabled` removes the button from the tab order, which hides the reason from keyboard users. Prefer `aria-disabled="true"` with a no-op click, or a visible caption, so it stays focusable. Check the existing `Button` for how it handles `disabled`, since I did not read `Button.tsx`.
7. **Accessibility (AC 5).** Native `<dialog>` focus handling comes from `EntityFormDialog`. Use `initialFocusRef` on the name field. Give each list row a readable accessible name ("Edit set Standard", "Hide set X"), put the list in `ul`/`li`, and announce Hide/Show results through `role="status"`. Keep 44 px targets via the kit. Show the "Hidden" state as text, not only colour or opacity.
8. **Hide/show.** A single PATCH with `{hidden}`, then reload the sets. Disable the button while the request is in flight, and treat `not_found` as done (as `settleMapItem` does).
9. **Tests (R5).** Add unit tests with `renderToStaticMarkup`, like `MapItemEditor.test.tsx` and `MapItemsView.test.tsx`. Cover:
   - Visible fields per mode.
   - Eligible-item filtering, including that the current value is kept.
   - Error rendering for 409 with and without a room count, and for 422.
   - The disabled Hide on the default set, with its reason.
   - The section hidden for forbidden access.
   - The payload builder, and the API helper with a mocked `fetcher`.
   Run `pnpm test`, `pnpm typecheck`, `pnpm check:layers` and `pnpm format:check`.
10. **Manual check.** Open a Standard room and confirm nothing changed.

## Risks
- **Dependency on SIM-106.** The exact DTO field names, the payload shape for unused desk or chair (null vs omitted), the 422 codes and whether error bodies carry a `message` are not fixed. Coding the UI against assumed names risks rework, so reconcile with SIM-106's plan before implementing. In particular, the `item_in_use` response must carry the room count (`rooms`), as in the map-items API.
- **Misleading `item_in_use` copy.** If the UI reuses `apiErrorMessage("item_in_use")`, users see the size-change message. Use set-specific copy.
- **New error codes break typecheck.** `apiCopy.errors` must cover every `ApiErrorCode`, so new codes need entries.
- **Hiding a set doesn't affect placed seats**, so no confirmation dialog is needed. A set that was hidden but is still referenced shows as Hidden in the list. Make sure hide is easy to undo.
- **Hidden catalog items**, as noted under Findings. Without handling, an edit form can show a blank select if the set's item is not in the eligible list.
- **Scope creep.** Palette (SIM-108), per-set art (SIM-111) and switching a placed seat's set are out of scope. Don't add art controls or thumbnails.

## Open questions
1. After SIM-106 is planned, what is the exact `SeatSetDto` (does it include a seat or room usage count and `isDefault`)?
2. Which 422 codes does SIM-106 return, and does the body carry a human message? (The ticket says "server message", but the current client reads only codes.)
3. Should hidden catalog items be offered in the desk and chair selects (my suggestion: yes, labelled, and always include the current value)?
4. Should the section sit above or below the item grid? I suggest above the stats bar's grid, in its own Card, since it is a separate concern from the item tabs. This is a UX choice, so Ming or the UX consult can confirm it.
5. Confirm that the ticket's `src/ui/copy/map-items.ts` is meant to be `src/ui/copy/mapItems.ts` (or a new `seatSets.ts`).
