## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed commit `a5700fdc` only (`git show a5700fdc`), on branch `claude/optimistic-johnson-fhsyfz`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2407 files).
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2291 files, no violations".
- `pnpm test` — exit 0, Test Files 901 passed | 1 skipped (902); Tests 9391 passed | 7 skipped (9398). Matches impl-log.
- `pnpm build` — exit 0 (impl-log said it was not run; the reviewer ran it, green).
- `pnpm test:db` — CI only; not applicable (no DB change).

### Regression evidence (BUG ticket)
The commit's `LoungePanel.test.tsx` and `MusicPanel.test.tsx` were run in a throwaway worktree on `a5700fdc^` (pre-fix
code): 6 failed / 56 passed. The failures were `MusicPanelView dialog width › dialog is wider than max-w-md…`, the 4
`LoungePanelView queue search` cases, and the adjusted uploader count case (expected). All of them pass on `a5700fdc`.

### Browser check (reviewer, one-off harness, not committed)
The harness rendered `MusicPanelView` with `LoungePanelView` in the `lounge` slot via `renderToStaticMarkup`, using
11 queue items with long Vietnamese and English titles, artists or no artist, and uploaders, as Admin. Each render was
written to HTML with the CSS from this `pnpm build` (`.next/static/chunks/*.css`) and measured in Chromium (Playwright).
- 1550×1780 and 1024×900: dialog 737 px wide. Every queue row has a 1-line title and a 1-line meta. Row height is
  59 px, or 74 px for the head row with the "Now playing" badge (11 rows in ~650 px; before the fix, 5–6 lines per
  row). No horizontal scroll.
- 390×844: dialog 336 px (the full-width calc), with 1-line title and meta and no horizontal scroll.
- Query "tinh ha": 1 row ("TINH HÀ…"). Query "zzz": no list, "No queued track matches." shown.
- Not verified in a live, hydrated page: typing into and clearing the field (it is wired to a plain `useState`), and
  clicking Remove/Skip while filtered (verified by code and tests: handlers keyed by `item.id`, `data-item-id` and the
  aria-label belong to the shown item).

### Acceptance criteria
- [x] The regression test fails on main and passes after. Evidence: the pre-fix run above;
  `LoungePanel.test.tsx › queue search renders a field and filters rows…` and
  `MusicPanel.test.tsx › dialog is wider than max-w-md on wide viewports…`.
- [x] At ≥ 1024 px, a long-title row with an uploader takes at most two lines. Evidence: the browser measurement above
  (title 1 line, meta 1 line at 1024 and 1550) and `LoungePanel.test.tsx › queue row is two lines…`.
- [x] Search filters by title or artist; no match shows a message; clearing restores; Remove/Skip act on the right
  item. Evidence: `queue-filter.test.ts` (3 cases, including NFD and null artist) and
  `LoungePanel.test.tsx › no match…` / `› filtered rows keep remove target and skip`. Clearing means `query=""`, and
  `filterQueue` returns every item for a blank query. Real positions come from `index` (`LoungePanel.tsx:212`,
  `:230`, `:254`).
- [x] Phone viewport keeps a full-width dialog. Evidence: `MusicPanel.tsx:105` keeps
  `w-[calc(100%_-_2*var(--space-5))] max-w-md` and adds only `lg:max-w-3xl`; the test asserts both; 336 px at 390.
- [x] All checks pass. Evidence: see Checks.

Ming verification after merge (carry to the PR):
- Desktop in production: rows are about two lines, and "tinh ha" finds "TINH HÀ".
- Phone: the dialog is full width.

### Scope
The files changed match the plan's file list (`queue-filter.ts/.test.ts`, `LoungePanel.tsx/.test.tsx`,
`MusicPanel.tsx/.test.tsx`, `copy/music.ts`), plus the ticket work files. No High path is touched. The two adjusted
existing assertions in `LoungePanel.test.tsx` (uploader count 4 to 6; `truncate` check scoped after `</ol>`) follow from
the new row markup and are justified in impl-log.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `filterQueue` is in `src/lib/music` and imports only `@/lib/search/fold`, and the UI imports it
through `@/`; check:layers is green. D36: new copy is in `src/ui/copy/music.ts`. R5: new logic has tests. R2, R3, R6 and
R7 do not apply.

### Blockers from review agents
None.

### Nits (do not block)
- `MusicPanel.tsx:105`: `lg:max-w-3xl` sits between `overflow-hidden` and `rounded-2xl`. Placing it next to
  `max-w-md` would read better (oxfmt does not sort classes).
- `copy.queueFiltered` ("n of m tracks") is rendered (`LoungePanel.tsx:185-187`) but no test asserts it.
- The full meta string is computed twice per row (`queueMeta(item)` for the `title` and the text). This is negligible.

### Follow-ups (out of scope)
- On phones (≈390 px) and on desktop, the merged meta line is clipped on every row: on desktop the "Uploaded by … on
  date" tail is cut, and on phone only the artist and part of "Added by" show. The full text stays in the DOM (screen
  readers) and in `title`, but `title` is not reachable on touch, so phone users can no longer see who added a track,
  the duration or the uploader. This is what the ticket scope asked for ("both clipped"). If Ming wants this
  information on phones, a follow-up could let the meta wrap below `lg:` (e.g. `lg:truncate` instead of `truncate`).
- Spec PRE-15 "Queue panel" does not mention the queue search (flagged in the ticket); add a spec line if Ming wants it
  recorded.
