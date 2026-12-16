# BUG-032: Music lounge modal is too narrow: queue rows wrap to 5–6 lines and the queue cannot be searched

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | production (unknown version, 2026-12-16) |
| Introduced in | unknown (present in v0.4.5; the repo history before 2026-12-13 is squashed) |
| Depends on | — |
| Needs Ming | Confirm the queue search is a client-side filter of the lounge panel (see Notes) |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/480 |

## Report
Ming, 2026-12-16: "modal này quá nhỏ, Mở rộng nó để mỗi row bài hát hiện ngắn lại, và cho phép search theo tên bài hoặc
ca sĩ" (this modal is too small; widen it so each song row is shorter, and allow searching by song title or artist).

Screenshot (not committed): the "Music lounge" dialog on the check-in map, about 400 px wide. The now-playing card at
the top, then "Queue · 11 tracks". Each queue row stacks: title (long titles wrap to 2–4 lines), artist or "No
artist", "Added by <name> · <duration>", and "Uploaded by <name> on <date>, <time>" wrapping to 2 lines, with "Remove"
on the right. Only about 5 of the 11 tracks fit in the viewport; the map behind has plenty of free width.

## Environment
- Production, desktop browser, viewport about 1550 × 1780 (screenshot at 0.5 scale); signed in as an Admin (Remove
  shown on every row).

## Steps to reproduce
1. Open the check-in view of a music lounge room whose queue holds about 10 tracks with long titles.
2. Open the music panel (lounge queue button or the jukebox on the map).

## Expected
- On a desktop viewport the dialog is wide enough that a queue row takes about two lines: title (one line, clipped
  with the full title still available) plus one meta line (artist · added by · duration · uploaded by and date).
- A search box above the queue filters the queue by song title or artist (case- and diacritic-insensitive, so
  "tinh ha" finds "TINH HÀ"); an empty result shows a short message; clearing the box shows the whole queue.
- Narrow (phone) viewports keep the current full-width layout.

## Actual
- The dialog is capped at `max-w-md` (28 rem ≈ 448 px), so each queue row takes 5–6 lines and the queue needs long
  scrolling.
- There is no way to search or filter the queue.

## Root cause
**Confirmed** (from the code; the layout is a fixed width cap, not data-dependent):
- `src/ui/music/MusicPanel.tsx:105` — the `<dialog>` class has `max-w-md`, for both the jukebox and the lounge body.
- `src/ui/music/LoungePanel.tsx:199-216` — each queue row is a vertical stack of four separate lines (title, `Artist`,
  "Added by · duration", `Uploader`); the title uses `CLIP` (`[overflow-wrap:anywhere]`, wraps, no line clamp) and
  `Uploader` (`LoungePanel.tsx:95-98`) uses `break-words`, so in 448 px every long field wraps.
- `src/ui/music/LoungePanel.tsx:180` — the queue `<ol>` renders `v.items` as is; there is no filter input. (The "Add
  track" picker already searches the library by title and artist, spec PRE-15 "Queue panel"; the queue itself does
  not.)

## Scope
- Widen the music panel dialog on wide viewports (lounge body at least; the jukebox body may share it).
- Compact queue row: title on one line, the meta fields merged into one line, both clipped with the full text kept
  for screen readers / title.
- A client-side search field over the queue (title or artist, NFC + case + diacritic folding), with the copy in
  `src/ui/copy/music.ts`. Queue order, the now-playing card and actions (Remove, Skip) are unchanged; a filtered row
  keeps its real queue position number.

## Out of scope
- Server or API changes (the queue DTO already carries title and artist).
- The "Add track" picker and "My uploads" lists.
- The jukebox playlist layout beyond what the shared width change gives it.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) —
  e.g. a `LoungePanel.test.tsx` case that the queue renders a search field and that typing an artist or a title
  without diacritics leaves only the matching rows, with their real positions; and a `MusicPanel.test.tsx` case that
  the dialog no longer uses `max-w-md` on wide viewports.
- [ ] On a ≥ 1024 px viewport, a queue row with a long title and an uploader shows in at most two lines.
- [ ] Search by title or artist filters the queue; no match shows an empty-result message; clearing restores the
  queue; Remove and Skip still act on the right item while filtered.
- [ ] Phone viewport keeps a full-width dialog.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/music/MusicPanel.tsx`, `src/ui/music/LoungePanel.tsx`, `src/ui/copy/music.ts`, tests beside them.
  Reuse the normalisation the track picker uses for its title/artist search if there is one (`TrackPicker`).
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that
  level cannot see the bug.
- Spec: PRE-15 "Queue panel" does not list a queue search; this adds one inside the panel only (not the app search,
  which the spec keeps music out of). Flag to Ming if this needs a spec line.

## Notes / answers from Ming

## Handoff

### 2026-12-16 — claude — DONE
- Agent calls: planner×1 sonnet, implementer×1, reviewer×1 (token counts per call not reported to the orchestrator).
- Done: Widened the lounge panel (lg:max-w-3xl), compact two-line queue rows, client-side queue search with real positions. Batch PR https://github.com/mmlabs-online/simap/pull/480 (with BUG-032, BUG-033, BUG-034, SIM-213).
- In progress / next: Ming checks the panel on desktop and phone after merge.
- Gotchas: Vitest cannot see wrapping; reviewer measured with Playwright (737 px dialog at ≥1024 px, 336 px at 390 px). Phone meta line is truncated (follow-up).
