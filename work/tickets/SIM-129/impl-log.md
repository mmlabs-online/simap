## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/server/chat/unread-mentions.ts` (new) | Server count of unread mentions (criterion 3) |
| `src/server/chat/unread-mentions.db.test.ts` (new) | DB tests for the query (R5, R6) |
| `src/lib/validate/unread-summary.ts` + `.test.ts` (new) | `excludeRoom` boundary validation |
| `src/app/api/me/unread-summary/route.ts` + `route.test.ts` (new) | New endpoint `{ mentions, notifications }` |
| `src/ui/notifications/notifications-api.ts` + `.test.ts` | `unreadSummary` client call |
| `src/lib/chat/unread-summary-poll.ts` + `.test.ts` (new) | 60 s summary poll |
| `src/lib/tab-title.ts` + `.test.ts` | `tabUnreadTotal`, `bellForTab`, `faviconBadgeOn` |
| `src/ui/shell/favicon-badge.ts` + `.test.ts` (new) | DOM swap/restore over a fake-able head, drift test |
| `src/ui/shell/useFaviconBadge.ts` (new) | Hook with head observer and restore on cleanup |
| `src/ui/shell/useTabTitle.ts` | One `total` drives title and favicon; summary poll and bell wired in |
| `public/icon-badge.svg` (new) | Badge image |
| `docs/spec-v1.md` | PRE-08 tab bullet and D74 pointer amended per M-141 |
| `work/decisions.md` | D131 appended (D129 was the last row) |

### Tests added / changed
- All tests listed in plan.md "Tests to write", in the files above (db test: 10 cases; the plan's "mention in disabled room" and "super_admin" included).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 1374 files, no violations
- test: Tests 5326 passed | 7 skipped (5333)
- build: exit 0
- test:db: NOT RUN. No Docker daemon and no local Postgres in this environment; `unread-mentions.db.test.ts` is typechecked and formatted only. CI runs it.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Member SSE kind `mention` for live updates (A1); `chat_message_mention (org_id, member_id, message_id)` index if EXPLAIN shows a need.
- `post()` helper in the db test has an unused `deleted` option (left; harmless).

### Scope self-check
- Could the diff be smaller? No; each file is in the plan.
- The first test run had one failure (my validator test used an all-digit UUID so "uppercase" was not uppercase); fixed in the test only.
