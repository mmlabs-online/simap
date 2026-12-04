# BUG-012: A long display name of very wide glyphs breaks the Members list row and avatar

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | unknown (production, reported 2026-12-03) |
| Introduced in | unknown (display name limit of 80 code points and the Avatar initials predate this report) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/278 |

## Report
Ming, 2026-12-03: "lỗi khi user đặt tên quá dài làm list member bị break UI, giới hạn lại số kí tự" (Members page).
Screenshot (described, not committed): the row of member "Cao Vip Pro No 1" shows the name followed by three wrapped
lines of the Arabic ligature U+FDFD "﷽" repeated across the whole width of the page; the avatar circle, vertically
centred on that tall block, shows a huge "﷽" glyph spilling far outside the circle to the left. The next row
("Charmy") renders normally.

## Environment
- Production web app, desktop browser, Members page (Manager+ table).

## Steps to reproduce
1. As any member, set the display name (Profile, POR-04) to `Cao Vip Pro No 1 ` followed by ~60 × `﷽` (U+FDFD).
   It is accepted: 80 code points or fewer, visible characters.
2. Open Members as a Manager or Admin.

## Expected
- A member's name never takes more than its own cell: long names are cut with an ellipsis (full name available as a
  tooltip / accessible name), and the avatar shows at most two initials clipped inside the circle.
- The display name has a tighter length limit (Ming: "giới hạn lại số kí tự").

## Actual
- The name wraps into several lines spanning the page, and the avatar initial glyph overflows the circle and the row.

## Root cause
**Confirmed** by reading the code path and checking the validator:
- `src/lib/validate/member.ts:4,25` — `DISPLAY_NAME_MAX = 80` code points, and any visible character is accepted.
  U+FDFD is one code point but renders roughly ten letters wide, so 80 code points do not bound rendered width.
- `src/ui/members/MembersView.tsx:167-171` — the name cell is `flex items-center gap-2` with `{m.displayName}` as
  plain text: no `min-w-0`, `truncate` or max width, so the table cell grows and wraps.
- `src/lib/format.ts:2-11` — `initials()` takes the first letter of the first and last word, here "C" + "﷽".
- `src/ui/Avatar.tsx:28` — the initials span has no `overflow-hidden`, so a wide glyph spills outside the circle.

## Scope
- Members page name cell: truncate to one line with ellipsis and a `title`, keep the avatar fixed size.
- Avatar: clip its content (`overflow-hidden`) so no glyph can leave the circle (fixes every place Avatar is used).
- Display name limit at the boundary (`normalizeDisplayName`, used by the Profile, member edit and Identity sync
  defaults): lower `DISPLAY_NAME_MAX` (proposed default 50 code points) and keep the client form in step; existing
  longer names keep working (no migration, no DB check) and are cut only in display.

## Out of scope
- Rewriting existing stored names; a DB constraint (would be a migration, High path).
- Other lists that show names (chat, seat panel, mentions) unless they use the shared Avatar (covered by the Avatar fix).
- Blocking specific scripts or symbols (only if Ming asks; see Notes).

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) —
      e.g. a `MembersView` static-markup test that the name cell carries the truncate classes and a `title`, and an
      `Avatar` test that the initials container clips (`overflow-hidden`), plus a validator test that a name longer
      than the new limit is refused.
- [ ] A display name of 80 × U+FDFD renders on one line in its Members cell with an ellipsis; the avatar glyph stays
      inside the circle.
- [ ] The display name limit is lowered (Profile and member edit show the same limit and error); Vietnamese names up
      to the limit still pass.
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/validate/member.ts` (+ test), `src/ui/members/MembersView.tsx` (+ test), `src/ui/Avatar.tsx`
  (+ test), copy for the limit message if it names the number (`src/ui/copy/*`), spec §2/§4 member row if it states
  the limit.
- Test level: Vitest unit / static markup; a real-browser check of the row is for Ming (no browser in CI).
- Open question for the planner/Ming: exact new limit (default 50 code points).

## Notes / answers from Ming
- 2026-12-03: reported on the Members page; asks to limit the number of characters.

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 39k, implementer×1 38k, reviewer×1 sonnet; in/out split not reported)
- Done: fast lane (no consult); regression tests failed on main (4) and pass after the fix; review PASS incl. test:db 596/596.
- In progress / next: Ming checks the Members row in a browser and a 51-character name in Profile and member edit; merges the PR.
- Gotchas: a Manager editing only the group/code of a member whose stored name is 51-80 code points must shorten the name first (follow-up: skip name validation when unchanged).
