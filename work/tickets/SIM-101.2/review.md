## Attempt 1 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1208 files, no violations"
- `pnpm test` — exit 0, "Test Files 469 passed | 1 skipped (470); Tests 4669 passed | 7 skipped (4676)"
- `pnpm build` — exit 0 (route table printed; `/api/chat/mentionable` built as dynamic)
- `pnpm test:db` (local Postgres, `vitest.db.config.ts` includes `src/**/*.db.test.ts`, so `mentionable.db.test.ts` runs) — exit 0, "Test Files 28 passed (28); Tests 457 passed (457)"
- All results match impl-log.md attempt 1.

### Acceptance criteria
- [x] AC1: typing @ plus letters lists matching active members; arrows, Enter, Tab and Esc work; Enter sends only when the list is closed. Evidence:
  - Token detection: `mentions.test.ts` › activeMentionQuery (3 cases: start/space/newline; token end; a@b, @@x, composing, long query, selection → null).
  - Key logic: `mention-picker.test.ts` › mentionKeyAction (6 cases) and pickerReducer (6 cases: seq/stale, wrap, Esc until the query changes, zero results count as closed).
  - Markup: `MentionList.test.tsx` (listbox/options/aria-selected/min-h-11/no button); `ChatComposer.test.tsx` › "the textarea is a closed combobox".
  - Wiring, read in `ChatComposer.tsx`: `mentionKeyAction` runs before `composerKeyAction` and returns early; the pick happens on `onClick`, and `onPointerDown` preventDefault on the listbox keeps focus.
  - Not covered: a real keyboard/touch run in a browser (see Ming verification).
- [x] AC2: picking inserts `@Display name ` and the POST carries code-point ranges. Evidence:
  - `mentions.test.ts` › applyPick (2 cases) and buildMentionPost: emoji + ZWJ, NFD vs NFC with trimming, CRLF, and "ranges pass checkChatMentions on the prepared body" (round trip through the real validator).
  - `chat-api.test.ts` › "post sends { body } without mentions and { body, mentions } with them".
  - `useChatComposer.ts` `send` passes `buildMentionPost(sent, picksRef.current).mentions`.
- [x] AC3: editing over a picked mention drops it silently. Evidence: `mentions.test.ts` › "drops an edited name and a deleted mention", "@Ann does not claim @Annabel, x@Ann is not claimed, @Ann, is kept", "longest first", "same member twice / extra pick dropped", "same name keeps pick order", "caps at 20 ranges".
- [x] AC4: `mentionable` returns only active members of the caller's org, with no email, seat or device data. Evidence:
  - `mentionable.db.test.ts` (6 tests, run locally and green): other org and deactivated excluded; exact JSON keys; fold (`do` finds `Đỗ`); three ranking tiers; cap 8 and empty q; `%`/`_` literal.
  - `route.test.ts`: 401 with the service not called; 400 for 51 code points and for a repeated q; 503; 200 with folded q, `orgId` scope and no-store.
  - Server code `src/server/chat/mentionable.ts:31-44` uses `orgQuery` with `org_id = $1`.
- [x] AC5: a refused send (422 `invalid_mention` / `too_many_mentions`) shows a clear message and keeps the draft. Evidence:
  - `ChatComposer.test.tsx` › "%s shows the api copy and the draft stays in the field" (both codes).
  - `mentions.test.ts` › "keeps picks on failure…".
  - `useChatComposer.ts` uses `draftAfterSend` (keeps the draft unless ok and unchanged), which existing `sender.test.ts` covers.
- [x] AC6: copy lives in `src/ui/copy/`; the 390 px layout is checked by markup only. Evidence:
  - Copy: all new strings are in `src/ui/copy/chat.ts`. No literal UI strings in `MentionList.tsx` or the `ChatComposer.tsx` diff.
  - 390 px: the layout follows from classes (`absolute inset-x-0 bottom-full max-h-44 overflow-y-auto` inside a `relative` row wrapper; `truncate` names; `min-h-11` rows, test-asserted). No browser run was possible in this session.

**Judgment on the manual checks:** the automated evidence is enough for PASS. All behaviour that can break silently is pure, unit-tested lib code:
- token detection, range building, the 5-member limit, key decisions and the picker state machine;
- the server query, which is DB-tested.

The React wiring left untested is thin; I read it line by line (see above). What remains is rendering and platform behaviour that only a browser can show. That is P3 and Gate `none`, and Ming must verify it before or after merge (list below). The PR description must carry this list.

### Ming must verify (manual, not run in this session)
1. Desktop, check-in view: type `@`, `@ng`, `@do` (should find `Đỗ …`). ArrowUp/Down wrap. Enter and Tab pick. Esc closes and does not close the panel or dialog. Enter sends only when no suggestion list is shown. The sent message renders the mention highlight; also try `😀 @Name hi`.
2. 390 px width (devtools): the popup sits above the field, spans the composer row, is not clipped by the Card (`lg:overflow-hidden`), rows are ≥ 44 px, and long names truncate.
3. Real phones (iOS Safari, Android Chrome + Gboard):
   - tapping a suggestion keeps the keyboard up;
   - scrolling the list by touch does not pick;
   - a tap never also triggers Send.
4. IME (Vietnamese Telex on macOS/iOS): no opening or picking during composition; the list opens for the token after the composition commits.
5. Pick a member, deactivate them in another tab, then press Send: the `invalid_mention` message shows, and the draft and pick are kept.

### Issues
None blocking. No should-fix items.

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` is clean. The route imports server and lib only. `src/server/chat/mentionable.ts` starts with `import "server-only"`. UI files import lib only.
- R6: org scoping goes through `orgQuery`, with `org_id = $1` from `ctx.scope`.
- R7: the route is read-only. It returns only 400 `invalid_request`, 503 `unavailable` and 200; auth codes come only from `withAuth`.
- R3: no env or secrets.
- R4: every changed `src/` file is in the plan's file table. The work files are ticket artifacts. No High path changed.
- R5: new logic has tests. The plan's DB test "blank display name excluded" was dropped with a valid reason: `members_display_name_check` already forbids blank names (impl-log).

### Blockers from review agents
None. `security-review.md` attempt 1 reports no blockers and three 🟢 notes.

### Nits (do not block)
- `src/lib/chat/mentions.ts:93` (`applyPick`): when the token is followed by a newline or tab, the caret is left right after the name. For a single-word name (e.g. `@An` picked before a line break), the next `onSelect`/`onKeyUp` finds `@An` as a token again and reopens the list, so the next Enter picks instead of inserting a newline. This is harmless (the duplicate pick is dropped by `buildMentionPost`) but surprising.
- `ChatComposer.tsx`: `aria-expanded`/`aria-controls` follow `view.fresh` even when `mode !== "compose"` hides the list. Unreachable in practice because the field is disabled or the list is closed.
- `useMentionSuggest.update(null)` dispatches a fresh state on every caret event with no token. This causes extra renders on each keyup/select. Could early-return when the state is already idle.
- While the request for the current query is pending, Enter is swallowed. If the request hangs, Enter cannot send until it fails (the Send button still works).
- Import cycle `lib/chat/mentions.ts` → `lib/validate/chat.ts` → `lib/validate/chat-query.ts` → `lib/chat/mentions.ts`. It is safe because nothing is used at module init (impl-log notes it).
- Security note 🟢1: add a DB test case with a literal `\` in `q`.

### Follow-ups (out of scope)
- Move `prepareChatBody` out of `validate/chat.ts` (or `MENTION_LIMITS` out of `mentions.ts`) to break the import cycle.
- Per-user rate limit for search-style read endpoints (from security-review).
- Wider avatar photos in the suggestion rows (only cached chat-author photos show today; plan assumption).
