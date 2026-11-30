# SIM-074: Search the "Add items" palette in the room layout editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/175 |

## Goal
Let an Admin find an item in the layout editor's "Add items" palette by typing part of its name, instead of scrolling
through every group.

## Scope reference
- `docs/spec-v1.md` LAY-03 (the editor's "Add items" palette is the org's map item catalog: items shown in palette,
  under the Admin's group names and order, with the Admin's item names), LAY-05 (editor controls, desktop only).
- Ming, 2026-11-30: allow searching items on the room layout edit page.
- No spec conflict: the spec does not mention a palette search; filtering only narrows what the palette shows.

## Scope
- A search box at the top of the palette (`src/ui/roomlayout/Palette.tsx`) with an accessible label and a clear
  button.
- Typing filters entries by item name (case- and diacritic-insensitive, reusing `src/lib/search/fold.ts`); a match on
  the group name also shows that group's entries (planner default). Groups with no match are hidden; group order and
  entry order stay as in the catalog.
- No match: a short "No items match" line in the palette.
- The armed tool stays armed while the filter changes, even when its entry is filtered out.
- The filter is a pure function in `src/lib/layout-editor/` with unit tests; UI copy in `src/ui/copy/roomlayout.ts` (D36).

## Out of scope
- The Map items page (`/map-items`, already has search), catalog order or names, the place tool, the canvas.

## Acceptance criteria
- [ ] The palette shows a labelled search box; typing filters the entries by name, ignoring case and Vietnamese
      diacritics, and hides groups with no match.
- [ ] Typing a group name shows that group's entries.
- [ ] An empty query shows the full palette in catalog order; no match shows "No items match".
- [ ] Clearing the box (button or Escape) restores the full palette; an armed tool stays armed through filtering.
- [ ] The search box and filtered list work by keyboard (Tab reaches the box and then the entries).

## Technical notes
- Files: `src/ui/roomlayout/Palette.tsx`, `src/lib/layout-editor/palette.ts` (or a new `palette-filter.ts`),
  `src/ui/copy/roomlayout.ts`, tests next to them.
- Escape in the box must not reach the editor's keyboard shortcuts (R rotate, Delete, undo): typing in the box must
  not rotate or delete selected items. Check the editor's key handler ignores events from inputs.

## Test plan
- Unit: filter by name, by group, diacritics/case, empty query, no match, order preserved.
- Component: typing narrows the list; R / Delete typed in the box do not act on the canvas; armed tool kept.
- Manual: desktop editor with a large catalog.

## Notes / answers from Ming
- 2026-11-30 Ming: allow searching items on the room layout edit page.
- 2026-11-30 Ming (batch 2026-11-30-2): "(b)" — Plan approved (2026-11-30, batch 2026-11-30-2). No merge approval given; questions answered by default (none changed). Batch questions 1–4: defaults.

## Handoff

### 2026-11-30 — claude — PLANNING (plan READY, waiting for approval)
- Agent calls: 1 (planner×1 sonnet, ~33k total, 18 tool uses)
- Done: fast-lane plan (no consult), batch 2026-11-30-2 with --plan-only; predicted tier medium.
- In progress / next: Ming answers the approval round (plan + "cho merge"), then `/run-batch --resume` builds it.
- Gotchas: SIM-075 shares LayoutEditor.tsx and copy/roomlayout.ts with this ticket; build this one first.

### 2026-11-30 — claude — DONE (waiting for Ming to merge)
- Agent calls: 2 this run (implementer×1 31k, reviewer×1 59k); with the earlier planner×1 sonnet 33k: 3 calls, ~123k total.
- Done: attempt 1 PASS (browser check of the real LayoutEditorPage in Playwright); PR #175.
- In progress / next: no "Merge approved" from Ming in batch 2026-11-30-2, so the batch stops at WAITING-MERGE. Ming merges #175 (or says "cho merge SIM-074"), then `/run-batch --resume` builds SIM-075.
- Gotchas: palette harness in the session scratchpad `pal/`.
