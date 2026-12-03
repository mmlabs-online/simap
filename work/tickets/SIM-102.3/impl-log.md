## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `public/sw.js` | presence ask, `shouldSuppress`, `handlePush` (AC1, AC2, AC5) |
| `src/lib/push/presence.ts` (+ test) | page reply + `chatOnScreen` (AC1) |
| `src/lib/push/hint.ts` (+ test) | flag storage + `showPushHint` (AC3, AC4) |
| `src/ui/push/usePushPresence.ts` | answers the worker over the MessageChannel |
| `src/ui/push/ChatPushHint.tsx`, `ChatPushHintView.tsx` (+ view test) | one-time hint (AC3) |
| `src/ui/copy/push.ts` | hint copy (D36) |
| `src/ui/checkin/RoomChat.tsx` (+ test) | `hint` slot |
| `src/ui/checkin/CheckinPage.tsx` | hook call, hint passed to `RoomChat` |
| `src/ui/push/service-worker.test.ts` | `shouldSuppress` table, push presence cases, string guard |

### Tests added / changed
- service-worker.test.ts › `sw.js shouldSuppress`, `sw.js push presence` (visible confirm, hidden/other room/Online/null room shown, silent 250/350 ms, two clients, malformed replies, postMessage throws, matchAll rejects, no clients, bad JSON, string guard)
- presence.test.ts, hint.test.ts, ChatPushHintView.test.tsx, RoomChat.test.tsx (hint slot)

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "check-layers: 1265 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 492 passed | 1 skipped; Tests 4862 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The hint link click also moves focus to the composer before navigating (one shared `onDismiss`); harmless, split the handlers if wanted.
- The click path's `waitForAck` does not close its port.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +330 product/test lines in new files, small edits elsewhere.
