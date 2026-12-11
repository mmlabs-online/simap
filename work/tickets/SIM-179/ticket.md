# SIM-179: Announcements schema and API: publish, withdraw, read current, close

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/389 |

## Goal
Let an org Admin publish a "What's new" announcement to every member of their org, and let each member close it once,
so the shell banner (SIM-180) and the Admin page (SIM-181) have a server side to call.

## Scope reference
- `docs/spec-v1.md` NTF-02 (*Audience and scope*, *Admin: publish and withdraw*, *Member: see and close*), §4 rows
  Announcement and AnnouncementDismissal; D176 (OQ-177 answered: per-org Admin sender). Defaults of OQ-166 to OQ-176.
- CLAUDE.md R2, R6, R7; D168 (request id idempotency), D38 (audit kept), SYS-03 audit.

## Scope
- Forward-only, expand-only migration: `announcements` (org, title, version label, body, request id unique per org,
  published by/at, withdrawn by/at) and `announcement_dismissals` (unique org + announcement + `sub`).
- Validator in `src/lib/validate/` (trim, NFC, title 1–80, version label optional 1–20, body 1–2,000 code points).
- Server module under `src/server/` and route handlers: publish (Admin, idempotent by request id), withdraw (Admin,
  idempotent; 409 `not_current` for a replaced one), current announcement for the caller (filtered by their close,
  for `GET /api/me` or its own route), close (every tier, idempotent), Admin history (paginated, closed counts, no names).
- Audit rows `announcement.publish` / `announcement.withdraw`, meta `{id}`.

## Out of scope
- Shell banner and help-button entry (SIM-180); Admin page (SIM-181).
- Realtime push to open tabs (OQ-168 default: none); edit, expiry, severity levels, bell items.

## Acceptance criteria
- [ ] Publish/withdraw/history are Admin only (D86 grant included); a Manager or User gets 403 from the auth wrapper
      before any write (R7). Every query is scoped by the token's `org` (R6); an id from another org answers 404.
- [ ] Invalid title, version label or body is refused with 422 before any write; stored text is trimmed NFC.
- [ ] Re-sending a publish with the same request id creates one row and returns the first result.
- [ ] Current = the org's latest published announcement if not withdrawn; withdrawing it leaves none (an older one
      never comes back). Withdraw is idempotent (no second audit row); withdrawing a replaced one gives 409 `not_current`.
- [ ] Close is stored per (org, `sub`, announcement), is idempotent, and hides only that announcement: after a new
      publish the caller sees the new one again. Closing a non-current announcement succeeds and changes nothing visible.
- [ ] Publish and withdraw each write one audit row with meta `{id}`; history lists newest first with closed counts.
- [ ] The migration is expand-only and `pnpm schema:check` passes; the previous image keeps working.

## Technical notes
- Files: `db/migrations/<ts>_announcements.sql`, `src/lib/validate/announcement.ts`, `src/server/announcements/*`,
  `src/app/api/announcements/**`, `src/app/api/me/**`.
- Architect consult (2026-12-09) suggested a `members.dismissed_announcement_id` column instead of a dismissals table;
  the spec keys closes by `sub` because the D86 grant has no member row. Settle at PLAN.
- Risks: High path (migration). OQ defaults may still change (OQ-166 to OQ-176).

## Test plan
- Unit: validator; server module (current/withdraw/close rules, idempotency, R6 scoping).
- DB integration (`pnpm test:db`): migration, unique constraints, history counts.
- Manual: publish as Admin, close as User, publish again, banner state via API.

## Notes / answers from Ming
Plan approved (2026-12-09) — Ming: "duyệt plan SIM-179, đồng ý tách 179.1, chạy tiếp". Split accepted: this ticket = schema + server module (plan.md); routes and `/api/me` moved to SIM-179.1. Planner proposes a split: SIM-179 (schema + server module) and SIM-179.1 (routes + `/api/me` field).

## Handoff

### 2026-12-09 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 default 55k, api-platform-engineer×1 default 54k, planner×1 default 88k; totals as reported, in/out split not reported)
- Done: consults saved (`consult-database-optimizer.md`, `consult-api-platform-engineer.md`); plan.md READY.
- In progress / next: waiting for Ming's plan approval (M-156) and his answer on the split into SIM-179 + SIM-179.1; then re-run `/run SIM-179` for IMPLEMENT.
- Gotchas: plan follows the spec over the ticket on the current read (returns `closed: true` instead of filtering, for the help-button entry). SIM-168 also adds a migration and a schema-check section; whichever merges second renumbers.

### 2026-12-09 — claude — DONE
- Agent calls: 3 this run (implementer×1 default 79k, reviewer×1 default 67k, security-ai-generated-code-auditor×1 default 51k; in/out split not reported). Earlier: consults + planner (see BLOCKED entry).
- Done: slice 1 (schema + server module) implemented, PASS on attempt 1, no 🔴 from security review. PR #389.
- In progress / next: Ming reviews and merges #389; CI `test:db` must be green. Then SIM-179.1 (routes + `/api/me`).
- Gotchas: reviewer could not re-run DB checks (no credentials); implementer ran them on a local PG16. 🟡 validator accepts `\p{Cf}` (follow-up). SIM-179.1 must validate `[id]` with `isCanonicalUuid` (withdraw compares ids with `!==`).

### 2026-12-10 — claude — DONE (merge with main)
- Agent calls: 0.
- Done: merged `origin/main` (SIM-168..170 missions) into the branch to clear PR #389 conflicts. Migration renamed
  `20261209150000_announcements.sql` → `20261210100000_announcements.sql` so it sorts after `20261210090000_missions.sql`
  (forward-only migrator); README bullet placed after the missions one; schema-check keeps both "1 later run applies"
  checks and the announcements section is renumbered 35 → 36 (missions took 35). No logic change.
- Checks after merge: format, typecheck + check:layers, test (7869 passed), build; on a fresh local PG16 DB: migrate
  (applies missions then announcements), schema:check (385 pass, 0 fail), migrate:smoke ok, test:db (945 passed).
- Gotchas: plan.md / impl-log.md / review.md still name the old migration file; the PR body is updated.
