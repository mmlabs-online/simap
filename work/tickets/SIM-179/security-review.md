# Security review — SIM-179

## Attempt 1

**Verdict: no blockers.** One should-fix (🟡) and a few notes. Read-only run (no Bash): reviewed the three named files, the DB test names, the append-only test (lines 101-120), and helpers `orgQuery`, `writeAudit`, `decodeCursor`, `isCanonicalUuid`.

### Findings

🟡 **The announcement validator accepts invisible format characters (`\p{Cf}`), unlike every other text validator in the repo.**
- Where: `src/lib/validate/announcement.ts:20` (`REFUSED_LINE`) and `:22` (`REFUSED_BODY`).
- Risk: title, version label and body accept bidi overrides (U+202E, U+2066-2069), zero-width characters (U+200B) and U+FEFF inside the text. An Admin or a stolen Admin token could publish spoofed text (e.g. reversed rendering) to every member of the org via `/api/me` (SIM-179.1) and the banner (SIM-180). Content spoofing (CWE-451); not XSS (React escapes). Precedent: `src/lib/validate/chat.ts:82` refuses `\p{Cf}` except ZWJ and emoji tags; `member.ts:13`, `points.ts:19`, `device.ts:83`, `map-item.ts:14` do the same.
- Fix: `REFUSED_LINE` add `|\p{Cf}`; `REFUSED_BODY` add `|(?![‍\u{E0020}-\u{E007F}])\p{Cf}` (chat's exception). Tests for `"a‮b"` and `"a​b"` in title (`invalid_title`) and body (`invalid_body`).

💭 **Withdraw and close trust that `id` is a canonical UUID** (`announcements.ts:139`, `:156`, `:184`). A non-UUID gives 22P02 (500); an uppercase UUID matches in SQL but fails the JS comparison at `:156` (wrong 409). Not exploitable here; SIM-179.1 routes must run `isCanonicalUuid(id)` and answer 404 first.

💭 **`sub` and `scope` are only as trustworthy as the caller** (`closeAnnouncement` `:180-199`, publish/withdraw). The module never takes them from client input; SIM-179.1 must pass the `withAuth` verified `ctx.sub` and `OrgScope` only.

💭 **Ordering depends on the server clock** (`published_at = clock_timestamp()`, `:109`). A backwards clock step could keep an older announcement current. Low likelihood; no change in this slice.

💭 **Dismissal rows have no append-only guard.** Accepted in plan Assumptions; never used for authorization.

### Checks that passed
- **R6:** every statement goes through `orgQuery` with `org_id = $1`, including joins/subqueries (`:37`, `:40`, `:42`, `:189`, `:222`); publish insert and `writeAudit` take `org_id` from `$1`. Composite FK blocks cross-org dismissals (migration `:65-66`, test `:122`); cross-org 404 tested (`:331`, `:348`).
- **SQL injection:** all parameterised; only dynamic fragment (`:251`) is constant; cursor validated; `limit` capped 1-50.
- **Append-only guard** (migration `:35-55`): delete/truncate raise 55000; only a single withdraw update allowed; tested (`:101-120`).
- **Idempotency and races:** shared org advisory lock (`:68-75`, `:92`, `:142`); unique `(org_id, request_id)` backstop; replay by another `sub` → 409 with no write; withdraw refusals before writes (R7); close is one `on conflict do nothing` statement; concurrent publish tested (`:198`).
- **Secrets and logging:** no logging; audit meta `{id}` only (`:115-121`, `:164-170`, test `:365`); no `grant`, no `SECURITY DEFINER`.
- **Exposure:** `MemberAnnouncement` (`:231-238`) omits sender and counts.

### Follow-ups (SIM-179.1)
- `isCanonicalUuid` on route `[id]` → 404 before calling the service.
- Pass only `withAuth`-verified `ctx.sub` and `OrgScope`.
- Admin-tier wrapper on publish, withdraw and history.
