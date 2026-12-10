# Review — SIM-179

## Attempt 1 — 2026-12-09
Verdict: PASS

Judged against plan.md (slice 1: schema + server module). Ming approved the plan and the split (M-156); HTTP 403/422/409/404
mapping and `/api/me` are SIM-179.1.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1924 files, no violations"
- `pnpm test` — exit 0, "Test Files 758 passed | 1 skipped (759); Tests 7724 passed | 7 skipped (7731)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` (CI-only per loop.config.md), `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check` — not re-run by
  the reviewer: no `.env.local` in the checkout and `DATABASE_URL` unset; the README URL
  `postgres://simap@127.0.0.1:5432/simap` is refused by the local cluster (SCRAM, password required), and the reviewer
  does not read credentials. Implementer's claim (impl-log: migrate applied, schema:check 378 pass, test:db 906 pass,
  smoke ok) is unverified here. CI runs `pnpm test:db` on the PR; it must be green before merge. `schema:check` is not in
  CI, see "Ming verification" below.

### Acceptance criteria
- [x] AC1 R6 scope; cross-org id -> 404 — evidence: every SQL in `src/server/announcements/announcements.ts` goes through
  `orgQuery` with `org_id = $1`; joins/subqueries carry the org match (lines 37, 39-40, 42, 221-222); close inserts
  `$1::uuid` org (192). Tests `announcements.db.test.ts:331` (withdraw/close of other org's id -> 404, nothing written)
  and `:348` (history/current isolation). Admin-only 403: SIM-179.1.
- [x] AC2 invalid text refused before write; trimmed NFC — evidence: `src/lib/validate/announcement.ts:24,54-76`;
  `announcement.test.ts:11-68` (trim incl. NBSP, CRLF->LF, NFD Vietnamese -> NFC, code-point limits with emoji and
  combining marks, control chars); DB floor checks `announcements.db.test.ts:70`; publish stores validator output `:141`.
  (Ran in `pnpm test` green; DB test via CI.)
- [x] AC3 request-id replay -> one row, first result — evidence: `announcements.ts:92-103` (advisory lock then lookup);
  tests `:164` (same sub 200, one row, one audit), `:188` (other sub 409 not_allowed), `:198` (4 concurrent -> one 201,
  one row, one audit), `:211` (other org own row).
- [x] AC4 current/withdraw rules — evidence: `announcements.ts:150-172` (already withdrawn -> 200 no audit before
  not_current; refusals precede the update); `readCurrentAnnouncement` takes latest then tests withdrawn (218-230);
  tests `:236`, `:247`, `:257`, `:269`.
- [x] AC5 close per (org, sub, announcement), idempotent, reset on new publish, D86 — evidence: `announcements.ts:186-198`
  (CTE + `on conflict do nothing`), PK `(org_id, announcement_id, sub)` in migration; tests `:282`, `:294`, `:304`, `:320`.
  Current returns `closed: true` instead of hiding (spec OQ-174 over ticket, flagged in plan, approved).
- [x] AC6 one audit row each, meta `{id}`; history newest first with counts — evidence: `announcements.ts:115-121,164-170`;
  tests `:365` (meta keys exactly `["id"]`, no text), `:383` (closedCount, current, displayName/null), `:405` (keyset pages
  over equal `published_at`, complete and disjoint, nextCursor null at end).
- [x] AC7 expand-only migration — evidence: diff of `db/migrations/` is only the new file plus the README bullet; file
  creates two tables, one index, one function, two triggers on the new table; no alter/drop of existing objects;
  `set local lock_timeout`, no begin/commit/grant. Schema-check section 35 reviewed (constraints, index, triggers, refusals;
  uses rollback for accepted inserts). Real-DB run: see Checks (not reproduced by reviewer).
- [x] AC8 checks green (R5) — evidence: Checks above.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: lib files import only lib; server module starts with `import "server-only"` and imports server
and lib (check:layers green). R2: one new forward-only, expand-only migration. R3: no announcement text in logs or audit
meta. R4: changed files = plan file list plus work/ bookkeeping (ticket.md, ming-todo.md, consults, plan, impl-log).
Deviations in impl-log (`for no key update`, truncate of both tables in tests, extra `AnnouncementHistoryQuery` type) are
small, justified and inside the planned files. R6: see AC1. R7: n/a in this slice (no routes); service refusals precede
writes.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/announcements/announcements.ts:14` — `Db` type uses `rows: any[]`; `unknown[]` plus the generic row types
  already passed to `orgQuery` would be tighter.
- `src/lib/validate/announcement.ts:20-22` — a title made only of format characters (e.g. U+200B) passes as non-empty;
  `\p{Cf}`-only titles could be refused. Spec is silent.

### Ming verification after merge
- Run `pnpm schema:check` and `pnpm migrate:smoke` against a local DB once (not in CI, not re-run by the reviewer), or
  confirm the implementer's run; apply the migration at the next release (plan).

### Follow-ups (out of scope)
- SIM-179.1: routes must pass only `isCanonicalUuid`-validated (lowercase) ids to `withdrawAnnouncement`; it compares
  the latest id with `!==` (`announcements.ts:156`), so an uppercase id would get a false 409 `not_current`.
