# SIM-239: Bulk email invite on the Members page

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/518 |

## Goal
Admins and Managers paste up to 200 email addresses and send paced `simap:user` Identity invitations from simap, with a clear result per address.

## Scope reference
Spec AUT-07 (D220); OQ-305 to OQ-309 (accepted 2026-12-17); AUT-03 (invitation flow); MEM-01 (pending invitations); SYS-03 (audit); D11, D16.

## Scope
- Invite dialog "Many addresses" mode: parse (commas, semicolons, spaces, new lines, `Name <a@b.c>`), case-fold, de-duplicate, at most 200.
- Preview per row: Will invite, Invalid address, Duplicate, Already a member, Already invited (last two skipped); "Send N invitations".
- Browser sends one `identityClient.invite` call at a time, at least 500 ms apart; after each 201 records it with `POST /api/invitations` with audit meta `{role, batch}`.
- 429: pause for `Retry-After`, retry that row up to 3 times. Batch-wide refusals stop the batch; other refusals mark only that row.
- Result list (Sent, Sent not recorded, Skipped, Refused, Rate limited, Not sent), "Retry failed", "Copy failed addresses". Copy in `src/ui/copy/`.
- `validateInvitationRecord` / `recordInvitation` accept the optional `batch` id for audit meta.

## Out of scope
- Join links and codes (SIM-240, SIM-241), domain auto-join (SIM-242); any role above `simap:user` in bulk; a server-side queue.

## Acceptance criteria
- [ ] Only Admin and Manager see the mode; role is `simap:user` only; `POST /api/invitations` still refuses a role above the inviter's own (422 `role_not_allowed`).
- [ ] Parsing and preview classify every row as in AUT-07; more than 200 addresses is refused before anything is sent.
- [ ] Calls are sequential, at least 500 ms apart; 429 waits for `Retry-After` and retries at most 3 times; batch-wide refusals stop the batch.
- [ ] Each sent invitation is recorded once, with one `invitation.create` audit row carrying `{role, batch}`.
- [ ] Results and retry/copy actions behave as in AUT-07; addresses are never logged (R3).

## Technical notes
- Files: `src/ui/members/` (Invite dialog), `src/ui/auth/identityClient.ts` (reuse `invite`), `src/lib/validate/` (address parser, invitation record), `src/app/api/invitations/route.ts`, `src/server/invitations/record.ts`, `src/ui/copy/`.
- P1 → plan approval (loop.config policy `high-paths+P1`).
- Ask Identity for its documented invitation rate limit with the M-223 request (OQ-307).

## Test plan
- Unit: parser, preview classification, pacing and retry state machine (fake timers), validator with `batch`.
- API: `/api/invitations` with `batch` meta, role refusal.
- Manual (Ming): paste ~10 addresses, check emails arrive and the pending list.

## Notes / answers from Ming
- Plan approved (2026-12-17, Ming: "Duyệt mặc định 1 PR"): decisions 1-8 as defaults, one PR.
- 2026-12-17 Ming: "làm theo cả 3 hướng"; "Duyệt mặc định" (OQ-305 to OQ-320, D220).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from /idea (D220).

### 2026-12-17 — claude — BLOCKED
- Agent calls: 3 (api-platform-engineer×1, frontend-developer×1, planner×1 ~83k)
- Done: consults saved; plan.md READY (no blocking questions, 8 decisions with defaults, optional 2-PR split).
- In progress / next: Ming approves the plan (M-224), then implement → review (reviewer + security auditor) → PR.
- Gotchas: Invite dialog lives in `src/ui/invitations/`; no migration (batch only in audit meta); ~600 non-test lines.

### 2026-12-17 — claude — DONE
- Agent calls: 3 (implementer×1 ~107k, reviewer×1 ~65k, security-ai-generated-code-auditor×1 ~47k)
- Done: attempt 1 PASS; security no 🔴/🟡; PR #518 (medium tier).
- In progress / next: Ming reviews and merges #518; manual check with ~10 addresses.
- Gotchas: parser drops a bare address in a chunk that also has `<…>` (follow-up); bulk Retry-After wait uncapped up to 86,400 s (follow-up).
