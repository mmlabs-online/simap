Status: READY

# Plan — BUG-025: Check-in "Online" list rows look cluttered (uneven widths, wrapping seat codes, redundant status)

## Scope summary
Bug report (ticket.md, Ming 2026-12-10): "thay đổi UX chỗ này, xấu quá". Expected: "A clean, even list: every row the same width with the thanks action inside the row, the seat code never broken mid-code, a compact one- or two-line layout, and no repeated information."

Scope (ticket.md): "Restyle the Online list rows in `WhosHere.tsx` (and copy in `src/ui/copy/` if labels change) ... Keep the accessible names, focus-on-map click, disabled 'not on map' rows, status (PRE) line and thanks behaviour. Spec line in PRE 'Who's here' / PRE-08 updated if what each row shows changes." Out of scope: presence API/data, Chat tab, map, kudos rules.

Root cause confirmed (read `src/ui/checkin/WhosHere.tsx`):
- l. 63 + 74: with `thank` the `li` is `flex gap-2` and the bordered card is `min-w-0 flex-1`, while `ThanksButton` (l. 101-106) sits outside the card, so rows with a thanks button are narrower.
- l. 81-85: meta line has no nowrap/truncate, so "THEATER-07" breaks at the hyphen.
- l. 96-99: "Checked-in" chip repeated on each row, though the tab only lists present members.

Spec conflict to flag: `docs/spec-v1.md` l. 1536-1539 says each card has "source, and a present marker that is not colour alone". The chosen layout changes both (see Approach), so the spec line is amended in this ticket (ticket scope allows it); Ming reviews in the PR. Also D101 (2026-12-02) introduced the "Checked-in" label; this ticket supersedes the visible label only.

Chosen row layout (default, no question to Ming; no ux consult: fast lane, Size S, Gate none):
```
+--------------------------------------------------+
| [head]  Name (truncate, semibold)         [thanks] |
|  (dot)  THEATER-07 · 20:14   (nowrap, truncate)    |
|         [status icon + label]  (only if set)       |
+--------------------------------------------------+
```
- The `li` becomes the card (border, rounded-lg, bg-surface, `flex items-center`), always full width. The row button is `min-w-0 flex-1`, borderless inside it; the Thanks icon button is the last flex child inside the same card.
- Meta line: `seatCode · time` in one `whitespace-nowrap` seat span plus the time; the line itself `truncate`. Source: "Self" is dropped (default, noise); "Third-party" is still shown when `source === "provider"`. "Not on the map" hint stays on the meta line (shown after the time).
- "Checked-in" text chip removed. Present marker is kept as a small green dot on the head corner plus visually hidden (`sr-only`) text `presenceCopy.present`, so the marker is still not colour alone for assistive tech, and the tab label already counts present members for sighted users.
- Status line (PRE-10) unchanged.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after (ticket AC 1) | `pnpm test src/ui/checkin/WhosHere.test.tsx` › "WhosHere layout (BUG-025)"; run the new tests against `main` code (git stash of WhosHere.tsx) to see them fail |
| 2 | Every row same width, thanks action inside the row | Test: for rows with and without thanks, the `li` carries the card classes (`border`, `rounded-lg`) and the Thanks button markup is inside that `li`; the row button has no width differing by `thank` |
| 3 | Seat code never broken mid-code | Test: seat code is inside an element with `whitespace-nowrap` |
| 4 | No repeated info: no visible "Checked-in" chip per row; "Self" not shown | Test: visible text excludes `Checked-in` outside `sr-only`; "Self" absent, "Third-party" present for provider rows |
| 5 | Accessible names, focus click, disabled not-on-map rows, status line, thanks behaviour kept | Existing WhosHere tests (adjusted only where markup moved) pass |
| 6 | Screenshot at side-panel width (~300 px) in impl-log (ticket AC 2) | Implementer runs `pnpm dev`, captures the Online tab with 2 members (one thankable) and attaches path in `impl-log.md`; reviewer opens it |
| 7 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
Look at the Online tab on a real phone width (390 px) and the desktop panel; confirm the layout is acceptable (ticket: "Ming reviews it in the PR").

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/WhosHere.tsx` (l. 57-110) | `li` becomes the card; button borderless `flex-1`; Thanks inside the card; nowrap meta; drop chip, add dot + sr-only text; omit "Self" | Root cause l. 63, 74, 81-85, 96-99 | No |
| `src/ui/checkin/WhosHere.test.tsx` | Add regression tests first; adjust tests "each row is a card button" (l. 61-70, border moves to `li`, visible "Checked-in" text becomes sr-only), "without thank ... w-full" (l. 126-130), "Self" assertion (l. 56) | Markup moved | No |
| `src/ui/copy/presence.ts` | Only if needed: keep `present` (now sr-only); no new strings expected | D36 copy rule | No |
| `docs/spec-v1.md` l. 1536-1539 | Amend: card shows head, name, seat code, check-in time, source only for third-party check-ins, a present marker (dot with screen-reader text; the Online tab label counts present members), thanks action inside the card | Row content changes; spec wins | No |

`src/ui/kudos/ThanksButton.tsx` is used as is (`variant="icon"`, 44 px); no change expected.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `WhosHere.test.tsx` › WhosHere layout (BUG-025) › "the Thank button is inside the same card as the row button, and every `li` is the full-width card" (FIRST; regression, fails before fix) | Root cause l. 63/74/101: Thanks `ThanksButton` markup within the `li` that has `border`/`rounded-lg`; no `li` without that card class; row button has no `border` (card is the `li`) |
| same › "the seat code sits in a whitespace-nowrap element" (regression) | Root cause l. 81-85, with a hyphenated code like `THEATER-07` |
| same › "no visible Checked-in chip and no Self label; Third-party still shown" | Redundant info; strip `sr-only` spans before asserting |
| same › "a present marker with screen-reader text stays" | Spec "not colour alone" kept |
| existing tests (status, aria-label, disabled not-on-map, Vietnamese name, empty/loading/error/stale, Thanks hidden on own row, unnamed label) | Behaviour kept |

## Approach
1. Write the new tests first; confirm they fail on current `WhosHere.tsx` (record in impl-log).
2. Restructure the row markup as in the layout above (Tailwind v4 tokens already used in the file; keep `min-h-control`, global focus ring, no `focus-visible:` class per existing test).
3. Keep `aria-label` of the row button (`presenceCopy.focusLabel`), `disabled={!row.focusable}`, and `<time dateTime>`.
4. Update the old tests that asserted the removed markup; amend the spec line.
5. Run all checks; capture the screenshot at ~300 px.

Rules: R1 (UI imports only ui/lib; no new imports), R3/R6/R7 not touched, R4 stay inside the files above.

## Specialist input used
None (fast lane: Size S, Gate none, no consult).

## Assumptions
- Layout default chosen by the planner as Ming asked; dropping the "Self" label and the "Checked-in" chip is part of that choice and is reviewed in the PR. If Ming wants either back, it is a one-line change.
- Spec amendment accepted as part of this ticket (ticket scope allows it); no new decision entry needed beyond noting it in the PR.
- Hotspots: `WhosHere.tsx`/`presence.ts` may be touched by other open PRE/kudos tickets; none known as IN_PROGRESS in this plan (board not re-read); expect a trivial rebase at most.
- Test level: Vitest with `renderToStaticMarkup` (same as the existing file); it can see class names and structure, so no one-off scripted check is needed. Visual result is covered by the screenshot.

## Blocking questions
None.

## Split proposal
None. Estimated change well under 150 lines.
