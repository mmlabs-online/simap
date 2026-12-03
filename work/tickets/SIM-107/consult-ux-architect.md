# Consult — ux-architect (SIM-107)

## Findings
- The ticket's copy path is wrong. The file is `src/ui/copy/mapItems.ts` (camelCase, imported as `mapItemsCopy`). Ticket text says `src/ui/copy/map-items.ts`. The ticket's `src/app/(app)/map-items/page.tsx` is unlikely to need a change, because it only mounts `MapItemsPage`. I did not open it.
- Page structure:
  - `/home/user/simap/src/ui/mapItems/MapItemsPage.tsx` gates on `canManageMapItems(tier)`, which means Admin or above. Below Admin it renders `MapItemsView access="forbidden"` and mounts no data hook. Otherwise it mounts `MapItemsLoaded`. That component builds `createMapItemsApi(apiFetch)` and runs `useList(api.list)`.
  - `/home/user/simap/src/ui/mapItems/MapItemsView.tsx` is a pure view with a `page-library flex flex-col gap-6` layout. It uses `Card`, `Button`, `FilledInput`, `TabBar`, the `apiErrorMessage` helper from `copy/api`, and a role=alert error banner pattern.
- The whole page is already Admin-only. The spec says any member reads sets and only an Admin changes them. For this ticket, non-Admins see the existing no-access card, which satisfies the AC wording "not at all as for other Map items controls". No read-only mode is needed.
- API client pattern in `map-items-api.ts`:
  - Every method resolves to `{ok:true,value}` or `{ok:false,code,rooms?}` and never throws.
  - `errorOf` already extracts `error.rooms` when it is a non-negative integer.
  - `mapItemErrorMessage(code, rooms)` (used in `MapItemEditor.tsx:280`) and `mapItemsCopy.errors.inUse(n)` exist, but their wording is item-size specific ("Remove it from every room before changing its size"). `copy/api.ts:72` has the same size-specific `item_in_use` text.
- There is no seat-set type, client or copy in `src/ui` or `src/lib` yet. SIM-106 is still PLANNING with no DTO defined. Expected SIM-106 files are `src/lib/validate/seat-sets.ts` and `src/app/api/seat-sets/**`.
- The existing data hooks are `useList` (`../groups/useList`) and `useAtlas`. The desk and chair select options come from the existing `items.items` (`MapItemDto`: `group`, `w`, `h`, `hidden`, `kind`, `name`, `builtinKey`).

## Recommendations
1. **Dependency and DTO.**
   - Agree the SeatSet DTO with SIM-106 before building. A likely shape is `{id, name, mode: "desk_chair"|"desk_only"|"chair_only", deskKey: string|null, chairKey: string|null, hidden, isDefault}`. I am inferring it from the spec §4 SeatSet row, and SIM-106 has not fixed it.
   - Put the DTO in `src/lib/seat-sets/types.ts` (lib, pure) and import it from both the API and the UI (R1).
   - Add `src/ui/seatSets/seat-sets-api.ts`, modelled on `createMapItemsApi`, with `list`, `create` and `patch`.
   - Keep the section in a new folder or in `src/ui/mapItems/`. The ticket lists `src/ui/mapItems/**`, so stay there to stay in scope (R4).
2. **Wiring (AC1).**
   - Mount `<SeatSetsSection api items={items.items} />` in `MapItemsLoaded`, below `MapItemsView` or as a slot. `MapItemsView` is pure, so pass the section as `children` or an extra prop and keep its tests intact.
   - Use its own `useList(seatSetsApi.list)` and an h2 heading.
   - List rows show name, mode label, desk name, chair name, hidden badge and a "Default" badge on Standard. Resolve item names from the catalog by `builtinKey`.
3. **Form (AC2).**
   - Fields are name (maxLength 60), mode (radio group or select), desk select and chair select.
   - Render desk only when the mode is not chair-only, and chair only when it is not desk-only. Clear the hidden field's value from the payload.
   - Eligible desk options: `group === "desk"`, `w*h === 2` at rotation 0 (2 × 1), `kind` seat-capable. Eligible chair options: `group === "chair"`, 1 × 1.
   - Put the eligibility filters in a pure helper in `map-items-state.ts` or a new `seat-set-form.ts` and unit-test them. Keep a set's current item in the options even if it is hidden, so the select does not go blank.
   - Whether hidden catalog items are eligible depends on SIM-106. Raise this as an open question.
   - Client-side checks mirror the server only for UX: trim the name, require non-empty, and require a desk or chair for the mode. The server stays the authority.
4. **Errors (AC3).** Show the 409 and 422 inline in a `role="alert"` block inside the form, using the server message. Add seat-set-specific copy for `item_in_use`, for example "N rooms use this set. Remove its seats before changing mode or desk." Do not reuse the size wording from `mapItemsCopy.errors.inUse`. Keep the room count from `res.rooms`. Fall back to `apiErrorMessage(code)` for other codes, and add `copy/api.ts` entries if the 422 codes are new (see SIM-106).
5. **Default set (AC4).**
   - Render the hide control as `disabled` with `aria-describedby` pointing to visible reason text ("Standard is the default set and cannot be hidden"). Use text, not `title` alone.
   - Hide and show is a PATCH `{hidden}`. Disable it while saving, and reload the list afterwards.
   - Optionally disable the mode and desk fields on sets in use, but this needs a `usedBy` count the API may not return. Rely on the 409 instead.
6. **Accessibility and style (AC5).**
   - Give every input a `<label>`. Use `FilledInput` and the existing select styling (check how `MapItemEditorDetails` renders selects).
   - Use a `fieldset` and `legend` for the mode.
   - Use `aria-live` or `role="status"` for save success and busy states.
   - Return focus to the triggering Edit button after the form closes.
   - Use an inline form or the existing dialog pattern from `MapItemEditor`. An inline form is simpler.
7. **Copy (D36).** Add `seatSets` to `src/ui/copy/mapItems.ts`, or a new `copy/seatSets.ts`, covering heading, field labels, mode names, badges, button labels, the default-set reason and error text.
8. **Tests.**
   - Add component tests with `renderToString`, as the existing `*.test.tsx` files do: mode toggles field visibility, option filtering, disabled default hide with its reason, and a role=alert for 409 and 422.
   - Add `seat-sets-api.test.ts` modelled on `map-items-api.test.ts`.
   - For the manual check, confirm a Standard room is unchanged.

## Risks
- SIM-106 is not built and has no DTO or endpoint contract, so the UI is built against a guessed shape. Order the batch SIM-106 → SIM-107 and confirm the field names (`mode` values, `deskKey` or `deskItem`, `isDefault`) first.
- The 409 `item_in_use` payload for seat sets must carry `rooms` for the count message. `errorOf` only reads `error.rooms`, so SIM-106 should use that exact key.
- The existing `item_in_use` copy in `copy/api.ts` is about size changes. Reusing it for sets would give a wrong message (AC3 says "server message").
- Hidden catalog items: an item that is hidden in the Map items catalog may be rejected by the server as a desk or chair. The UI filter and the server rule must agree.
- Per-set art is out of scope (SIM-111), so leave no art fields or placeholders in the form.
- The `(app)/map-items/page.tsx` path from the ticket is unverified. Check it with Glob before the plan.

## Open questions
1. What are the exact DTO field names, the mode enum values, the error codes and the 422 messages from SIM-106? Does the list response include a per-set "in use" or room count?
2. Can hidden catalog items be chosen as desk or chair? What does the API do for a set that already references one?
3. Do you want an inline form or a dialog for create and edit? I recommend inline, for scope and for keyboard focus.
4. Should the section show above or below the item grid? I suggest above the stats bar or after the grid, with an anchor-linked heading. Ming/UX can decide.

Files read: /home/user/simap/work/tickets/SIM-107/ticket.md, /home/user/simap/work/tickets/SIM-106/ticket.md, /home/user/simap/docs/spec-v1.md (lines 636-665), /home/user/simap/src/ui/mapItems/MapItemsPage.tsx, /home/user/simap/src/ui/mapItems/MapItemsView.tsx, /home/user/simap/src/ui/mapItems/map-items-api.ts, /home/user/simap/src/lib/map-items/types.ts.
