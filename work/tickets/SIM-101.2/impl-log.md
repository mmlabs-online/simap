## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| `src/app/api/chat/mentionable/route.ts` | new GET endpoint (AC4) |
| `src/server/chat/mentionable.ts` | org-scoped search, 5 public fields (AC4, R6) |
| `src/lib/validate/chat-query.ts` | `parseMentionableQuery` |
| `src/lib/chat/types.ts` | `MentionableMember`, `MentionableResponse` |
| `src/lib/chat/mentions.ts` | `MENTIONABLE_LIMITS`, `MentionPick`, `activeMentionQuery`, `applyPick`, `buildMentionPost`, `resolvedDistinct`, `canAddPick`, `picksAfterSend` |
| `src/lib/chat/mention-picker.ts` | new: `pickerReducer`, `pickerView`, `mentionKeyAction` |
| `src/ui/checkin/chat-api.ts` | `post(..., mentions)`, `mentionable(q, signal)` |
| `src/ui/checkin/useChatComposer.ts` | picks state, `addPick`, ranges in `send`, `picksAfterSend` |
| `src/ui/checkin/useChatPanel.ts` | forward `mentions`, `searchMentions` |
| `src/ui/checkin/useMentionSuggest.ts` | new: debounce, abort, seq guard, empty-q cache |
| `src/ui/checkin/MentionList.tsx` | new: popup |
| `src/ui/checkin/ChatComposer.tsx` | combobox wiring, keys, pick, caret restore, live region |
| `src/ui/checkin/CheckinPage.tsx` | pass `atlas`, `mentionPhotoUrl` |
| `src/ui/copy/chat.ts` | new copy (D36) |
| tests | see below |

### Tests added / changed
- `src/lib/chat/mentions.test.ts` › activeMentionQuery, applyPick, buildMentionPost (emoji/ZWJ, NFD, CRLF, round-trip through `checkChatMentions`, drops, longest first, duplicates, cap 20), canAddPick, picksAfterSend
- `src/lib/chat/mention-picker.test.ts` › mentionKeyAction, pickerReducer
- `src/lib/validate/chat-query.test.ts` › parseMentionableQuery
- `src/server/chat/mentionable.db.test.ts` › other org/deactivated, exact keys, fold, tiers, cap 8 and empty q, `%`/`_` literal
- `src/app/api/chat/mentionable/route.test.ts` › 401, 400, 503, 200 + folded q + no-store
- `src/ui/checkin/chat-api.test.ts` › post with/without mentions, mentionable
- `src/ui/checkin/MentionList.test.tsx` › markup, hints
- `src/ui/checkin/ChatComposer.test.tsx` › closed combobox, 422 mention codes keep the draft

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "check-layers: 1208 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- test: exit 0, Test Files 469 passed | 1 skipped; Tests 4669 passed | 7 skipped
- build: exit 0, "Compiled successfully"
- test:db (local Postgres): exit 0, Test Files 28 passed; Tests 457 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The planned DB test "blank display name excluded" was dropped: `members_display_name_check` (init migration) already forbids a blank name, so the `btrim(...) <> ''` filter in the query is purely defensive.
- Not run: the manual 390 px / touch / IME local runs from the plan (no browser here). The Ming verification list in plan.md still applies. Popup clipping (Card `lg:overflow-hidden`) is as analysed in the plan, not confirmed in a browser.
- `src/lib/chat/mentions.ts` now imports `prepareChatBody` from `validate/chat`, which imports `MENTION_LIMITS` from `mentions` (a cycle). Both are only used at call time, so it is safe; moving `prepareChatBody` out would be a later cleanup.

### Notes on deviations
- `ChatComposer` props are `picks` and `addPick(pick, draft)` (plan said `onPick`); `useChatComposer` returns the same names so the spread works unchanged.
- Row highlight uses `border-pixel-primary bg-tile`, shadow `shadow-card` (existing tokens).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan.
- Diff size: about +1000 / -50 lines including tests (about 600 non-test lines, as the plan estimated). No split used.
