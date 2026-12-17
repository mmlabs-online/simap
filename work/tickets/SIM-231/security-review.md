## Attempt 1

## Security review: SIM-231, attempt 1

I had no Bash tool, so I could not run `git diff origin/main...HEAD` or the checks. I worked out the diff from `work/tickets/SIM-231/plan.md` and `impl-log.md`, then read every touched server, lib and UI path and the paths around them. The checks (typecheck, layers, test, test:db) still need to be confirmed green by whoever runs them. The impl-log says `pnpm test:db` was not run locally.

**Verdict: no security blockers.** The D217 server-side strip is correct and tightly scoped, there are no R6, R7 or R3 regressions, and the reason in the notification is safe. One should-fix: the Admin UI now hides the granter, against AC5 and the ticket's out-of-scope list.

### Findings

🟡 **The Admin member-history dialog now shows "From the system" instead of the real granter.**
- **Where:** `/home/user/simap/src/ui/points/history-format.ts:46-47`. `granterText` now returns `fromSystem` for every `grant` row, whatever the view.
- **Why it reaches Admins:** `HistoryList` (`/home/user/simap/src/ui/points/HistoryList.tsx:95`) is shared. It renders both the member's own tab (`PointsTabView.tsx:54`, `variant="member"`) and the Admin view (`MemberPointsDialog.tsx:103`, default `variant="admin"`).
- **Risk:** The API still returns the actor (`listMemberHistory` at `/home/user/simap/src/server/points/history.ts:204` is untouched), so nothing leaks. But Admins lose sight of who granted what, which hurts accountability. It breaks AC5 ("The Admin view of a member's history … still show … the real granter") and the "Admin member-history … keep the actor" out-of-scope line. The plan only verifies AC5 at the API/DB level, so no test catches it.
- **Fix:** Make the label depend on the view.
  - Give `granterText` a flag, e.g. `granterText(item, { own })`. Return `fromSystem` for `grant` only when `own` is true. Otherwise keep the earlier mission-style logic ("From <name>" / "From an administrator").
  - In `HistoryRow`, pass `own: member`.
  - Add a `HistoryList.test.tsx` case: an admin-variant grant row with `actor: {displayName: "Lan"}` renders "From Lan".
  - The member's own view stays safe either way, because the server already nulls the actor there.

💭 **Remaining D217 side channel through reversals (out of scope by the ticket; follow-up).**
- **Where:** `listOwnHistory` (`/home/user/simap/src/server/points/history.ts:144`) strips the actor only when `source === "grant"`. A `reversal` row in the recipient's own history still carries `actor.displayName` of whoever reversed it, plus `reverses: <grant ledger id>`.
- **Risk:** If the granter (or anyone) reverses a grant, the recipient can read that person's name in the raw JSON of `GET /api/points/me/history`. In practice this often names the original granter. The UI does not show it (`granterText` and `entryLabel` ignore the actor on reversals), so it is visible only through DevTools. The ticket keeps reversals out of scope deliberately, so this is not a blocker.
- **Follow-up fix:** In `hideGranterOnGrants` (`/home/user/simap/src/lib/points/history.ts:32-34`), also null the actor on `reversal` rows in the own history, unless Ming wants reversers named.

🟢 **Own history strip is correct.**
- `hideGranterOnGrants` is pure: it replaces `actor` with `null` and changes nothing else. It is applied only in `listOwnHistory`, after the query.
- `PointsHistoryItem` has no actor id field (`/home/user/simap/src/lib/points/history.ts:19`), so neither a name nor an id leaves the server for grants.
- The route keeps `withAuth({tier:"user"})` and `no-store` (`/home/user/simap/src/app/api/points/me/history/route.ts`).
- Mission and kudos rows keep their actor, as OQ-294 intends.
- The celebration is built from the own history (`/home/user/simap/src/lib/points/celebration.ts:58`), so it gets `actor: null` and cannot name the granter.

🟢 **Admin and Manager APIs and the audit trail keep the real granter.**
- `listMemberHistory` (l.196-205), `listGrantedBy` (l.210-238) and `readHistoryEntry` (l.53-65, which returns the grant and reversal response bodies to the actor) are unchanged.
- The ledger row still stores `actor: ctx.sub` and the audit row still stores `actorSub: ctx.sub` (`/home/user/simap/src/server/points/grants.ts:179,182-188`).

🟢 **The notification carries no granter.**
- The `writeNotifications` insert has no actor column (`/home/user/simap/src/server/notifications/write.ts:47-54`).
- The `pg_notify` signal carries ids and kind only.
- The payload is `{amount, excerpt?}` (`/home/user/simap/src/lib/notifications/build.ts:170`), so neither the granter's sub nor their name is stored.

🟢 **The grant reason in the payload is safe.**
- The reason is validated server-side: 1-200 characters, control characters rejected (`/home/user/simap/src/lib/validate/points.ts:23,39`).
- `toNotificationDto` keeps only known keys and passes only a string `excerpt` (`build.ts:294`).
- The copy is rendered as React text, and there is no `dangerouslySetInnerHTML` anywhere in `src/ui`. Stored XSS is not possible.
- The reason was already visible to the recipient in their history, so nothing new is disclosed.
- One small difference: unlike mission notes (`build.ts:226`, `excerpt(ref.note)`), the grant reason is not cut to 80 characters. That is acceptable because of the 200 cap. Use `excerpt(reason)` only if the shorter UI length matters.

🟢 **R6 / R7 / R3.**
- No SQL changed. Every query still goes through `orgQuery` with `org_id = $1`.
- No new auth paths or 401/403 after a write.
- No logging added, and no secrets or env access in the touched files.

### Follow-ups (out of scope)
1. Hide the reverser's actor on `reversal` rows in the own history (see the reversal note above). This needs Ming's call.
2. SIM-232/233 (bulk grant) should keep calling `pointsGranted(..., reason)`, which writes no actor. A bulk endpoint also needs `writeNotifications` to keep the `m.sub <> actor` drop and org-scoped recipients.
