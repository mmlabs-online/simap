Status: READY

# Plan — BUG-032: Music lounge modal is too narrow: queue rows wrap to 5–6 lines and the queue cannot be searched

## Scope summary
Scope source is the bug report in `work/tickets/BUG-032/ticket.md` (fast lane, no consult). Quoted:
- "On a desktop viewport the dialog is wide enough that a queue row takes about two lines: title (one line, clipped with the full title still available) plus one meta line (artist · added by · duration · uploaded by and date)."
- "A search box above the queue filters the queue by song title or artist (case- and diacritic-insensitive, so "tinh ha" finds "TINH HÀ"); an empty result shows a short message; clearing the box shows the whole queue."
- "Narrow (phone) viewports keep the current full-width layout."
- Scope: "a filtered row keeps its real queue position number"; "Queue order, the now-playing card and actions (Remove, Skip) are unchanged."
- Ming's answer to the open "Needs Ming" point: the queue search is a client-side filter inside the lounge panel only (not the app search). No spec change is needed beyond what the ticket states.

Root cause confirmed:
- `src/ui/music/MusicPanel.tsx:105` has `max-w-md` (448 px) on the `<dialog>`.
- `src/ui/music/LoungePanel.tsx:200-218` stacks four lines per row. The title uses `CLIP`, which wraps, and `Uploader` (`:95-98`) uses `break-words`.
- `src/ui/music/LoungePanel.tsx:180-246` renders `v.items` unfiltered.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main` before the fix and passes after | `pnpm test src/ui/music/LoungePanel.test.tsx src/ui/music/MusicPanel.test.tsx src/lib/music/queue-filter.test.ts`. Run the new cases against the unfixed code: they fail (no search input, `max-w-md` present). |
| 2 | On a ≥ 1024 px viewport a long-title row with an uploader shows in at most two lines | Test: `LoungePanel.test.tsx › queue row is two lines: title and one merged meta line`. The row has one title element and one meta element, and the merged meta element holds artist, added by, duration and uploader. Both elements carry a single-line truncation class (`truncate`) plus a `title` attribute with the full text. The dialog test covers the width. Local run at ≥ 1024 px: row height is about two lines. |
| 3 | Search by title or artist filters; no match shows a message; clearing restores; Remove and Skip act on the right item while filtered | `queue-filter.test.ts` (pure filter), `LoungePanel.test.tsx › filtered queue …` (rows, real positions, empty message, `data-item-id` and the remove `aria-label` belong to the matching item, Skip only on the head row when it is shown). |
| 4 | Phone viewport keeps a full-width dialog | `MusicPanel.test.tsx › dialog keeps the full-width calc width class`: the class `w-[calc(100%_-_2*var(--space-5))]` is still on the dialog and the wide cap is applied only behind a `lg:` / `md:` prefix. |
| 5 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Open the lounge panel in production on a desktop browser. Rows should be about two lines and the search box should work with "tinh ha" against "TINH HÀ".
- Open it on a phone. The dialog should be full width.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/queue-filter.ts` (new) | Pure `filterQueue(items, query)`. It returns `{ item, index }[]`, where `index` is the real 0-based queue position. It matches on `foldText` of title or artist, reusing `foldText` from `@/lib/search/fold` (the same fold as `searchTracks`). A blank query returns all items. | Pure logic first (rule 6). Keeps real positions. | No |
| `src/lib/music/queue-filter.test.ts` (new) | Unit tests, see below. | R5 | No |
| `src/ui/music/MusicPanel.tsx` (`:105`) | Replace `max-w-md` with `max-w-md lg:max-w-3xl` (about 768 px). The `w-[calc(100%_-_2*var(--space-5))]` part stays, so phones are unchanged. | Root cause 1. The jukebox body shares the width. | No |
| `src/ui/music/LoungePanel.tsx` | (a) New prop `queueSearch: { query: string; onQuery: (q: string) => void }` on `LoungePanelViewProps`. (b) A search `<input type="search">` with label above the `<ol>`, shown when the queue is non-empty, styled like `TrackPicker`. (c) Rows come from `filterQueue(v.items, query)`. The position number, `head` (`index === 0 && v.playing`), the `position(i+1, total)` sr text and Skip all use the real index. (d) When the filter yields none, render `copy.queueNoMatch` instead of the `<ol>`. (e) Compact row: title line with `truncate` and `title=` (same for the meta line); meta is one line, `artist · added by · duration · uploader`. (f) The `LoungePanel` wrapper (about `:640`) holds `useState("")` for the query and passes `queueSearch`. The count shows "n of m" or `queueCount(m)` unchanged when the query is blank. | Root causes 2 and 3 | No |
| `src/ui/music/LoungePanel.test.tsx` | Add the cases below and add `queueSearch` to the `props()` helper. | R5 | No |
| `src/ui/music/MusicPanel.test.tsx` | Add the dialog width cases. | R5 | No |
| `src/ui/copy/music.ts` (`lounge:` block near `:73`) | Add `queueSearchLabel` ("Search the queue"), `queueSearchPlaceholder` ("Title or artist"), `queueNoMatch` ("No queued track matches."), and optionally `queueFiltered(n, m)`. | D36: UI copy lives in `src/ui/copy/<feature>.ts`. | No |

No file here matches a High path. This is a non-gated ticket.

## Data model / migration
None.

## API contract
None. The queue DTO already carries title and artist.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `LoungePanel.test.tsx › queue search renders a field and filters rows by artist or diacritic-free title, keeping real positions` (**regression test, written first, fails before the fix**). Renders `LoungePanelView` with 3+ items such as "TINH HÀ" / "Art 2" and `queueSearch.query = "tinh ha"`. | Search field present; only matching rows are rendered; the row's position number is its real position (for example 3, not 1). |
| `MusicPanel.test.tsx › dialog is wider than max-w-md on wide viewports and stays full width on phones` (**regression test**) | The class list no longer has a bare `max-w-md`; it has `lg:max-w-…`; it still has the `w-[calc(…)]` width. |
| `queue-filter.test.ts › matches title or artist, case- and diacritic-insensitive` | "tinh ha" finds "TINH HÀ"; match by artist; NFD query vs NFC data. |
| `queue-filter.test.ts › blank or whitespace query returns everything with real indexes` | Empty-query edge case. |
| `queue-filter.test.ts › null artist is skipped without error; no match returns []` | Null and empty edge cases. |
| `LoungePanel.test.tsx › no match shows the no-match message and no list; empty queue shows no search field` | Empty-result message; the existing empty queue is unchanged. |
| `LoungePanel.test.tsx › filtered rows keep remove target and skip` | Remove button `data-item-id` and `aria-label` match the filtered item. The head row keeps the "now playing" badge and Skip when it matches, and has neither when it is filtered out. |
| `LoungePanel.test.tsx › queue row is two lines` | One title element and one merged meta element, both truncated, with `title=`. The uploader text is inside the meta line. |
| Existing `LoungePanel.test.tsx` queue tests (`:124-144`) | Must still pass (order, adder, duration, `aria-current`, count, `position(2, 3)`). |

## Approach
1. Write the failing regression tests first (LoungePanel search, MusicPanel width) and confirm they fail on the current code.
2. Add `src/lib/music/queue-filter.ts` using `foldText` (R1: lib only, no server import) with its tests.
3. Add the copy strings.
4. `MusicPanel.tsx:105`: widen with a breakpoint-prefixed cap. Check that the lounge body and the jukebox body both still fit (the jukebox layout is otherwise unchanged).
5. `LoungePanel.tsx`: add the `queueSearch` prop and field, filter, real-index rendering, empty message, and the compact two-line row. Keep the Remove and Skip handlers keyed by `item.id`, and keep the `data-item-id` focus logic in `useLoungePanel.ts:98` working (the DOM still has the matching ids). If a Remove empties the filtered result, the existing focus fallback applies.
6. Run all checks; check the local run at 1024+ px and at about 390 px (`pnpm dev`).

Rules: R1 (the filter is in `lib`, the UI imports it through `@/`), R4 (nothing outside the list), R5 (tests plus green checks). R2, R6 and R7 do not apply (no schema, no server, no endpoint).

## Specialist input used
None (fast lane).

## Assumptions
- The search is client-side and lives in the `LoungePanel` wrapper's state, so it resets when the panel unmounts. Not persisted.
- `lg:max-w-3xl` (768 px) is the chosen cap. It is wide enough for a two-line row and still leaves the map visible. The implementer may pick a nearby value if the local run shows clipping, and records it in impl-log.
- The queue search box shows only when the queue is non-empty.
- When filtered, the sr-only position text keeps "n of total" with the real total.
- The test level is the Vitest `renderToStaticMarkup` SSR render, which cannot see real line wrapping. The two-line outcome is checked through the structure and truncation classes in the unit test and through the local browser run. The implementer records that run in impl-log as the one-off scripted/visual check.
- Hotspots: `LoungePanel.tsx`, `MusicPanel.tsx` and `src/ui/copy/music.ts` may be edited by other open music tickets. I did not check the board, so the orchestrator should expect a possible rebase.

## Blocking questions
None. The "Needs Ming" point is answered: client-side filter inside the lounge panel only.

## Split proposal
None. About 150-250 changed lines including tests.
