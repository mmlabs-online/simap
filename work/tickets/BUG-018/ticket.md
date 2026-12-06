# BUG-018: Check-in map shows always-visible grey name tags on away seats; only present characters should carry a tag (above the head), away seats show the name on hover/focus only

| Field | Value |
|---|---|
| Type | bug |
| State | DONE |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | unknown, production map (Ming, 2026-12-06) |
| Introduced in | SIM-060 (presence view always-visible tags for every assigned seat, D80) |
| Depends on | BUG-015 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/308 |

## Report
Ming, 2026-12-06: "những badge tên này k hiện, chỉ khi hover vào seat mới hiện. Tức là không hiện badge tên trên seat
và chỉ hiện trên đầu nhân vật". These name badges should not show; they appear only on hover of the seat. No name badge
on the seat, only above the character's head.
Screenshot: the home check-in map of a room with four desk blocks. Ming boxed in red the rows of grey tags with a
hollow ring (away) under the desks: Charmy, princezz, 4X / Cao Vip Pro No 1, Ming, Dương Hưng / ddtrinh, Lina, thaoktk /
Clay spencer, Lein Lein, Vic 9t. These tags sit on empty chairs and the desk fronts. Present members (filled dot, Ming
and hasan…) have a character with the tag just above it.
Clarified with Ming (2026-12-06, question in session): **hide every away tag**, including the grey tags above the
upper-row chairs (Charmy, princezz, huy, Lina, Trong 2k5, Clay spencer…). Rule: only a present member with a character
on the map gets an always-visible tag, above the head; an away or empty seat gets no tag; its name shows on hover/focus
of the seat. Ming chose to record this as a new bug on top of BUG-015 (PR #307) rather than reopen it.

## Environment
- Home check-in and `/checkin` (presence view), production; any browser.

## Steps to reproduce
1. In a room, several members hold seats but are not checked in (away), and some are checked in.
2. Open the home check-in map without hovering.

## Expected
- Always-visible name tags only for **present** seats (a character is drawn), anchored above the character's head
  (BUG-015 / D148).
- **Away** seats (assigned, not checked in) and empty seats: no always-visible tag; hovering or focusing the seat
  shows the name tag (the existing hover/focus tag, as in D50), including the away state as a shape/word for that tag.
- Open desk tags ("Move here", D77) unchanged.

## Actual
- Every assigned seat (`avatarSeed !== null`) gets an always-visible tag, away seats included (grey tag with a hollow
  ring, plus "Away" for desk-only seats), placed around the desk: under the desk for upward-facing seats, above it for
  the others.

## Root cause
**Confirmed** (code read):
- `src/ui/roomlayout/SeatOverlay.tsx:195`: the always-visible tags are laid out for
  `list.seats.filter((s) => views[s.id].avatarSeed !== null)`, i.e. every assigned seat, without checking
  `presence[s.id] === "present"`.
- This follows the spec as written: `docs/spec-v1.md:673-675` (LAY-06 presence: "away (empty chair, grey name tag)")
  and `:1245-1249` (PRE: "Assigned but away: empty chair and a grey name tag"; desk-only away: "grey name tag and an
  'away' icon or text"). **Spec conflict:** Ming's rule amends these lines and D80; the planner records a decision row
  (amends D80 / D148 and the PRE / LAY-06 away look) and the spec lines change in the same PR.

## Scope
- Presence view: always-visible tags only for seats whose presence is `present`; away/unknown seats get none and keep
  the hover/focus tag (full name, away marker).
- Decision row + spec lines for the new away look (no grey tag; away = empty chair, name on hover/focus).

## Out of scope
- Tag placement for present seats (BUG-015). "Who's here" panel (still lists away members). Non-presence maps (D50).

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` (with BUG-015) before the fix and passes after (e.g. in
      `SeatOverlay.test.tsx`: a room with one present and one away seat renders exactly one always-visible tag, for the
      present seat; the away seat's name appears only in its hover/focus tag).
- [ ] The expected behaviour above holds (also for desk-only and chair-only away seats).
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/SeatOverlay.tsx` (+ test), maybe `src/ui/copy/roomlayout.ts` if the away cue moves to the
  hover tag, `docs/spec-v1.md`, `work/decisions.md`.
- With fewer tags, BUG-015's layout gets more room; check its tests still describe the present-only set.
- Test level: Vitest unit test.

## Notes / answers from Ming
- 2026-12-06: hide every away tag; record as a new bug (not reopen BUG-015).

## Handoff

### 2026-12-06 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 44k, implementer×1 default 46k, reviewer×1 default; totals as reported by the Agent tool)
- Done: always-visible tags only for present seats; away/unknown seats get none, their hover/focus tag shows the ring + "Away"; D149; spec LAY-06 / PRE-06 updated; regression test failed on 62a6cecc (2 tags, expected 1) and passes now. PR https://github.com/mmlabs-online/simap/pull/308 (#307 merged before this fix).
- In progress / next: Ming reviews and merges #307.
- Gotchas: the 2 `scripts/ci-workflows.test.ts` failures come from `main` (#305), not this branch. OQ-84/85 spec text still mentions grey tags (history, superseded by D149).
