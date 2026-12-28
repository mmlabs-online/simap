# SIM-277: An Admin opens a member's cookies by clicking their name on the Members page

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-28 |
| Claimed by | claude@2026-12-28 |
| PR | https://github.com/mmlabs-online/simap/pull/599 |

## Goal
An Admin clicks a member's name on the Members page to see how many cookies they have and their cookie history.

## Scope reference
Spec PTS-05 (an Admin opens any member's history and balance from the Members page).

## Scope
- The name is a button that opens the existing member cookies dialog, for Admins while cookies are on.

## Out of scope
- The map, the Online list and seat details (Ming: "Chỉ trang Members").
- Managers (they keep the Cookies button, which shows only their own grants), the API, the dialog.

## Acceptance criteria
- [x] Admin, cookies on: clicking a name, or Enter on it, opens that member's balance and history.
- [x] Managers, Users, and everyone while cookies are off see the name as plain text.
- [x] The row's Cookies button is unchanged.
- [x] Keyboard-operable, with a screen-reader label; long names are still truncated.

## Notes / answers from Ming
- 2026-12-28 Ming: "Thêm tính năng admin có quyền bấm vào user để coi số lượng cookie và lịch sử cookie", then "Chỉ trang Members".

## Handoff
### 2026-12-28 — claude — IMPLEMENT
- Implemented without a separate plan (UI only, no High path). See `impl-log.md`.

### 2026-12-28 — claude — REVIEW
- Agent calls: 1 (reviewer). PASS, no blockers; full unit tests 11782 passed, 7 skipped.
- Next: open the PR when Ming says so.
