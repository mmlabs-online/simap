# SIM-188 security review

## Attempt 1

## SIM-188 security review, attempt 1: PASS from security (no blockers)

**Limits.** I could only read files, with no shell, so I did not run `git diff` or any of the checks. I reviewed the files named in the brief straight from the worktree. The orchestrator still needs to run `pnpm test`, `pnpm test:db` and `pnpm schema:check` before PASS (R5).

### Findings

**🟢 R6 org scoping is correct.**
- `/home/user/simap-wt188/src/server/points/missions.ts:544-573`: the mission and its claims are read with `org_id = $1` from `scope`. The claims query joins `members` on `org_id` as well as `id`.
- `/home/user/simap-wt188/src/server/notifications/write.ts:47-53`: the notification insert joins `members m on m.org_id = o.org_id and m.id = e.member_id`. A member id from another org therefore cannot get a row.
- DB tests cover the other-org cases at `/home/user/simap-wt188/src/server/points/missions-api.db.test.ts:674` (claim) and `:720` (mission).

**🟢 R7 holds.**
- No new 401/403 paths.
- Turning points off (`POINTS_OFF`, missions.ts:543) and the refusals at :555 and :557 all return before any write.
- Notifications are written last (missions.ts:680), inside the same `withTx` as the decision.

**🟢 Recipients are correct.**
- Notifications go only to `k.member_id` of claims that were actually decided (missions.ts:671-677).
- Replays (:596-604), skips, and claims that lose the conditional-update race (:635-637) push no event.
- The decider is excluded twice: `own_claim` skips approval of their own claim (:611), and `writeNotifications` drops any row where `m.sub = actorSub` (write.ts:53). A Manager who rejects their own claim therefore gets no notification.

**🟢 Payload contents and size are bounded.**
- Payload keys are `mission`, `amount` (approve only) and `excerpt` (`/home/user/simap-wt188/src/lib/notifications/build.ts:189-206`).
- Each value is capped:
  - The title is at most 100 characters (DB check in `20261210090000_missions.sql:25`).
  - The note is validated by `pointsReason`: single line, length-capped (`src/lib/validate/missions.ts:163-168`). It is then cut to an excerpt of about 80 graphemes with the whitespace collapsed (`src/lib/push/payload.ts:24-36`).
- The entity id is the claim id, so no member or ledger ids are exposed.
- `toNotificationDto` (build.ts:251-283) whitelists keys and type-checks `amount` as a positive safe integer.

**🟢 Showing the manager's note is acceptable.**
- The claimant can already read the full note through `CLAIM_SELECT` (missions.ts:398, :415). Ming approved showing an 80-character excerpt (D-2).
- Only the claimant receives it, and Web Push still carries only `chat_mention`, so the note never reaches a lock screen.
- The bell renders the text as a template string (`/home/user/simap-wt188/src/ui/copy/notifications.ts:18, 76-78`). There is no `dangerouslySetInnerHTML` under `src/ui/notifications` or `src/ui/copy/notifications.ts`, so React escapes it.

**🟢 The migration is expand-only.**
- `/home/user/simap-wt188/db/migrations/20261210150000_mission_claim_notifications.sql:5-14` drops the kind check and re-adds it with every earlier kind plus the two new ones.
- `lock_timeout` is set.
- The previous image never writes the new kinds.

**💭 Rejected claims of departed members still get a row.**
- missions.ts:610-627 runs the member-status checks only on approve. Rejecting a pending claim of a deactivated or departed member still writes a notification to that member.
- It stays in their org, is harmless, and is removed by the usual retention cleanup. No change needed unless the spec says otherwise.

**💭 Claimants without a linked account get no notification.**
- write.ts:53 `m.sub <> $2` is NULL when `m.sub` is null, so a claimant with no linked sub gets no row.
- This is existing pipeline behaviour shared by all kinds, not a regression.

### Follow-ups (out of scope)
- None needed for security.
