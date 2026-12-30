# SIM-309.2 implementation log

## Attempt 1 — 2026-12-30

Built with the plan's defaults.

### Files touched
| File | Required because |
|---|---|
| `src/server/chat/mute-vote.ts` | `endMute`; the "signal every enabled room" query moved into `notifyEveryRoom`, shared with the third agreement |
| `src/app/api/chat/mutes/[memberId]/route.ts`, `route.test.ts` (new) | `DELETE`, tier `admin` |
| `src/server/chat/mute-end.db.test.ts` (new) | DB tests |
| `src/server/rooms/rooms.ts` | Lock-order comment |
| `src/lib/chat/mute-view.ts`, `useRoomChat.ts` | `dropMuted` |
| `chat-api.ts`, `useChatMute.ts`, `useChatPanel.ts`, `MuteVoteCards.tsx`, `copy/chat.ts` | **End mute** |
| `src/lib/audit/types.ts`, `src/server/audit/audit.ts` | `people` on `chat.mute*` rows |
| `src/ui/audit/audit-state.ts`, `AuditView.tsx`, `src/ui/copy/audit.ts` | Labels and names |
| `src/app/dev/chat-mute/ChatMuteDemo.tsx` | `state=othermuted`, DELETE, `audit=1` |
| `docs/spec-v1.md` | AC 4 |
| `work/tickets/SIM-309.2/screenshots/*` | UI PR |

### Tests added / changed
- `mute-end.db.test.ts`: the 10 cases of the plan (11 tests); the first also reads `listAudit` to run the names query on Postgres
- `route.test.ts` (new): 401, 403 for user and manager, 404, 503, 200, refusal
- `mute-view.test.ts` › `dropMuted`; `chat-api.test.ts` › `endMute`; `MuteVoteCards.test.tsx` › End mute
- `audit.test.ts` › chat mute names; `audit-state.test.ts` › chat mute rows; `AuditView.test.tsx` › chat mute rows

### DB tests against a broken `endMute` (each change reverted afterwards)
| Removed | Failing tests |
|---|---|
| `for no key update` on the member row | post waiting behind the end; end waiting behind the third agreement |
| org bound of the member select (`org_id = $1 or true`) | other org's member |
| `ends_at > now` in the delete | already over |
| stop when nothing was deleted | 5 in parallel; already over |
| the room signal | signals |

The 5-parallel case passes without the member lock: the row lock of the delete already lets only one call delete.

### Checks (actual output summary)
- typecheck + check:layers: exit 0; `check-layers: 3098 files, no violations`
- format:check: exit 0
- test: exit 0; 1219 files passed, 1 skipped; 13633 tests passed, 7 skipped
- test:db: exit 0; 121 files, 2156 tests passed
- build: exit 0; `/api/chat/mutes/[memberId]` listed
- `grep -n "SIM-309.2" docs/spec-v1.md`: nothing

### Demo drive (Chromium, `/dev/chat-mute`)
- Own mute: End mute busy, then the field opens with its draft, focus on the message list, "You can post in chat again.",
  one DELETE; Enter posts.
- Others: pressed button busy, the other unavailable; "Lan can post in chat again."; the box leaves with the last row.
- `unavailable`: text under the row, button works again, focus stays. `not_found`: the row's focus goes to the list (the demo
  still lists the mute, so the row returns with the refetch).

### Choices where the plan was silent or differed
- Agree is also unavailable while a mute is being ended, and End mute while an agreement is sent: both use one send guard,
  and a dropped press on a normal-looking button was a review issue in SIM-309.1.
- The announcement of another person's ended mute is set only while the Chat tab is open, like the other announcements.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None new.

### Not verified
- A real Admin sign-in against a real server (the route is tested with a stubbed verifier, the service against Postgres).
- A screen reader, a real phone, browsers other than Chromium.
- The audit screen with real rows in the running app (made-up rows in the demo; the query is run by a DB test).

### Scope self-check
- Could the diff be smaller? no
- Diff size: +548 / -25 lines in changed files plus 389 new (tests and demo included, screenshots and this log not)

## After the review (2026-12-30, orchestrator)
- `personLabel` (`src/ui/audit/audit-state.ts`) adds the short member id (security-review.md); two tests, the SYS-03 sentence and `audit-1280.png` updated.
