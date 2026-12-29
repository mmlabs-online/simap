# BUG-042 security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: PASS. No 🔴 or 🟡 findings, one 💭 note.** I reviewed by reading only. I ran no tests or `git diff`, so the impl-log's results and its list of changed files are taken as written.

**Checked**
- **Org scope (R6):** All three statements filter `org_id = $1` in both the CTE and the outer delete: `src/server/chat/chat.ts:126-130`, `src/server/chat/images.ts:187-194`, `src/server/notifications/write.ts:71-75`. The image join also matches `m.org_id = ci.org_id`. `$1` is bound by `orgQuery` from the verified scope.
- **Live rows:** The outer delete only takes ids from `doomed`, and those are locked and past the cutoff. The image sweep checks the age of both the image and the message. The notifications delete is also limited to the recipients of that write.
- **Parameters:** Room id, recipients and times are bound. The only interpolated values are the numeric constants `cleanupBatch` (500 and 200) and `orgImageSweepBatch` (20), which no request can influence.
- **Image bytes and rows:** `chat_image` references `chat_message (org_id, id) on delete cascade` (`db/migrations/20261211150000_chat_images.sql:50-51`), so both go in the same transaction. Mentions cascade too.
- **Locks and load:** `for update [of m] skip locked` stays inside the CTE, and the statement order is unchanged. `materialized` makes the select run once, so each sweep statement now keeps its limit. This removes the old case where one post could delete far more than its batch. I found no new wait or load an outsider can trigger.
- **Planner settings:** The `enable_*=off` options exist only on the `forced` pool in `src/server/db/bounded-delete.db.test.ts:22-33,59`. That file matches only the DB test config and connects to the throwaway database. `assertTestDb` runs on both pools before any `alter table` or `truncate`, and `fileParallelism` is false. No production code uses these settings.
- **Secrets and logs:** The three product files contain no logging calls. The new test contains no credentials and uses dummy message text.

**Findings**
- 💭 `src/server/db/bounded-delete.db.test.ts:157-163, 249-253`: only the image sweep case seeds another org's expired row. If a later edit dropped `org_id = $1` from the room or notifications CTE, this file would still pass. The outer `org_id = $1` would still prevent a cross-org delete, so this is a coverage gap and not a vulnerability. Optional fix: seed one expired row in a second org for both cases, plus one for a non-recipient member in the notifications case, and assert they survive.

**Follow-ups:** none.
