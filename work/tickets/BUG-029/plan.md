Status: READY

# Plan — BUG-029: Two DB tests fail intermittently (layout audit order, members visibility)

Fast lane (Size S, Gate none): no consult. Both causes are in the tests; product code is correct.

## Scope summary
Ticket scope: "Fix both causes (test ordering, or the query's tie-breaker if the members cause is in product code)." Out of scope: "Other tests."
Bug-report root causes confirmed or corrected below.

### Root cause 1 — layout test (CONFIRMED)
- `src/server/layout/layout.db.test.ts:1401-1403`: `audits()` runs `select * from audit_log where org_id = $1 and action = $2` with no `order by`.
- `audit_log.id` is `uuid default gen_random_uuid()` (`db/migrations/20261120150000_init.sql:210`), so heap/scan order is not tied to insertion.
  Postgres returns rows in physical order, which can change (e.g. after other writes, autovacuum or plan changes).
- The order-sensitive assertion is `layout.db.test.ts:1488`: `saves.map((a) => a.meta.setSwitched)` `toEqual([undefined, 1])` over two `room.layout_save` rows. Any other order fails it.
  The `rows[0]` use at 1485-1486 has one row, so it is safe.
- The two rows are written by two separate saves (separate transactions), so `created_at` (`now()` = transaction start, `timestamptz`, microseconds) differs and increases. `order by created_at, id` is a deterministic, correct order (`id` only breaks an impossible tie).
  The `audit_log_org_created_idx` is `(org_id, created_at desc, id desc)`; ascending order is still fine for a test.

### Root cause 2 — members test (CONFIRMED by reading; probability about 1.5% per run, which matches "fails now and then")
Not an unstable `listMembers` order. `listMembers` order is already total: `src/server/members/manage.ts:191` `order by lower(m.display_name), m.id`, and the cursor at `manage.ts:183` is the matching row comparison `(lower(m.display_name), m.id) > (k, id)`. `limit + 1` (`manage.ts:186`) and `nextCursor` (`manage.ts:196-197`) use the same keys. In `visWorld` the names ("Nguyễn Văn Ân", "Bình") do not tie anyway.
The real cause is a random fixture value colliding with the filter:
- `src/test/db/fixtures.ts:27-28` (`addMember`) sets `email = <random uuid>@simap.example`.
- `manage.db.test.ts:498` uses the filter `{ q: "E-A" }`. The query folds it to `e-a` and matches `display_name`, `email` and `employee_code` (`manage.ts:175-179`).
- A uuid has 4 hyphens, each between two hex digits. If a segment ends in `e` and the next starts with `a`, the lowercase uuid contains `e-a` (probability about 1/256 per hyphen, about 1.5% per uuid).
- Manager can search emails, so B matches when B's uuid contains `e-a`. A User can search an email only on their own row (D69, `manage.ts:178` `and visible`), so B does not match for the user. The user and manager id lists then differ, and `expect(u.items...)` at line 504 fails.
  This is intended product behaviour (email search gated by device visibility, D69), so the product code must not change.
- `{ q: "binh" }` cannot collide (no non-hex letters in a uuid), and `limit: 1` / `status: "active"` are deterministic.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "The layout test reads audit rows in a fixed order and passes in 50 repeated runs." | `audits()` has `order by created_at, id`; impl-log shows the 50-run loop below, 50/50 green. |
| 2 | "The members test's root cause is identified and fixed; it passes in 50 repeated runs." | `visWorld` sets fixed emails; impl-log shows the 50-run loop, 50/50 green. The new deterministic collision test (below) fails on the old fixture idea and passes now. |
| 3 | "If `listMembers` lacked a unique tie-breaker, its order is now total ... and a test pins paging with tied names." | The order was already total (`manage.ts:191`), so no query change. Still add one paging test with tied names (see Tests) to pin it. |
| 4 | "All checks pass." | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`. |

50-run evidence (record in `work/tickets/BUG-029/impl-log.md`; needs local `DATABASE_URL`):
```
for i in $(seq 1 50); do pnpm test:db src/server/layout/layout.db.test.ts src/server/members/manage.db.test.ts || { echo "FAIL run $i"; break; }; done; echo "done"
```
Record the pass count (50/50) and the command. Check first that `pnpm test:db` accepts file arguments (see Open questions). Also run the full `pnpm test:db` once.

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/layout/layout.db.test.ts` | `audits()` (1401-1403): add `order by created_at, id` | Root cause 1 | No |
| `src/server/members/manage.db.test.ts` | `visWorld` (450-468): set fixed emails for A and B in the existing `update members` statements; add the tests below | Root cause 2 and criterion 3 | No |
| `work/tickets/BUG-029/impl-log.md` | Record 50-run evidence | Ticket notes | No |

`src/server/members/**` (product code) is not changed. Not High: the High list in `.github/risk-tiers.yml` and `loop.config.md` covers migrations/`*.sql`, auth/config/identity/http, build and deploy only; test files under `src/server/members` and `src/server/layout` match none of them.
`src/test/db/fixtures.ts` is deliberately not changed (shared by other tests, "Other tests" is out of scope). Per Open question 1 the fixture stays and only `visWorld` pins emails.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `manage.db.test.ts` › existing "getMember as user: …" (487), with `visWorld` emails fixed to `a.vis@simap.example` / `b.vis@simap.example` (no hyphen, so `e-a` is impossible) | Removes the random `e-a` collision: no email can contain `e-a`. |
| `manage.db.test.ts` › new: "q matches another member's email for a manager but not for a user (D69)": set B's email to `e-a@simap.example` deterministically, `q: "E-A"`; user ids = [A], manager ids = [A, B] | Regression for the flaky case, deterministic; documents that the divergence is intended. This is the failing-before test: with the old random-email fixture it could not be forced, so it pins the mechanism. |
| `manage.db.test.ts` › new: "paging with tied display names is total and complete" in the `members (db)` area: 3 members with the same display name (and one differing in case, e.g. "Bình"/"bình"), `limit: 1`, follow `nextCursor` until null; expect all ids exactly once, in `(lower(name), id)` order, for user and manager | Criterion 3: pins `manage.ts:183,191` tie-breaker. |
| `layout.db.test.ts` › existing "switch writes exactly one seat.set_change audit row…" (1470) | Passes with the ordered `audits()`. |

Edge cases (Domain focus): Vietnamese diacritics in names ("Bình", "Nguyễn Văn Ân"), pagination bounds (`limit: 1`, last page `nextCursor` null).

## Approach
1. Add `order by created_at, id` to `audits()`.
2. In `visWorld`, set A and B emails in the existing `update members` calls to fixed non-colliding values.
3. Add the two new tests (use the existing `addMember`, `newOrg`, `listMembers` helpers in the file; use `await pool.query("update members set email = …")` for the controlled email).
4. Run the checks, then the 50-run loop; record in impl-log.
CLAUDE.md: R4 (stay inside the plan: nothing outside the files above), R5 (checks green, new logic has tests). R1/R2/R6/R7 not touched (no product code, no schema, test orgs already scoped by `newOrg`).
Follow-up (not in this ticket): `addMember` random-uuid emails can collide with any text `q` filter that contains hex characters and hyphens; if more tests search emails, make the fixture email non-hex (e.g. `member-<n>@…`).

## Specialist input used
None (fast lane).

## Assumptions
- Hotspots: no other open ticket is known to edit these two test files; if one does, expect a trivial rebase.
- Postgres order without `order by` can change between runs; this was not reproduced (no test runs allowed in planning), so root cause 1 is confirmed by code reading and the 50-run loop is the proof.
- Root cause 2 is confirmed by code reading and probability; the 50-run loop alone (about 1.5% per run) is weak evidence, so the deterministic collision test is the real proof.
- Paging with tied names currently works, so the new paging test should pass on the first run (a pin, not a fix).

## Blocking questions
None.

Open questions (non-blocking, each with a default):
1. Does `pnpm test:db` take file arguments? Default: yes (passes to Vitest). If not, loop on the full `pnpm test:db` 50 times, or use the underlying vitest command from `package.json`.
2. Fix the fixture email in `addMember` instead of `visWorld` only? Default: no (shared fixture, out of scope); only `visWorld` is changed, follow-up noted above.
3. Add the tied-names paging test even though the order is already total? Default: yes (cheap, guards criterion 3). Drop it if the reviewer thinks it exceeds scope.

## Split proposal
None.
