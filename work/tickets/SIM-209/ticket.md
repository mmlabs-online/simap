# SIM-209: DB test fixture emails that cannot match search terms by chance

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | none |
| Depends on | BUG-029 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/458 |

## Goal
Stop random fixture emails from matching `q` filters in DB tests. `addMember` (`src/test/db/fixtures.ts`) builds the email from a random uuid (`${uuid}@simap.example`). Hex plus dashes can contain short search terms such as "e-a", which caused BUG-029. BUG-029 fixed only one test (`visWorld`).

## Scope reference
D69 (who can search emails); D195; BUG-029 follow-up.

## Scope
- `addMember` builds an email that cannot contain the hex-and-dash substrings tests search for. For example, use a fixed prefix plus a counter or a letters-only token (`member-<n>@simap.example`) while keeping it unique per call.
- Check other fixtures that build emails or names from uuids the same way, and align them.

## Out of scope
- Product code.
- Rewriting tests that already use fixed emails.

## Acceptance criteria
- [ ] `addMember` emails are unique and contain no uuid hex.
- [ ] No DB test depends on the old email format. Grep for `@simap.example` patterns built from `sub`.
- [ ] Full `pnpm test:db` passes, and the members and layout DB files pass in a short repeated-run loop (impl-log).
- [ ] All checks pass.

## Technical notes
- `sub` stays a random uuid. Only the email changes.
- Files: `src/test/db/fixtures.ts`, maybe tests that read the email back.

## Test plan
- DB tests: the existing suite, plus a repeated run of `src/server/members/manage.db.test.ts`.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-1): defaults accepted (D196).
- Merge approved (2026-12-12, batch 2026-12-12-1).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-3 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-1) — PLANNING → IN_PROGRESS → REVIEW → DONE. `addMember` emails are now `member-<n>@simap.example` (`testEmail()`), aligned in photo, chat-images and music DB tests; new fixture test. Review PASS on attempt 1; security: no 🔴/🟡, diff confirmed test-only. Note: one full `test:db` run in review had a timeout in `seat-set-art.db.test.ts` (untouched; passed on re-run) — follow-up to watch. Agent calls: planner 1 (sonnet), implementer 1, reviewer 1 (sonnet), security 1 (sonnet). Merge approved (D196).
- 2026-12-12 — claude — DONE → MERGED. PR #458 merged by Ming (batch 2026-12-12-1, medium).
