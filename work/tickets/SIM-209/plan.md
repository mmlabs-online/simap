Status: READY

# Plan — SIM-209: DB test fixture emails that cannot match search terms by chance

Fast lane (Size S, Gate none): no consult. Test-support code only; no product code, no schema.

## Scope summary
Ticket Goal: "Stop random fixture emails from matching `q` filters in DB tests. `addMember` (`src/test/db/fixtures.ts`) builds the email from a random uuid (`${uuid}@simap.example`). Hex plus dashes can contain short search terms such as "e-a", which caused BUG-029."
Ticket Scope: "`addMember` builds an email that cannot contain the hex-and-dash substrings tests search for. For example, use a fixed prefix plus a counter ... (`member-<n>@simap.example`) while keeping it unique per call." and "Check other fixtures that build emails or names from uuids the same way, and align them."
Out of scope: "Product code." and "Rewriting tests that already use fixed emails."
Technical notes: "`sub` stays a random uuid. Only the email changes."
Background (BUG-029 plan, "Follow-up"): "`addMember` random-uuid emails can collide with any text `q` filter that contains hex characters and hyphens; if more tests search emails, make the fixture email non-hex (e.g. `member-<n>@…`)." The `visWorld` fix in `manage.db.test.ts:454-462` (fixed emails) already exists and stays as is.

## Findings from the grep (DB tests)
- `addMember` (`src/test/db/fixtures.ts:24-31`) is the only shared email builder: `${sub}@simap.example` at line 28.
- No DB test reads an `addMember` email back by format. Every `@simap.example` literal in `*.db.test.ts` is a hard-coded value (sync, members, look, points, presence, search, import) or `${n}@simap.example` with a fixed name (`device-types`, `map-items`, `seat-sets` `who(n)`), none derived from `addMember`. `sync.db.test.ts:142-207` reads `select sub, email` back and passes it through unchanged (format-agnostic). `sync.db.test.ts:398` slices a `sub`, not an `addMember` email.
- Other uuid-built emails (same pattern, to align): `src/server/members/photo.db.test.ts:52` (`${sub}@simap.example`), `src/server/chat/chat-images.db.test.ts:503` (`${actor}@simap.example`), `src/server/music/library.db.test.ts:236,240,246,272` (`${randomUUID()}@x.test`).
- Names built from uuids: only `src/server/seat-sets/seat-set-art.db.test.ts:255,283` (`Renamed ${randomUUID().slice(0, 8)}` / `Waiting ...`). Seat-set names, not member names and not searched by `q`; inspect-only, leave unchanged (record in impl-log).
- `addDevice` uses `randomUUID()` as `inventory_number` (`fixtures.ts:77`): not an email or name; out of scope, leave.
- `mentionable.db.test.ts` and `manage.db.test.ts` set `display_name` explicitly after `addMember`; their `q` searches (`manage.db.test.ts:330-338, 498-499, 513, 575`) use fixed emails or names. Display name of `addMember` stays `'Test Member'`.
- `members` has no unique email index (only `members_email_check`, `20261120150000_init.sql:49`), so uniqueness is a hygiene requirement, not a constraint.
- `pnpm test:db` does NOT take file arguments: `scripts/test-db.mjs:26` runs `vitest run -c vitest.db.config.ts` with fixed args. See Assumption 2 for the repeated-run command.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "`addMember` emails are unique and contain no uuid hex." | `fixtures.ts` builds `member-<n>@simap.example` from a module-level counter; `sub` stays `randomUUID()`. Unit-level check in `src/test/db/fixtures.db.test.ts` (new, see Tests): N calls give N distinct emails, each matching `^member-\d+@simap\.example$`, none containing the `sub`. |
| 2 | "No DB test depends on the old email format. Grep for `@simap.example` patterns built from `sub`." | Reviewer runs `grep -rnE '\$\{(sub|actor)\}@|randomUUID\(\)\}@' src --include=*.ts` and gets no hits; and no test asserts on `@simap.example` or `@x.test` values created from a uuid (grep shows none). |
| 3 | "Full `pnpm test:db` passes, and the members and layout DB files pass in a short repeated-run loop (impl-log)." | impl-log records one full green `pnpm test:db` and the loop below, 10/10 green, with the exact command. |
| 4 | "All checks pass." | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`. |

Repeated-run loop (needs local `DATABASE_URL`; record in `work/tickets/SIM-209/impl-log.md`):
```
for i in $(seq 1 10); do node node_modules/vitest/vitest.mjs run -c vitest.db.config.ts src/server/members src/server/layout || { echo "FAIL run $i"; break; }; done; echo "done"
```
This calls Vitest directly because `scripts/test-db.mjs` takes no file arguments; the DB guard in that script is skipped, so the implementer must use only the local throwaway-capable `DATABASE_URL` (same one `pnpm test:db` accepts). Do not change `scripts/test-db.mjs` (out of scope).

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/test/db/fixtures.ts` | Add `let memberSeq = 0` and an exported `testEmail()` returning `` `member-${++memberSeq}@simap.example` ``; `addMember` uses it (line 28). `sub` stays `randomUUID()`. | Criterion 1 | No |
| `src/test/db/fixtures.db.test.ts` (new) | Test for `addMember` email format and uniqueness (see Tests). Must match the DB test include glob of `vitest.db.config.ts`; implementer checks the glob and `inject("simapTestDbUrl")` setup. | Criterion 1 | No |
| `src/server/members/photo.db.test.ts` | Line 52: use `testEmail()` instead of `${sub}@simap.example`; import from `@/test/db/fixtures` (add to existing import if present). | Scope: align same-pattern fixtures | No |
| `src/server/chat/chat-images.db.test.ts` | Line 503: use `testEmail()`; extend the existing fixtures import (line 4). | Same | No |
| `src/server/music/library.db.test.ts` | Lines 236, 240, 246, 272: `${randomUUID()}@x.test` to `testEmail()`, only if the file asserts nothing on those emails (implementer greps first; if any assertion reads them, leave the file and note it). | Same | No |
| `work/tickets/SIM-209/impl-log.md` | Record full `pnpm test:db` run and the repeated-run evidence. | Criterion 3 | No |

No file matches a High path (`.claude/loop.config.md`: migrations/`*.sql`, auth/config/identity/http, build and deploy). Files under `src/server/**/*.db.test.ts` and `src/test/db/` match none. Product code is not changed. If `src/test/db/fixtures.ts` is shared with an open ticket that adds fixtures, expect a trivial rebase (see Assumptions).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/test/db/fixtures.db.test.ts` › "addMember emails are unique per call and contain no uuid hex" | Criterion 1: 200 `addMember` calls in one new org; `select email, sub from members where org_id = $1`: 200 distinct emails, each matches `^member-\d+@simap\.example$`, none contains `sub`, and none contains the substring `e-a`. |
| `src/test/db/fixtures.db.test.ts` › "two orgs get distinct emails too" | Counter is module-wide, not per org: emails across two `newOrg()` orgs are all distinct. |
| `src/server/members/manage.db.test.ts` › existing "getMember as user: …" (487) and the `q: "E-A"` tests (498-513) | Unchanged; must stay green (they already pin emails). Run as part of the repeated loop. |
| `src/server/layout/layout.db.test.ts` (whole file) | Uses `addMember`; must stay green in the loop. |

No pure-logic module is added. Edge cases from Domain focus: none apply (emails are ASCII test data; no dates, diacritics or pagination are touched).

## Approach
1. Edit `fixtures.ts`: counter plus `testEmail()`, use it in `addMember`. Keep `sub = randomUUID()` and the display name `'Test Member'`.
2. Grep (`\$\{(sub|actor)\}@` and `randomUUID\(\)\}@`) and align the three files above with `testEmail()`; before touching `library.db.test.ts`, check that no assertion reads those emails.
3. Add `fixtures.db.test.ts` (copy the pool/`assertTestDb`/`afterAll` setup from a small existing DB test, e.g. `mentionable.db.test.ts:1-16`).
4. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, full `pnpm test:db`, then the repeated loop; record in impl-log.
CLAUDE.md: R4 (only files above), R5 (checks green, new fixture behaviour has a test). R1/R2/R3/R6/R7 not touched (test-support only; `src/test/**` is not in a runtime layer).

## Specialist input used
None (fast lane).

## Assumptions
1. Email uniqueness is needed only per org in practice (no unique index), but the counter is module-wide so emails are unique per Vitest file. Each DB test file runs in its own module instance, so two files can produce `member-1`; this is safe because every test uses a fresh `newOrg()` org. The fixtures test asserts uniqueness within one process.
2. `pnpm test:db` takes no file arguments (`scripts/test-db.mjs:26`), so the repeated-run loop calls Vitest directly with `vitest.db.config.ts`. Default: this; adding file-argument support to the script is out of scope (follow-up if wanted).
3. A search term that is a substring of `member-<n>@simap.example` (for example "member", "mem", "simap") now matches every fixture member. No current test searches such a term (grep of `q:` in `*.db.test.ts` shows only names, fixed emails and `E-A`/`binh`/`emp-77`/`%`/`_`). Future tests searching emails should set a fixed email, as `visWorld` does.
4. Hotspots: `src/test/db/fixtures.ts` is imported by most DB tests; the change is additive (new export, one changed line), so a rebase conflict with another open ticket is unlikely and trivial.
5. `seat-set-art.db.test.ts` names (`Renamed <uuid8>`) and `addDevice` inventory numbers are uuid-derived but are not member emails or names and no `q` filter targets them; left unchanged.

## Blocking questions
None.

## Split proposal
None.
