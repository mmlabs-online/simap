Status: READY

# Plan — SIM-074: Search the "Add items" palette in the room layout editor

## Scope summary
From `ticket.md` and `docs/spec-v1.md`:
- LAY-03: "the editor's 'Add items' palette is the org's map item catalog: items shown in palette, under the Admin's group names and order, with the Admin's item names". LAY-05: editor controls, desktop only. No spec conflict: filtering only narrows what the palette shows.
- Ticket scope: "Typing filters entries by item name (case- and diacritic-insensitive, reusing `src/lib/search/fold.ts`); a match on the group name also shows that group's entries (planner default). Groups with no match are hidden; group order and entry order stay as in the catalog." "No match: a short 'No items match' line." "The armed tool stays armed while the filter changes, even when its entry is filtered out." "Filter is a pure function in `src/lib/layout-editor/` with unit tests; UI copy in `src/ui/copy/roomlayout.ts` (D36)."
- Out of scope: Map items page, catalog order or names, place tool, canvas.

Findings from the code (no change needed there):
- `src/ui/roomlayout/LayoutEditor.tsx:141-168` handles keys via `keyAction`; `shortcuts.ts:57` returns null when `inTextField` (`isTextField` covers INPUT, `shortcuts.ts:45-53`). So R, Delete, Backspace, arrows and Escape typed in the search box never reach the editor actions. The ticket's technical note is already satisfied; the plan only adds a test that pins it.
- `armed` is a prop from `LayoutEditor.tsx:217-219` (editor state), independent of the `groups` list. Filtering inside `Palette` cannot disarm it.
- `foldText` (`src/lib/search/fold.ts:5-12`) is pure TS and layer-safe (lib).
- There is no DOM test library (no testing-library, jsdom or happy-dom in package.json); existing component tests use `renderToStaticMarkup` (e.g. `EditorWarnings.test.tsx`). Interaction is therefore covered by pure-function tests plus static markup tests, not simulated typing.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Palette shows a labelled search box; typing filters entries by name, ignoring case and Vietnamese diacritics, hides groups with no match | `palette-filter.test.ts` › "matches name ignoring case", "matches diacritics both ways", "drops groups with no match"; `Palette.test.tsx` › "renders a labelled search input" (label text + `type`/`id` association in markup); local run: type "ban" finds "Bàn" |
| 2 | Typing a group name shows that group's entries | `palette-filter.test.ts` › "group name match keeps all entries of the group" |
| 3 | Empty query shows the full palette in catalog order; no match shows "No items match" | `palette-filter.test.ts` › "empty or blank query returns the input unchanged (same order)", "no match returns []"; `Palette.test.tsx` › "shows No items match when the filter yields nothing" (via an initial-query test hook, see Approach 4) |
| 4 | Clearing the box (button or Escape) restores the full palette; an armed tool stays armed through filtering | `palette-filter.test.ts` › "clearing = empty query restores all"; `Palette.test.tsx` › "clear button only rendered when a query is set", "armed entry stays aria-pressed"; `paletteSearchKey` unit test for Escape; reviewer reads that `armed`/`onArm` are untouched by the filter (no dispatch in the search handlers) |
| 5 | Search box and filtered list work by keyboard (Tab reaches the box, then the entries) | `Palette.test.tsx` › "search input precedes the entry buttons in DOM order, no positive tabindex"; manual local run with Tab; `shortcuts.test.ts` › new "keys typed in a text field are not editor actions" (R, Delete, Backspace, Escape, arrows with `inTextField: true` and a selection) |

## Ming verification after merge
None. (Manual desktop check with a large catalog is the reviewer's local run; optional spot check by Ming on the real catalog.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-editor/palette-filter.ts` | New. `filterPalette(groups, query)` and `paletteSearchKey(key, query)` pure functions | Pure logic first, rule 6; ticket scope | No |
| `src/lib/layout-editor/palette-filter.test.ts` | New. Unit tests for the filter and the Escape helper | R5 new logic has tests | No |
| `src/ui/roomlayout/Palette.tsx` | Add search box (label, input, clear button), `useState` query, `useMemo` filtered groups, "No items match" line; render filtered groups; keep `armed`/`onArm` as they are | Ticket scope | No |
| `src/ui/roomlayout/Palette.test.tsx` | New. `renderToStaticMarkup` tests (label, order, clear button, no-match, armed) | Verification of criteria 1, 3-5 | No |
| `src/ui/copy/roomlayout.ts` | Add to `editor.palette`: `searchLabel`, `searchPlaceholder`, `clear`, `noMatch` ("No items match") | D36 UI copy in copy files | No |
| `src/lib/layout-editor/shortcuts.test.ts` | Add one test that text-field keys return null | Pins the "no rotate/delete from the box" requirement | No |

No High path is touched. Gate `none`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `palette-filter.test.ts` › empty and whitespace-only query returns all groups, same order | AC 3 |
| › name substring match, case-insensitive ("DESK" finds "desk") | AC 1 |
| › diacritics: "ban" finds "Bàn", "Bàn" finds "ban", "đèn" matches "den", "Đ" folds | AC 1, domain focus |
| › group name match returns every entry of that group; an entry-only match returns just the matching entries of its group | AC 2 |
| › groups with no match are dropped; group and entry order preserved | AC 1, 3 |
| › no match returns an empty array | AC 3 |
| › does not mutate the input; query is trimmed; match is on `name` not on the `sprite` key | robustness |
| › `paletteSearchKey("Escape", "abc")` = "clear"; `("Escape", "")` = "ignore" (lets nothing else happen); other keys = "ignore" | AC 4 |
| `Palette.test.tsx` › renders a labelled search input (label text, `htmlFor`/`id` or wrapping label) | AC 1 |
| › input comes before the entry buttons; no `tabindex` above 0 | AC 5 |
| › no clear button when the query is empty; clear button with accessible name when it is set | AC 4 |
| › "No items match" shown when the filter yields nothing, and not shown during `loading`/`error` with no data | AC 3 |
| › armed entry keeps `aria-pressed="true"`; when the armed entry is filtered out nothing else changes (no extra disarm control) | AC 4 |
| `shortcuts.test.ts` › text-field keys never produce an action (R, Delete, Backspace, Escape, arrows, with selection and armed) | Technical note |

## Approach
1. `palette-filter.ts` (pure, imports `foldText` from `@/lib/search/fold` and the `PaletteEntry` type): `type PaletteGroup = { group: string; entries: PaletteEntry[] }`. `filterPalette(groups, query)`: `q = foldText(query.trim())`; if `q === ""` return `groups` unchanged; per group, if `foldText(group).includes(q)` keep the whole group, else keep entries whose `foldText(name).includes(q)`; drop groups with zero entries. Single-substring match (no word splitting). `paletteSearchKey(key, query): "clear" | "ignore"` for the Escape rule.
2. `Palette.tsx`: `const [query, setQuery] = useState("")`; `const shown = useMemo(() => filterPalette(groups, query), [groups, query])`. Search row above the scrolling list: `<label>` with visible or `sr-only` text, `<input type="text" value onChange>` (type text, not "search", so the native clear button does not duplicate ours), `autoComplete="off"`, reusing the editor's input styles (`min-h-control`, `border-border-strong`, as `inputClass` but full width). Clear button (`Button variant="text" size="sm"`, `aria-label` from copy) rendered only when `query !== ""`; click clears and returns focus to the input (ref). Input `onKeyDown`: when `paletteSearchKey(e.key, query) === "clear"`, clear and `e.stopPropagation()` (harmless; the editor handler already ignores text fields). The Palette list renders `shown`; when `shown.length === 0` and `groups.length > 0` render `<p role="status">{c.noMatch}</p>`. The search box stays visible in all states (also disabled-free: it is not tied to `frozen`, since searching changes no layout).
3. The query is local to `Palette`; nothing in `LayoutEditor.tsx` changes, so the armed tool, the place panel and editor state are untouched by typing. Tab order follows DOM order: search input, clear button (when shown), then entries.
4. Test hook: export `Palette` with an optional `initialQuery?: string` prop (default "") so static-markup tests can render a filtered state. If the implementer prefers, export an inner `PaletteBody` instead; either is fine, but no DOM library is to be added (stack rule).
5. Rules: R1 (ui imports lib via `@/`, no server code), R3/R5 apply; copy only in `roomlayout.ts` (D36); run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Hotspot: `Palette.tsx` and `src/ui/copy/roomlayout.ts` will also be edited by SIM-075 (room floor picker in the same side panel), built after this one in batch 2026-11-30-2; SIM-075 should rebase onto this change. SIM-072/SIM-073 do not touch Palette.tsx (per the orchestrator); `roomlayout.ts` copy may still be touched by them, so keep additions inside `editor.palette` to minimise conflict.
- Group-name match shows the group's entries: taken from the ticket (planner default).
- Match is a plain substring of the folded name (not word-prefix), consistent with the Map items search style.
- Search matches the displayed catalog name only, not the internal sprite key.
- Query is not persisted across page loads or editor reloads.
- Open questions for Ming, none blocking, each with the default the implementer uses:
  1. Should Escape in the box with an empty query do anything (e.g. blur)? Default: no, ignore.
  2. Show a result count ("3 items")? Default: no, not in scope.
  3. Match on seat/fixture internal key as well as name? Default: name only.

## Blocking questions
None.

## Split proposal
None. Expected diff is well under 400 lines.
