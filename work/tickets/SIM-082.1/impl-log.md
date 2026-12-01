## Attempt 1 — 2026-12-01

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/chat.ts` | `prepareChatBody` extracted; `normalizeChatBody` calls it (behaviour unchanged) |
| `src/lib/chat/composer.ts` (new) | key action, counter, Retry-After, composer mode |
| `src/lib/chat/sender.ts` (new) | send guard, draft after send |
| `src/lib/chat/delete.ts` (new) | `canDelete`, delete reducer |
| `src/ui/checkin/chat-api.ts` | `post`, `remove`, `retryAfterS` on 429, R7 doc comment |
| `src/ui/checkin/useRoomChat.ts` | `applyMessage` |
| `src/ui/checkin/useChatScroll.ts` | `pinNext` |
| `src/ui/checkin/useChatComposer.ts` (new) | composer state per room |
| `src/ui/checkin/useChatPanel.ts` | `tier` arg, post and delete wiring, `composer` and `actions` |
| `src/ui/checkin/ChatComposer.tsx` (new) | composer view |
| `src/ui/checkin/MessageActions.tsx` (new) | per-row delete control |
| `src/ui/checkin/RoomChat.tsx` | `composer` and `actions` props |
| `src/ui/checkin/CheckinPage.tsx` | tier, composer with check-in button, chat refresh on seat change |
| `src/ui/copy/chat.ts` | new strings (D36) |
| Tests | `src/lib/validate/chat.test.ts`, `src/lib/chat/{composer,sender,delete}.test.ts`, `src/ui/checkin/{chat-api,RoomChat}.test.ts(x)`, `src/ui/checkin/ChatComposer.test.tsx` |

### Tests added / changed
- chat.test.ts › prepareChatBody; composer.test.ts (key table, count/check, Retry-After, mode); sender.test.ts; delete.test.ts
- chat-api.test.ts › post, post failures (422/429/network, one call each), remove
- ChatComposer.test.tsx (compose, counter, errors, lock, sending, needsCheckin, readOnly, hidden)
- RoomChat.test.tsx › delete and composer slot (`pinNext` added to the `scroll()` helper)

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` green; "check-layers: 1127 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 437 passed | 1 skipped (438); Tests 4340 passed | 7 skipped (4347)"
- build: exit 0
- test:db (local Postgres, DATABASE_URL set in the shell only): "Test Files 25 passed (25); Tests 410 passed (410)"

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `pinNext` leaves its flag set if a racing poll already added the own message before `applyMessage` (next newest change then scrolls to the bottom once). Minor.
- The send guard stays busy until an in-flight post resolves, even after a room switch.
- No DOM tests: key handling, focus, the lock tick and scrolling are manual (two-browser test).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan.
- Diff size: see `git diff --stat` of the commit.
