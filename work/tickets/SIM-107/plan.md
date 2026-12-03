Status: READY

# Plan — SIM-107: Seat sets section on the Map items page

> Batch 2026-12-03-2. This plan builds on the SIM-106 API contract (`work/tickets/SIM-106/plan.md`, READY) and follows
> the **proposed defaults** of the questions under `## Blocking questions`, so it can run once Ming's batch round
> confirms them. No High path (Medium): UI, copy and one client refactor only.

## Scope summary
- `docs/spec-v1.md` LAY-07 phase 2 *Where* (l.640-641): "Seat sets are managed in a "Seat sets" section of the Admin "Map items" page (LAY-07). Any member reads them (the map needs them); only an Admin changes them."
- *Several sets per org* (l.643-645): "Standard is the default and cannot be hidden. Sets are never deleted, only hidden: hiding removes a set from the editor palette, placed seats of a hidden set keep drawing and working".
- *A set* (l.646-649): "a name (unique in the org, case- and space-insensitive, at most 60 characters), a mode — **desk and chair**, **desk only** or **chair only** — a desk item (catalog item of library group `desk` with the 2 × 1 footprint; required unless chair only) and a chair item (catalog item of group `chair`, 1 × 1; required unless desk only)".
- *Changing a set* (l.661-662): "Changing a set's mode or its desk item is refused with 409 `item_in_use` while any seat uses it (the message says how many rooms); rename, art, swapping the chair item and hide/show are allowed (OQ-88)."
- `work/decisions.md` D107 (1) "Several seat sets per org on the Map items page; ... Standard is the default and cannot be hidden; sets are hidden, never deleted." (6) "Changing a set's mode or desk is refused 409 `item_in_use` while seats use it; rename, art, chair swap, hide allowed."
- D52: "Management screens (...) use the clean UI kit without pixel art." D36: "all user-facing text lives in copy files".
- Out of scope (ticket): per-set art (SIM-111, so no art fields, thumbnails or placeholders), editor palette (SIM-108), switching a placed seat's set (SIM-112).
- **Path fix.** The ticket's `src/ui/copy/map-items.ts` does not exist; the copy file is `src/ui/copy/mapItems.ts` (`mapItemsCopy`). This plan adds a `seatSets` block there. `src/app/(app)/map-items/page.tsx` only mounts `MapItemsPage` (l.1-5) and needs no change.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Admins see every set with its mode, desk and chair; non-Admins see the section read-only or not at all as for other Map items controls | `SeatSetsSection.test.tsx › ready: one li per set with name, mode label, desk and chair names, "—" for the unused item, Default pill on the default set, Hidden pill on a hidden set`; `MapItemsView.test.tsx › seatSets slot renders after the header when access is ok`; `› forbidden: the seatSets slot is not rendered`. Non-Admins get "not at all": `MapItemsPage` (l.21-27) never mounts the section below Admin. |
| 2 | Desk and chair selects offer only eligible items; the field not used by the mode is hidden | `seat-sets-state.test.ts › seatSetOptions desk/chair: only library group desk 2×1 / chair 1×1 items, a regrouped item stays eligible, hidden items labelled, the current key always kept`; `SeatSetDialog.test.tsx › desk_chair renders both selects with only eligible options`; `› desk mode renders no chair select`; `› chair mode renders no desk select`; `seat-sets-state.test.ts › submitPlan: unused key is null on create and omitted on patch` |
| 3 | 409 `item_in_use` and 422 errors are shown inline with the server message | `seat-sets-state.test.ts › seatSetErrorMessage: item_in_use with rooms 1 / 3, without rooms, not_allowed, seat_set_item_required / seat_set_item_invalid / seat_set_name_taken via apiErrorMessage, unknown → internal`; `SeatSetDialog.test.tsx › error prop renders inside role=alert in the form`; `SeatSetsSection.test.tsx › rowError renders role=alert in the section`; `seat-sets-api.test.ts › 409 item_in_use keeps rooms; 422 returns the code` |
| 4 | The default set cannot be hidden (control disabled with a reason) | `SeatSetsSection.test.tsx › default set: Hide has aria-disabled="true" and aria-describedby pointing at the visible reason text; non-default sets have an enabled Hide or Show`; `seat-sets-state.test.ts › hiddenToggle(default) → null; others → {hidden: !hidden}` |
| 5 | Works with keyboard and screen reader labels; clean UI kit styling | `SeatSetDialog.test.tsx › name input is labelled with maxLength 60; mode is a fieldset with a legend and 3 labelled radios; selects are labelled; a field error sets aria-invalid and aria-describedby`; `SeatSetsSection.test.tsx › buttons have accessible names "Edit seat set <name>" / "Hide seat set <name>"; list is ul/li; heading is an h2 with the section aria-labelledby`. `no-literals.test.ts` and `copy.test.ts` stay green. Code review: only kit components (`Card`, `Button`, `Pill`, `EntityFormDialog`, `DialogField`, `DialogSelect`), no pixel classes |
| — | Ticket test plan, manual | Reviewer locally: `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm seed:dev`, `pnpm dev` as Admin. On `/map-items`: Standard shows Default with a disabled Hide and its reason; Tab reaches it. Create "Bàn đứng" (desk only): the chair select disappears when the mode switches. Rename Standard → 200; change Standard's mode → the inline 409 message with the room count. Hide and show the new set. Open a seeded room map: it looks as on `main`. As a plain member, `/map-items` shows only the no-access card |

## Ming verification after merge
- None. (Optional after deploy: open `/map-items` as Admin and check that Standard is listed as the default.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/mapItems/map-items-api.ts` | Hoist `call` (l.28-48) to a module-level `export async function apiCall<T>(fetcher, path, init, read)`; inside `createMapItemsApi` keep `const call = <T>(...) => apiCall<T>(fetcher, ...)` so the 7 call sites stay unchanged. `errorOf` and `fail` stay private. No behaviour change | Reuse the never-throwing client and the `rooms` read for seat sets (consult FE Findings) | no |
| `src/ui/mapItems/seat-sets-api.ts` (new) | `createSeatSetsApi(fetcher)` with `list`, `create`, `patch`; `SeatSetsApi` type | Client for the SIM-106 endpoints | no |
| `src/ui/mapItems/seat-sets-api.test.ts` (new) | Unit tests with a mocked `fetcher` (pattern: `map-items-api.test.ts:5-14`) | R5 | no |
| `src/ui/mapItems/seat-sets-state.ts` (new) | Pure helpers: mode fields, eligible options, form model, `submitPlan`, error message, settle, hide toggle, item label | AC2-AC4; pure logic first | no |
| `src/ui/mapItems/seat-sets-state.test.ts` (new) | Unit tests | R5 | no |
| `src/ui/mapItems/SeatSetsSection.tsx` (new) | `SeatSetsSectionView` (pure list) and `SeatSetsSection` (container: own `useList`, dialog state, hide/show) | AC1, AC3, AC4, AC5 | no |
| `src/ui/mapItems/SeatSetsSection.test.tsx` (new) | `renderToStaticMarkup` tests of the view | R5 | no |
| `src/ui/mapItems/SeatSetDialog.tsx` (new) | `SeatSetDialogView` (pure, on `EntityFormDialog`) and `SeatSetDialog` (form state and submit) | AC2, AC3, AC5 | no |
| `src/ui/mapItems/SeatSetDialog.test.tsx` (new) | `renderToStaticMarkup` tests of the view | R5 | no |
| `src/ui/mapItems/test-items.ts` | Add `seatSet(over)` fixture (a `SeatSetDto`, default `Standard`, `desk_chair`, `isDefault true`) | Shared test fixture | no |
| `src/ui/mapItems/MapItemsView.tsx` | New optional prop `seatSets?: React.ReactNode`, rendered right after `<Header />` only when `allowed` (l.165-166) | Placement (Q1 default) without touching the list states | no |
| `src/ui/mapItems/MapItemsView.test.tsx` | Add the two slot cases | R5, AC1 | no |
| `src/ui/mapItems/MapItemsPage.tsx` | In `MapItemsLoaded` (l.29-78): `const seatSetsApi = useMemo(() => createSeatSetsApi(apiFetch), [apiFetch])`; pass `seatSets={<SeatSetsSection api={seatSetsApi} items={items} />}` to `MapItemsView`. The forbidden branch (l.23-25) is unchanged | Wiring (AC1) | no |
| `src/ui/copy/mapItems.ts` | Add a `seatSets` block to `mapItemsCopy` (see Approach 6) | D36; ticket path corrected from `map-items.ts` | no |

Not changed: `src/app/(app)/map-items/page.tsx` (only mounts `MapItemsPage`), `src/ui/copy/api.ts` and `src/lib/api/error.ts` (SIM-106 adds the four seat-set codes and their messages), `src/lib/seat-sets/types.ts` and `src/lib/validate/seat-sets.ts` (SIM-106 owns them; imported only). No High path.

## Data model / migration
None.

## API contract
None changed. This ticket consumes the SIM-106 contract (`work/tickets/SIM-106/plan.md`, *API contract*):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/seat-sets` | — | 200 `{ sets: SeatSetDto[] }` (default first, then by name; hidden included) | 401/403, 503 | any member |
| POST | `/api/seat-sets` | `{ name, mode, deskKey: string\|null, chairKey: string\|null, hidden: false }` (the unused key is sent as `null`) | 201 `SeatSetDto` | 400 `invalid_request`; 422 `seat_set_item_required`, `seat_set_item_invalid`; 409 `seat_set_name_taken`, `seat_set_limit` | Admin |
| PATCH | `/api/seat-sets/{id}` | non-empty partial `{ name?, mode?, deskKey?, chairKey?, hidden? }`; this UI sends only changed fields and never sends a key the new mode does not use | 200 `SeatSetDto` | 404 `not_found`; 400; 422 `seat_set_item_required`, `seat_set_item_invalid`, `not_allowed`; 409 `item_in_use` + `rooms`, `seat_set_name_taken` | Admin |

`SeatSetDto = { id, name, mode: "desk_chair" | "desk" | "chair", deskKey, chairKey, hidden, isDefault }` (`src/lib/seat-sets/types.ts:7-15`). Error body `{ error: { code, rooms? } }`; there is no message string (see Assumption A2).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `seat-sets-api.test.ts › list reads sets from GET /api/seat-sets; a non-array sets → internal` | client |
| `seat-sets-api.test.ts › create POSTs JSON with content-type to /api/seat-sets and returns the 201 DTO` | client |
| `seat-sets-api.test.ts › patch PATCHes /api/seat-sets/<encodeURIComponent(id)> with the JSON body` | client |
| `seat-sets-api.test.ts › 409 {error:{code:"item_in_use",rooms:2}} → {ok:false, code, rooms:2}; 422 seat_set_item_invalid → {ok:false, code}` | AC3 |
| `seat-sets-api.test.ts › ApiAccessError signed_out → unauthenticated; fetch throw → unavailable` | shared `apiCall` |
| `map-items-api.test.ts` (unchanged, must pass) | refactor is behaviour-neutral |
| `seat-sets-state.test.ts › usesDesk / usesChair per mode` | AC2 |
| `seat-sets-state.test.ts › seatSetOptions("desk"): from desk.single, chair.office, plant.large only desk.single; desk.single regrouped to "Alpha" is still offered; a hidden desk is offered with the hidden label; sorted by name with Vietnamese names` | AC2 |
| `seat-sets-state.test.ts › seatSetOptions("chair"): only chair.office` | AC2 |
| `seat-sets-state.test.ts › seatSetOptions keeps the current key when it is no longer eligible or not in the catalog (label = key)` | edit never shows a blank select |
| `seat-sets-state.test.ts › newSeatSetForm pre-selects the default set's desk and chair; no default → first eligible; empty catalog → ""` | create defaults (no literals) |
| `seat-sets-state.test.ts › formFromSet maps null keys to ""; withMode keeps the hidden field's value` | AC2 |
| `seat-sets-state.test.ts › submitPlan create: "" / "   " / 61 code points → name error; "  Bàn   đứng " → "Bàn đứng"; 60 Vietnamese code points ok` | name rules, domain focus |
| `seat-sets-state.test.ts › submitPlan create: desk_chair without chair → chairKey error; desk mode sends chairKey null even if the form holds one; chair mode sends deskKey null` | AC2 |
| `seat-sets-state.test.ts › submitPlan patch: nothing changed → noop; rename → {name}; desk_chair → desk → {mode} only; chair swap → {chairKey}; desk → chair → {mode, chairKey}` | AC2, D107 (6) |
| `seat-sets-state.test.ts › seatSetErrorMessage: item_in_use rooms 1 and 3 (singular/plural), without rooms; not_allowed → default-set text; seat_set_* and invalid_request → apiErrorMessage(code); unknown → apiCopy.errors.internal` | AC3 |
| `seat-sets-state.test.ts › settleSeatSet: ok and not_found → done; other → error with seatSetErrorMessage` | AC3 |
| `seat-sets-state.test.ts › hiddenToggle: default → null; visible → {hidden:true}; hidden → {hidden:false}` | AC4 |
| `seat-sets-state.test.ts › itemLabel: catalog name, key fallback, null → "—"` | AC1 |
| `SeatSetsSection.test.tsx › ready: h2 heading, section aria-labelledby, ul with one li per set; mode label, desk and chair names, "—" for the unused item` | AC1, AC5 |
| `SeatSetsSection.test.tsx › Default pill on the default set; Hidden pill (text) on a hidden set; hidden set's button reads Show` | AC1, AC4 |
| `SeatSetsSection.test.tsx › default set: Hide has aria-disabled="true" and aria-describedby = id of a visible reason paragraph; no native disabled` | AC4 |
| `SeatSetsSection.test.tsx › button names "Edit seat set Standard", "Hide seat set Bàn đứng"` | AC5 |
| `SeatSetsSection.test.tsx › loading → aria-busy; error → role=alert with apiErrorMessage and a Retry button` | list states |
| `SeatSetsSection.test.tsx › rowError → role=alert; status → role=status text; busyId disables that row's Hide/Show` | AC3, AC5 |
| `SeatSetsSection.test.tsx › itemsReady false → New seat set and Edit buttons disabled` | catalog not loaded |
| `SeatSetDialog.test.tsx › create: title, name input labelled with maxLength 60, fieldset/legend with 3 radios (desk_chair checked), desk and chair selects labelled` | AC2, AC5 |
| `SeatSetDialog.test.tsx › desk_chair: desk select lists only desk.single, chair select only chair.office` | AC2 |
| `SeatSetDialog.test.tsx › desk mode: no chair select; chair mode: no desk select` | AC2 |
| `SeatSetDialog.test.tsx › edit: title names the set; static change hint shown` | D107 (6) |
| `SeatSetDialog.test.tsx › error "…3 rooms…" renders inside role=alert in the form` | AC3 |
| `SeatSetDialog.test.tsx › fieldError name → message with id, input aria-invalid="true" and aria-describedby` | AC5 |
| `SeatSetDialog.test.tsx › submitting → saving label on submit, Cancel disabled` | busy state |
| `MapItemsView.test.tsx › seatSets slot renders after the header when access is ok (also when items are loading or errored)` | AC1, placement |
| `MapItemsView.test.tsx › forbidden: the seatSets slot is not rendered` | AC1 |

## Approach
1. **Client (`map-items-api.ts`, `seat-sets-api.ts`).**
   - In `map-items-api.ts`, move `call` out of the closure as `export async function apiCall<T>(fetcher: ApiFetch, path: string, init: RequestInit, read: (res: Response) => Promise<MapItemsResult<T>>): Promise<MapItemsResult<T>>` (same body). Inside `createMapItemsApi`, `const call = <T,>(path, init, read) => apiCall<T>(fetcher, path, init, read)`.
   - `seat-sets-api.ts`: `export type SeatSetsResult<T> = MapItemsResult<T>`; `createSeatSetsApi(fetcher)`:
     - `list()` → GET `/api/seat-sets`, read `body.sets` (array) else `internal`.
     - `create(body: SeatSetCreateValue)` → POST JSON, read the DTO.
     - `patch(id: string, body: SeatSetPatchValue)` → PATCH `/api/seat-sets/${encodeURIComponent(id)}`.
     - Types from `@/lib/seat-sets/types` (SIM-106 adds `SeatSetCreateValue`, `SeatSetPatchValue`). The result type is assignable to `useList`'s `GroupsResult<T[]>`.
2. **Pure state (`seat-sets-state.ts`).** Imports `SEAT_SET_LIMITS`, `SEAT_SET_MODES`, types from `@/lib/seat-sets/types`; `seatSetItemOk` from `@/lib/validate/seat-sets` and `text` from `@/lib/validate/map-item` (both SIM-106, so the client and server rules are one code path); `apiErrorMessage`; `mapItemsCopy`.
   - `usesDesk(mode) = mode !== "chair"`, `usesChair(mode) = mode !== "desk"`.
   - `seatSetOptions(items: readonly MapItemDto[], role: "desk" | "chair", current: string | null): { key: string; label: string }[]`: items with `seatSetItemOk(role, item.builtinKey)` (library group and size, not the Admin-editable `group`), label = name plus `copy.hiddenSuffix` when `hidden`; sorted with `localeCompare(..., "en", {sensitivity:"base"})` then key; `current` added when missing (label = its name, else the key).
   - `SeatSetForm = { name: string; mode: SeatSetMode; deskKey: string; chairKey: string }` (`""` = none). `newSeatSetForm(sets, items)`: mode `desk_chair`, keys from the `isDefault` set, else the first eligible option, else `""`. `formFromSet(set)`. `withMode(form, mode)` changes only `mode` (hidden values are kept in memory).
   - `submitPlan(set: SeatSetDto | null, form)` → `{ kind: "invalid"; field: "name" | "deskKey" | "chairKey"; message } | { kind: "noop" } | { kind: "create"; body: SeatSetCreateValue } | { kind: "patch"; id; body: SeatSetPatchValue }`:
     1. `name = text(form.name, SEAT_SET_LIMITS.name)`; null → name error.
     2. Required by mode: empty desk/chair → field error (`copy.fieldErrors.desk` / `.chair`).
     3. Create: `{ name, mode, deskKey: usesDesk ? deskKey : null, chairKey: usesChair ? chairKey : null, hidden: false }`.
     4. Patch: only changed fields: `name` when `name !== set.name`; `mode` when changed; `deskKey` when the mode uses it and it differs; `chairKey` likewise. A key the new mode does not use is never sent (the server stores `null`, SIM-106 Q3). Empty → `noop` (the server refuses an empty PATCH with 400).
   - `seatSetErrorMessage(code, rooms?)`: `item_in_use` → `copy.errors.inUse(rooms)` or `copy.errors.inUseNoCount`; `not_allowed` → `copy.errors.defaultHidden`; else `apiErrorMessage(code)` (covers SIM-106's `seat_set_name_taken`, `seat_set_limit`, `seat_set_item_required`, `seat_set_item_invalid`, `invalid_request`). Never the size-change `item_in_use` text of `copy/api.ts:72-73` or `mapItemsCopy.errors.inUse`.
   - `settleSeatSet(result)` as `settleMapItem` (`map-items-state.ts:55-58`): ok or `not_found` → done.
   - `hiddenToggle(set)`: `isDefault` → `null`, else `{ hidden: !set.hidden }`.
   - `itemLabel(items, key)`: catalog name, else key, `null` → `copy.none` ("—").
3. **Section (`SeatSetsSection.tsx`).**
   - `SeatSetsSectionView` props: `sets: ListState<SeatSetDto>`, `items: readonly MapItemDto[]`, `itemsReady: boolean`, `busyId: string | null`, `rowError: string | null`, `status: string | null`, `onCreate`, `onEdit(set)`, `onToggleHidden(set)`, `onRetry`.
   - Markup: `<section aria-labelledby={headingId} className="flex flex-col gap-3">` (the kit `Card` takes no aria props, `Card.tsx:7-17`) holding the `<h2 id={headingId}>`, an intro line and `Button icon="add"` "New seat set" (disabled unless `itemsReady`), then a `<Card>` with the list or state.
   - States: loading → `aria-busy` placeholder; error → `role="alert"` with `apiErrorMessage(errorCode)` and Retry (pattern `MapItemsView.tsx:186-195`); ready → `<ul role="list">`, one `<li>` per set: name, `Pill` "Default" (accent) when `isDefault`, `Pill` "Hidden" (neutral, text) when hidden, then a line "Mode · Desk: x · Chair: y" built from copy and `itemLabel`.
   - Row actions: `Button variant="tonal" size="sm" icon="edit"` with `aria-label={copy.editLabel(name)}` (disabled unless `itemsReady`); Hide/Show `Button variant="tonal" size="sm"` with `aria-label={copy.hideLabel(name)}` / `showLabel`, `disabled` while `busyId === set.id`.
   - Default set (AC4): the Hide button gets `aria-disabled="true"`, a no-op click, `aria-describedby={reasonId}` and the classes `aria-disabled:cursor-not-allowed aria-disabled:opacity-50`; it stays focusable. Under the row a visible `<p id={reasonId} className="text-caption text-text-secondary">{copy.defaultReason}</p>`.
   - Below the list: `role="alert"` for `rowError`, `role="status"` for `status`.
   - `SeatSetsSection({ api, items })` (container; `items` is the page's `useList` state): `const sets = useList(api.list)`; `dialog: { kind: "none" } | { kind: "create" } | { kind: "edit"; id }`; `toggle(set)`: `hiddenToggle` null → return; `setBusyId`, `api.patch(set.id, body)`, `settleSeatSet`; done → `status = copy.hiddenStatus(name) / shownStatus(name)`, `rowError = null`, `sets.reload()`; error → `rowError`. Opening an edit for an id no longer in `sets.items` closes the dialog (as `MapItemsPage.tsx:45-47`). After a dialog save: close, set `status = copy.savedStatus(name)`, reload.
4. **Dialog (`SeatSetDialog.tsx`).**
   - `SeatSetDialogView` props: `set: SeatSetDto | null`, `form`, `items`, `fieldError: { field; message } | null`, `error: string | null`, `submitting`, `onChange(form)`, `onClose`, `onSubmit`, `nameRef`.
   - `EntityFormDialog` with `title` = `copy.createTitle` or `copy.editTitle(name)`, `submitLabel`, `submitting`, `dismissible={!submitting}`, `initialFocusRef={nameRef}`, `error`.
   - Fields: `DialogField icon="category"` name (`maxLength={SEAT_SET_LIMITS.name}`, `autoComplete="off"`, `required`, `aria-invalid`/`aria-describedby` to the inline field message when `fieldError.field === "name"`); mode as `<fieldset>`/`<legend>` with 3 native radios, the pattern of `src/ui/deviceTypes/DeviceTypeFormDialog.tsx:148-170`; `DialogSelect icon="event_seat"` desk only when `usesDesk(form.mode)`, `DialogSelect icon="chair"` chair only when `usesChair(form.mode)`, options from `seatSetOptions(items, role, set ? set.deskKey/chairKey : null)` plus a leading empty option `copy.choose` only when the value is `""`. Field messages are inline `<p id>` under the field.
   - Edit only: a static helper line `copy.changeHint` ("Mode and desk can't change while seats use this set. Rename, chair swap and hide are always allowed.").
   - No hidden field in the form (hide/show is the row action) and no art field (SIM-111).
   - `SeatSetDialog({ api, set, sets, items, onClose, onSaved })`: `useState` form (`set ? formFromSet(set) : newSeatSetForm(sets, items)`), `fieldError`, `error`, `submitting`. Submit: `submitPlan`; invalid → `fieldError`; noop → `onClose()`; else call `api.create` / `api.patch`, `settleSeatSet`; done → `onSaved(name)`; error → `error`, stay open.
5. **Page wiring.** `MapItemsView` gets `seatSets?: React.ReactNode`, rendered as `{allowed && seatSets}` right after `<Header />`, so it shows while the catalog loads or fails (the section disables New/Edit until `items.status === "ready"`). `MapItemsPage.tsx` passes `<SeatSetsSection api={seatSetsApi} items={items} />`. The forbidden branch passes nothing: non-Admins never mount the section or call `/api/seat-sets` (AC1 "not at all").
6. **Copy (`src/ui/copy/mapItems.ts`).** Add `seatSets: { heading: "Seat sets", intro, create: "New seat set", createTitle, editTitle(name), editLabel(name), hideLabel(name), showLabel(name), hide: "Hide", show: "Show", default: "Default", hidden: "Hidden", hiddenSuffix: " (hidden)", none: "—", choose, modes: { desk_chair: "Desk and chair", desk: "Desk only", chair: "Chair only" } satisfies Record<SeatSetMode,string>, fields: { name, mode, desk, chair }, summary(mode, desk, chair), defaultReason(name) → `${name} is the default set and can't be hidden.`, changeHint, fieldErrors: { name: "Enter a name of 1 to 60 characters.", desk: "Choose a desk.", chair: "Choose a chair." }, errors: { inUse(rooms), inUseNoCount, defaultHidden }, hiddenStatus(name), shownStatus(name), savedStatus(name) }`. `errors.inUse(n)`: "Seats in 1 room use this set. Its mode and desk can't change while seats use it." / "Seats in N rooms use …". English only, no diacritics (`no-literals.test.ts:52-60`). No string literals in the `.tsx` files.
7. **Rules.**
   - R1: `src/ui/**` imports only `ui` and `@/lib/**` (`seat-sets/types`, `validate/seat-sets`, `validate/map-item`, `map-items/types`, `api/fetch`); no `@/server`. `pnpm check:layers`.
   - R6/R7: server-side (SIM-106); the UI only maps codes.
   - R3: no config. R4: no art, palette or seat-switch work. D52: kit components only. D36: copy in `mapItems.ts`.
   - R5: tests above. Run every check in `loop.config.md` (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`).

## Specialist input used
- FE Findings (page structure, Admin-only page, AC1 = "not at all"): adopted; no read-only variant.
- FE / UX path mismatch: adopted per the orchestrator: copy goes into `src/ui/copy/mapItems.ts` (`mapItemsCopy.seatSets`), not a new `seatSets.ts` (FE preference rejected to keep the ticket's single copy file; Q5 lets Ming choose otherwise).
- FE reuse of `call`/`errorOf`: adopted as a hoisted `apiCall` (only `call` is exported; `errorOf` stays private inside it).
- FE/UX set-specific `item_in_use` copy (never the size text): adopted (`seatSetErrorMessage`).
- FE/UX eligible-item filter as a pure helper: adopted, but through SIM-106's `seatSetItemOk` (library group and size) instead of `MapItemDto.group/w/h`, so a regrouped item stays eligible exactly as on the server.
- FE/UX hidden catalog items offered and labelled, current value always kept: adopted (matches SIM-106 Q2 default "allowed"); Q3.
- FE files (api, state, Section, Dialog in `src/ui/mapItems/`), types from `src/lib/seat-sets/types.ts`: adopted. UX's `src/ui/seatSets/` folder rejected (ticket scope is `src/ui/mapItems/**`).
- FE/UX form rules (hide the unused field, keep its value in memory, do not send it, pre-select defaults, client checks mirror the server): adopted. Pre-select uses the default set's keys (no literals, SIM-105 AC5 spirit).
- FE/UX default set (visible reason, focusable control): adopted with `aria-disabled` + `aria-describedby` (native `disabled` would drop it from the tab order; `Button` passes `...rest`, `Button.tsx:35-73`).
- FE accessibility (ul/li, named row buttons, `role="status"`, `initialFocusRef`, text not colour for Hidden): adopted. UX "return focus to the Edit button": met by `EntityFormDialog` (it restores `document.activeElement`, `EntityFormDialog.tsx:60-66`).
- UX inline form recommendation: not adopted by default; the dialog reuses the kit's focus trap, Esc, error slot and focus return (Q2).
- UX "disable mode/desk on used sets": not adopted (the DTO has no usage count); static hint plus the 409.
- FE/UX separate section with its own loading/error/retry, outside `role="tabpanel"`: adopted via the `seatSets` slot.
- FE/UX test style (`renderToStaticMarkup`, mocked fetcher): adopted. The Vitest environment is `node` (`vitest.config.ts:16`), so stateful logic lives in `seat-sets-state.ts` and the components are tested as pure views.

## Assumptions
- **A1, SIM-106 contract (`work/tickets/SIM-106/plan.md`, READY).** This ticket uses, unchanged: `SeatSetDto` (`src/lib/seat-sets/types.ts:7-15`); the `SeatSetCreateValue` / `SeatSetPatchValue` types and `SEAT_SET_LIMITS`; mode values `desk_chair | desk | chair`; `seatSetItemOk` from `src/lib/validate/seat-sets.ts`; `text` exported from `src/lib/validate/map-item.ts`; codes `seat_set_name_taken`, `seat_set_limit`, `seat_set_item_required`, `seat_set_item_invalid` (with messages in `src/ui/copy/api.ts`), `item_in_use` with `{error:{code:"item_in_use",rooms}}`, `not_allowed` for hiding the default, `not_found`, `invalid_request`. SIM-107 is built on top of SIM-106's merged branch (dependency); if SIM-106 changes any name, this plan follows it.
- **A2, "server message" (AC3).** The SIM-106 error body carries a code (and `rooms`), no message string. The inline text is the English message mapped from the server's code, with the server's room count for `item_in_use`. No message field is added to the API.
- **A3, SIM-105 names (`work/tickets/SIM-105/plan.md`, READY).** This ticket imports nothing from SIM-105 (`SeatShape`, `STANDARD_SEAT_SHAPE`, `seatParts`, `seatShapes`) and adds no `"desk.single"` / `"chair.office"` literal outside tests (create defaults come from the default set). The "Mode" wording matches SIM-105's `desk_chair` / `desk` / `chair`.
- **A4, other batch tickets.** SIM-108 reads `/api/seat-sets` for the palette and may want `createSeatSetsApi`; it can import it from `src/ui/mapItems/seat-sets-api.ts` or move it later. SIM-111 (BACKLOG) will add art to `SeatSetDialog.tsx` and `mapItemsCopy.seatSets`.
- **A5, hotspots.** No IN_PROGRESS, REVIEW or DONE ticket edits these files (SIM-093.3 is server-only). `src/ui/copy/mapItems.ts`, `MapItemsView.tsx` and `MapItemsPage.tsx` are later touched by SIM-111 only.
- **A6.** The sets list is at most 200 rows (SIM-106 cap), so the section shows all rows without paging or search.
- **A7.** Item names in the rows and selects come from the Map items list already loaded on the page; while it loads or fails, rows show keys and New/Edit stay disabled.

## Blocking questions
For the batch round; the plan follows each default and does not stop.
1. **Section placement.** Default: directly under the page header, above the stats bar and item grid, in its own card. Alternative: below the item grid and footer.
2. **Create/edit form.** Default: a dialog on the kit's `EntityFormDialog` (same as the item editor and the other management forms; focus trap, Esc, focus return). Alternative: an inline form inside the section (UX consult's choice).
3. **Hidden catalog items in the desk and chair selects.** Default: offered, labelled "(hidden)" (SIM-106 accepts them, its Q2 default). Alternative: not offered (except a set's current item). If SIM-106's Q2 goes the other way, this follows it.
4. **Hide/show place.** Default: a Hide/Show button on each row (one PATCH, no confirmation, easy to undo); not in the form. Alternative: a "Show in palette" checkbox in the edit form.
5. **Copy file.** Default: a `seatSets` block in `src/ui/copy/mapItems.ts` (the ticket's file, path corrected). Alternative: a new `src/ui/copy/seatSets.ts` (D36 "<feature>.ts", frontend consult's preference).

## Split proposal
None. Estimate about 430 changed product lines (state ~120, dialog ~120, section ~110, copy ~45, api ~35, page/view/refactor ~20) plus tests. If the diff grows well past that, the fallback split is 107a (api, state, list with hide/show, copy, wiring) and 107b (create/edit dialog).
