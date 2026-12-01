# Impl log — SIM-085

## Attempt 1
Files touched: all files in plan.md Files table (ChatComposer, MessageActions, RoomChat, WhosHere, CheckinSidePanel, CheckinView (comment), copy/chat, copy/checkin, copy/presence, lib/chat/delete, their tests, docs/spec-v1.md). Also `CheckinView.test.tsx` (test names only, allowed by plan).
Tests added: toggleReveal x3; composer one-row + no-second-row; RoomChat Unsend reveal classes, own/admin, no data-revealed, confirm not wrapped, autofocus after cancel, deleted row dashed/unsent; WhosHere card + Present; side panel Online tab.
Checks: `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test` all exit 0 (450 files passed, 4470 tests passed).
Out-of-plan files: none.
Follow-ups: "(You)" on Online list if Ming wants it.
Scope self-check: no logic changes to key/IME handling; delete* copy keys kept; reduced motion already handled globally in globals.css.
