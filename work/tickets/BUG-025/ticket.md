# BUG-025: Check-in "Online" list rows look cluttered: uneven card widths, wrapping seat codes, redundant status

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | unknown (current `main`) |
| Introduced in | unknown (PRE-01 "Who's here" list; thanks button added by the kudos tickets) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/418 |

## Report
Ming, 2026-12-10: "thay đổi UX chỗ này, xấu quá" (change the UX here, it is too ugly).

Screenshot: the check-in side panel, "Online 2" tab selected (next to "Chat"). Two member cards, each with a pixel
head, a bold name, a grey meta line "<SEAT> · <time> · Self" and a green dot "Checked-in" at the right. The first card
(no thanks button) is full width; its meta line wraps after the time. The second card (Ming) is narrower because a
hand-with-heart thanks icon sits outside the card on its right; its seat code breaks across lines ("THEATER-" / "07 ·
20:14" / "· Self") and the row is three lines tall. Lots of empty space below.

## Environment
- Check-in view, side panel Online tab; desktop, narrow side panel (~300 px). Likely worse on mobile.

## Steps to reproduce
1. Two or more members check in to the same room; one of them can be thanked (kudos on).
2. Open the check-in view → side panel → Online.

## Expected
- A clean, even list: every row the same width with the thanks action inside the row, the seat code never broken
  mid-code, a compact one- or two-line layout, and no repeated information. Exact layout decided by the ux consult
  and approved by Ming at PLAN.

## Actual
- Uneven row widths, seat code and meta line wrap awkwardly, a "Checked-in" chip repeated on every row of a list that
  only holds checked-in members, and the "Self" source label adds noise.

## Root cause
**Confirmed** (code read + screenshot) in `src/ui/checkin/WhosHere.tsx`:
- l. 63 and 74: when `thank` is set the `li` is `flex gap-2` and the card is `min-w-0 flex-1`, while `ThanksButton`
  (l. 101–106) is rendered outside the card, so rows with a thanks button are narrower than rows without.
- l. 81–85: the meta line (seat · time · source) has no `whitespace-nowrap`/truncation, so in the narrow panel it
  wraps inside the seat code at the hyphen.
- l. 96–99: the green "Checked-in" (`presenceCopy.present`) chip takes fixed width on every row although the Online
  tab lists only present members (the tab label already counts them).

## Scope
- Restyle the Online list rows in `WhosHere.tsx` (and copy in `src/ui/copy/` if labels change): even widths with the
  thanks action inside the row, no broken seat codes, less redundant text. Keep the accessible names, focus-on-map
  click, disabled "not on map" rows, status (PRE) line and thanks behaviour.
- Spec line in PRE "Who's here" / PRE-08 updated if what each row shows changes.

## Out of scope
- Presence API/data, the Chat tab, the map, kudos rules.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. a `WhosHere`
  test asserting the thanks button renders inside the same row container as the member card at full width, and the
  seat code is in a no-wrap element).
- [ ] The expected behaviour above holds (screenshot at the side-panel width in impl-log).
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/checkin/WhosHere.tsx`, its tests, `src/ui/kudos/ThanksButton.tsx` (variant use only),
  `src/ui/copy/` presence copy, `docs/spec-v1.md` if row content changes.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that level cannot see the bug.

## Notes / answers from Ming
- 2026-12-10: "xấu quá" — no specific layout given; screenshot shows the Online tab.
- 2026-12-10: Ming chose "fix now" (option C) for the batch. The planner (with the ux consult) picks the row layout; Ming reviews it in the PR.

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: planner×1 sonnet; implementer×2; reviewer×2 sonnet. Review attempts: 2 (REWORK, PASS).
- Done: Online list rows restyled; spec Online-tab line amended. Batch fix PR https://github.com/mmlabs-online/simap/pull/418 (with the other BUG-023..025 fixes).
- In progress / next: Ming reviews and merges; post-merge visual checks listed in the PR.
- Gotchas: screenshots were static renders (no icon font); see impl-log.
