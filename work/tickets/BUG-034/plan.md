Status: READY

# Plan — BUG-034: Layout editor "Add items" palette shows a preview image only for seats, not for decoration items

## Scope summary
Bug report (ticket.md, Expected): "Every fixture (decoration) row shows a small preview of its art before its name, the same size and style as the seat rows, using the org catalog's art (custom image when set, else the library sprite)."
Scope: "Draw an `ItemSwatch` before each fixture row's name, from the same catalog row the map draws (custom image or library sprite, first frame / south-facing for directional items), fitted into the seat preview's box; an empty slot of the same size when the art is missing or still loading, so names stay aligned."
Out of scope: Map items catalog page, sprite browser, palette search/grouping/ordering.

Root cause confirmed: `src/ui/roomlayout/Palette.tsx:173-181` renders `<SeatPreview>` only when `e.set` is present; fixture entries (`kind: "fixture"`, `sprite` = catalog key) get nothing. `ItemSwatch` (`ItemSwatch.tsx:34-71`) already draws any catalog item in a fixed 24px box (`SWATCH = 24`, same as the seat preview's `size-6` empty slot) and uses `item.art.s` (south-facing, first frame), so tall/wide items are fitted by `FramePreview box={SWATCH}` / canvas `drawImage(…, SWATCH, SWATCH)`.

Data check (ticket technical note): `previewItems` is `artItems = editorItems(state.layoutItems, state.palette)` (`LayoutEditor.tsx:113-116`, passed at `:343`). `editorItems` (`editor-state.ts:96-101`) merges all palette catalog rows with layout rows, so every shown fixture's row is present. No change to `LayoutEditor.tsx` needed.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | `pnpm test src/ui/roomlayout/Palette.test.tsx`; run against `main` without the Palette change: the new "fixture row preview" case fails |
| 2 | Fixture row shows a preview before its name (custom image else library sprite), same size as seat rows; seat rows unchanged; tall/wide items stay in the box | Tests below; existing seat tests in `Palette.test.tsx` / `LayoutEditorViews.test.tsx` still pass; box is the existing 24px `ItemSwatch` (no new sizing) |
| 3 | All checks pass | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` |

## Ming verification after merge
Open a room layout editor as Admin in production: every fixture row in "Add items" shows its small picture (custom image where set), names stay aligned, tall/wide items (e.g. cabinet, bin) stay inside the box.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/Palette.tsx` | Add small `FixturePreview` (beside `SeatPreview`): find the catalog row in `previewItems` by `builtinKey === entry.sprite`; render `ItemSwatch` (wrapped `aria-hidden`, `mr-2`), else an empty `inline-block size-6 mr-2` slot. Render it for `!e.set` entries at the `{e.set && …}` site (~line 173) | Root cause | No |
| `src/ui/roomlayout/Palette.test.tsx` | New tests (below) | Regression test | No |

`ItemSwatch.tsx` and `LayoutEditor.tsx`: no change expected. If the implementer finds a fit problem, record why in impl-log before touching `ItemSwatch.tsx`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `Palette.test.tsx › fixture row with a catalog row renders an ItemSwatch preview` (FIRST; fails before the fix). Render with a fixture entry, `previewItems` holding a `LayoutItem` for its key with `art.s.hasImage: true`, and a `catalogImages` stub whose `source()` returns an image source; assert markup contains a `<canvas` inside that row's button before the name (static markup). If a canvas stub is awkward, use a stub atlas and assert the `FramePreview` output instead | Bug regression |
| `Palette.test.tsx › fixture row without art renders the empty slot` | Entry whose key is missing from `previewItems` (and one with no atlas/image): row contains `size-6` empty slot, no `<canvas`, name still present | Alignment, missing/loading art |
| `Palette.test.tsx › seat rows keep their SeatPreview` | A seat-set entry still renders the seat preview; fixture preview not duplicated on seat rows | Seat rows unchanged |

## Approach
1. Write the regression test first and confirm it fails on current code.
2. Add `FixturePreview` in `Palette.tsx`, reuse `ItemSwatch` with `atlas`, `catalogImages`, `label={entry.sprite}` (no `override`).
3. Render it for non-set entries; keep the button's flex layout so names align.
4. Run checks. Rules: R1 holds (ui imports only ui/lib); UI copy unchanged (previews are `aria-hidden`, no new strings).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Directional items: `ItemSwatch` uses `item.art.s` (south-facing), matching the ticket.
- Hotspot: `Palette.tsx` / `Palette.test.tsx` may be touched by other open ticket(s); not checked beyond this ticket (fast lane) — orchestrator to expect a possible rebase.
- Size XS, well under 400 lines.

## Blocking questions
None.

## Split proposal
None.
