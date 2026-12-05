# SIM-129 security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: PASS from security. No 🔴 and no 🟡 findings.** (Reviewed the plan's file list directly; the agent had no Bash to diff.)

- 🟢 R6 org scoping: `src/server/chat/unread-mentions.ts:26-39` uses `orgQuery` (org_id = $1 from `scope.orgId`); every join (`rooms` :30, `chat_read` :31, `chat_message_mention` :37) repeats `org_id`; member via `myMemberId` from verified `sub`/`org_id` (super-admin → 0); tier from `ctx.tier`, `members.tier` never read (D127). DB test covers other-org data (`unread-mentions.db.test.ts:153`).
- 🟢 Invisible rooms: `visibleRoomSql("r", tier)` (:35) matches the chat read path (`chat.ts:205`); same rules as `unreadState` (`chat.ts:296-298`); only an integer is returned.
- 🟢 `excludeRoom` cannot probe rooms: foreign/hidden ids give identical responses.
- 🟢 Deactivated members refused by `withAuth` 403 before the handler (`with-auth.ts:94-95`).
- 🟢 R7: `src/app/api/me/unread-summary/route.ts:11-29` wrapped in `withAuth({ tier: "user" })`; read-only, returns 400/503/200; client poll stops on the four access codes (`unread-summary-poll.ts:11-16`).
- 🟢 Validation: `src/lib/validate/unread-summary.ts:8-13` single canonical lowercase UUID, 400 before `getPool()` (`route.ts:13-14`, `route.test.ts:79-82`); bound `$4::uuid`, no user input interpolated.
- 🟢 No env, no logs, `Cache-Control: no-store`, `public/icon-badge.svg` has no script/href/event attributes.
- 🟢 R1 layering holds; `unread-mentions.ts:1` starts with `import "server-only"`.
- 💭 `src/ui/shell/favicon-badge.ts:17-37` only rewrites existing icon links to a fixed same-origin href in try/catch.

Follow-ups: `chat_message_mention (org_id, member_id, message_id)` index if EXPLAIN shows a scan; merge the duplicate member lookup in the route (plan A6).
