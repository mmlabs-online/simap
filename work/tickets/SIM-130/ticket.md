# SIM-130: Bell notification when a member is mentioned in room chat

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, ui, security |
| Gate | plan-approval |
| Depends on | SIM-101, SIM-093.2, SIM-129 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/272 |

## Goal
A member mentioned in room chat always finds out, even with Web Push off or not configured: the mention also lands in
their in-app bell (NTF-01) and links to that room's chat.

## Scope reference
- `docs/spec-v1.md` NTF-01 *Events* (new event, amends the list) and PRE-08 *Mentions and push* (SIM-101, D106).
- `work/decisions.md` D105 (Web Push for mentions, unchanged), D106, D118 (NTF-01), D131 (tab count, SIM-129).
- Request: Ming, 2026-12-03, after reporting that mentioned members see no notification (Web Push needs M-123's VAPID
  keys and a per-browser opt-in, so today a mention can reach nobody).

## Scope
- New NTF-01 kind (e.g. `chat_mention`): written for each mentioned member except the author, in the same transaction
  as the chat message (SYS-02), with the room and message as the entity ref and the sender name plus a short excerpt
  as the payload summary.
- Forward-only, expand-only migration widening `notifications_kind_check` (as `20261204090000_notification_device_import.sql` did).
- Bell list renders the new kind ("<Sender> mentioned you in <Room>") and clicking it opens that room's chat on the
  check-in view (same target as the push click, SIM-102.2).
- The member SSE `notification` signal fires as for other kinds (SIM-093.4), so the bell and the tab update live.
- Spec NTF-01 *Events* and PRE-08 amended; a new D row.

## Out of scope
- Changing Web Push (D105) or its suppression rules (SIM-102.3).
- Notification preferences, muting, digests (NTF-01 non-goals).
- Bell notifications for ordinary (non-mention) chat messages.

## Acceptance criteria
- [ ] Posting a message that mentions members A and B (author C) creates exactly one `chat_mention` notification for A
      and one for B, none for C, in the same transaction as the message; a failed post creates none.
- [ ] A message that mentions the same member twice creates one notification for them.
- [ ] Notifications are org-scoped (R6); a mention can only target active members of the author's org (existing
      SIM-101 validation), and the recipient reads only their own rows.
- [ ] The bell shows the new item with sender, room and time; clicking it marks it read and opens that room's chat.
- [ ] The tab count from SIM-129 does not count one mention twice (bell notification + unread mention): the rule is
      fixed in the plan and covered by a test.
- [ ] Unit tests for the kind's text and link; DB tests for the write (fan-out, duplicate mention, self-mention,
      other org).

## Technical notes
- Files: `db/migrations/<ts>_notification_chat_mention.sql` (High path), `src/server/chat/chat.ts` (send path, mention
  insert near the existing `chat_message_mention` write), `src/server/notifications/write.ts`, `src/lib/notifications/*`
  (kind list, text), bell UI under `src/ui/notifications/`, `src/ui/copy/notifications.ts`, spec + decisions.
- Risks / open questions (planner to propose defaults for Ming at plan approval):
  1. Unsend: when a message is unsent, delete or keep its mention notifications? (Suggest delete unread ones.)
  2. Reading the chat: should reading the room's chat past that message also mark the mention notification read?
     (Suggest yes, else the bell keeps stale items.)
  3. Suppress the bell item when the member is already reading that room, as push does (SIM-102.3)? (Suggest no: the
     bell is a record; rule 2 clears it.)
  4. Double count with SIM-129's "mentions elsewhere": drop the mention term from the tab total once this ships, or
     keep it and exclude `chat_mention` from the bell term.
  5. Spam: a member mentioned in many messages gets many rows; group per room while unread, or one per message?
- Plan approval needed: migration (High path).

## Test plan
- Unit: notification text/link for the new kind; tab total rule.
- DB (`pnpm test:db`): fan-out, duplicate, self, other org, unsend rule, read rule.
- Manual: two accounts, A mentions B with push off: B's bell shows the item within seconds; clicking opens the room.

## Notes / answers from Ming
- Plan approved (2026-12-03, Ming: "duyệt plan SIM-130, chạy tiếp"): assumptions A1–A13 as written.
- 2026-12-03, Ming: "tạo ticket thông báo chuông khi bị nhắc tên" (scope request; adds an NTF-01 event).

## Handoff
- 2026-12-03 — /ticket — BACKLOG; next: /run SIM-130 (plan stops for Ming's approval, High path).

### 2026-12-03 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 29k, api-platform-engineer×1 49k, planner×1 121k; default models; in/out split not reported)
- Done: consult (db, api), plan.md READY with assumptions A1–A13 for Ming.
- In progress / next: Ming approves the plan (M-142), then /run SIM-130 resumes at IMPLEMENT.
- Gotchas: entity ref must be the room (new entity type `room`), message id in the payload (bigint vs uuid); schema-check.mjs check 20 uses `room` as its refused example and must change; re-check D132 and the migration timestamp at implement time.

### 2026-12-03 — claude — DONE
- Agent calls: 10 (database-optimizer×1 29k, api-platform-engineer×1 49k, planner×1 121k, implementer×2 103k+25k, reviewer×2 67k+?, security-ai-generated-code-auditor×2 60k+37k; default models; in/out split not reported)
- Done: plan approved (M-142); attempt 1 implemented; review 1 REWORK (3 db test fixture errors, found with a local Postgres 16); rework fixed tests only; review 2 PASS with test:db 589/589, schema:check and migrate:smoke ok; security no 🔴.
- In progress / next: Ming decides the 🟡 (strip `excerpt` from already-read items on unsend); Ming merges the PR.
- Gotchas: a throwaway Postgres 16 can run in this container (/usr/lib/postgresql/16, cluster under /var/tmp, port 55432) — use it for test:db instead of leaving it to CI.
