## Attempt 1

## Security review: SIM-186 (ticket/SIM-186)

**Verdict: no blockers and nothing to fix.** All findings below are 🟢. I could only read and search files (no Bash), so I did not re-run any checks. The green check results come from `work/tickets/SIM-186/impl-log.md`.

### Findings

🟢 **R6 scoping of `listTracks` holds.** `src/server/music/library.ts:66-78`
- The query goes through `orgQuery(db, scope, …)` and filters on `t.org_id = $1`.
- The new `uploaded_by_deactivated` comes from the existing left join, which matches on both org and user: `m.org_id = t.org_id and m.sub = t.uploaded_by` (line 74). So a member's status in another org can never set the flag.
- No new join, no read across orgs, and roles are not touched. `members.tier` is not read (D127).
- `coalesce(m.status = 'deactivated', false)` (line 72) turns a missing member row into `false`. Line 83 checks `=== true`, so a missing value cannot set the flag either.

🟢 **No PII beyond what members can already see.** `GET /api/music/tracks` is open to any member, not only Admins (`src/app/api/music/tracks/route.ts:15-20`). So non-Admins also get `uploadedByDeactivated` for shown tracks. That adds nothing new:
- Members could already see the uploader's name (`uploadedByName`) on this route.
- `GET /api/members` (tier `user`, `src/app/api/members/route.ts:18`) already returns `m.status` for every member (`src/server/members/manage.ts:131`).
- The flag is one boolean. No email, employee code or date is added.

🟢 **`lounge-upload.ts` DTO field.** `src/server/music/lounge-upload.ts:48` sets `uploadedByDeactivated: false` on the uploader's own new track. That value is correct: the auth wrapper refuses a deactivated member before this point (`member_deactivated`). It exposes nothing.

🟢 **R1 layering holds.** In `DeleteDialog.tsx`, `MusicPage.tsx`, `MusicView.tsx`, `TrackCard.tsx`, `music-api.ts`, `music-state.ts` and `useMusicRows.ts` under `src/ui/music/`, every import is from `@/lib/**`, other `src/ui` files or `react`. Nothing comes from `@/server` or `server-only`.

🟢 **No client-side secrets or injection paths.** There is no `process.env`, `dangerouslySetInnerHTML` or `innerHTML` in `src/ui/music/`. Track titles and uploader names are shown as text React escapes. `remove(id)` (`src/ui/music/music-api.ts:39,47-51`) puts the id through `encodeURIComponent`, so it cannot change the URL path. It also accepts a 2xx response with no body, which fits SIM-184's 204 option. Permission for the delete stays with SIM-184's route; this ticket adds no new route, so R7 does not apply.

### Notes and follow-ups (outside this ticket's scope)
- 💭 **Test coverage note.** `src/server/music/library.db.test.ts:225-252` covers deactivated, active and no-member-row in a single org. Nothing checks across orgs that a deactivated member with the same `sub` in another org leaves the flag `false`. The join's `org_id` condition already guarantees this, and the cross-org name test at lines ~210-221 covers the same join. An extra case would be optional hardening, not a requirement.
- 💭 **Process note.** `work/tickets/SIM-186/plan.md:1` still says `Status: BLOCKED`, waiting on Q1 about the `source` column. The code now reads `source` (`src/lib/music/types.ts:41`, `library.ts:58`), so SIM-185 appears to have landed. The orchestrator should record Q1 as resolved in the plan or handoff. This is not a security issue.
