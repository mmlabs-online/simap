# BUG-010: `pnpm test:db` red on main: two chat.db tests still assume the pre-D100 chat rules

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | XS |
| Areas | db |
| Gate | plan-approval |
| Found in | main fd17bdc4 (local `pnpm test:db`; also reproduced by the SIM-020.1 reviewer on unmodified main) |
| Introduced in | v0.2.8 (a8c66480, solo #209, D100 "room chat open to every member": rewrote `chat.db.test.ts`) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/217 |

## Report
Ming, 2026-12-02: "ghi BUG-010 rồi sửa luôn" — after SIM-020.1's review found 2 `pnpm test:db` failures in
`src/server/chat/chat.db.test.ts` that also fail on unmodified `main`. CI's DB integration check is red for every PR.

## Environment
- `pnpm test:db` against a throwaway local Postgres 16 (UTF8, C.UTF-8), branch level with `main` fd17bdc4.

## Steps to reproduce
1. `DATABASE_URL=postgres://…/simap pnpm test:db`

## Expected
- All DB integration tests pass.

## Actual
- 2 failed, 444 passed:
  - `chat (db): post > any org member posts without a check-in or a seat; hasSeat follows the room's seats (D100)`:
    `expected { ok: false, status: 429 … } to match { ok: true … }` at `chat.db.test.ts:111`.
  - `chat (db): retention > a post deletes at most 500 of the room's expired rows; others untouched`:
    `expected { ok: true … } to match { ok: false, status: 422 }` at `chat.db.test.ts:244`.

## Root cause
**Confirmed** (reproduced). The product code is right; the tests are stale after D100 (#209):
1. Line 107–114: member `y` posts in R2 and then in R1 both at `NOW`. The chat rate limit is per member across
   rooms, 1 message per second (`src/lib/chat/rate.ts` `decideChatRate`, `CHAT_LIMITS.perSecond`, D92), so the
   second post is correctly refused 429 `too_many_messages`.
2. Line 242–247: the "a refused post deletes nothing" step expects `y` (no check-in in R1) to be refused 422. D100
   removed the check-in rule ("the server no longer refuses `not_checked_in_here`"), so the post now succeeds (and
   runs the cleanup). The only remaining 422 for posting is a caller with no member row (`not_allowed`).

## Scope
- Fix the two tests only: space `y`'s second post past the 1 s window; make the "refused post deletes nothing" step
  use a caller D100 still refuses (no member row → 422 `not_allowed`) and keep its assertion that nothing is deleted.

## Out of scope
- Any change to chat rules, rate limits or retention code.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) —
      here the two named tests themselves fail on `main` and pass after.
- [ ] The tests still check what they were written for: hasSeat true/false per room, and a refused post deletes
      nothing while an accepted post deletes at most 500 expired rows of its own room.
- [ ] `pnpm test:db` is fully green; all checks pass.

## Technical notes
- Files: `src/server/chat/chat.db.test.ts` only.
- Test level: DB integration (`pnpm test:db`, needs a local Postgres; no Docker here — use the installed Postgres 16
  binaries, cluster on a spare port, e.g. `postgres://simap@localhost:55433/simap`).

## Notes / answers from Ming
2026-12-02 Plan approved (Ming, in session: "Duyệt plan"; P1 gate).
2026-12-02 Ming asked to record and fix now.

## Handoff

### 2026-12-02 — claude — DONE
- Agent calls: 4, tokens ~86k total (planner×1 sonnet 20k, implementer×1 23k, reviewer×1 sonnet 22k, security-ai-generated-code-auditor×1 21k)
- Done: reproduced on a throwaway local Postgres 16 (port 55433); Ming approved the plan (P1); test-only fix; regression evidence (main's test file: 2 failed); review PASS; security review no 🔴. PR https://github.com/mmlabs-online/simap/pull/217.
- In progress / next: Ming merges; CI's test:db should then be green again.
- Gotchas: non-member caller must be a uuid (a plain string raises a DB uuid error).
