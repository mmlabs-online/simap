## Attempt 1 — 2026-12-21
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2604 files, no violations".
- `pnpm test` — exit 0; "Test Files 1028 passed | 1 skipped (1029)", "Tests 11042 passed | 7 skipped (11049)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; this ticket has no server or DB change.

### Acceptance criteria
- [x] Gift cookies next to Send a cookie in all four PTS-07 entry points, only while points are on, never for oneself — evidence: `WhosHere.test.tsx:217`, `RoomChat.test.tsx:510`, `SeatDetailPanel.test.tsx:199`, `MembersView.test.tsx:487` (shown for others; hidden for self, `can` false, no prop; actions column with only `gift`). `src/ui/kudos/useThanks.tsx` builds `gift.can` from the same `canThank` call as Thanks. Wired in `CheckinPage.tsx` (chat, Online card, seat detail), `SeatsPage.tsx`, `MembersPage.tsx`. Screenshots `entries-390.png` / `entries-1280.png`: two 44 px icons per Online card row; Vietnamese names shown in full at 390 px.
- [x] Dialog: whole positive amount up to the shown balance, optional message with 0/200 counter, confirmation, one request id per gift, plain-word refusals — evidence: `gift-form.test.ts` (amount `""/0/-1/1.5/1e3/01/>max` refused, trim, over-balance 1/0 cookie(s), 200 vs 201 code points, line break, NFC, reducer steps incl. `locked` after unknown outcome), `gift-errors.test.ts` (`points_off`, `not_enough_points` + refetch, `self_gift`, `not_found`, …), `GiftDialog.test.tsx` (balance line, disabled submit, counter, "Give 20 cookies to An?" / "Give 1 cookie to An?", locked Close/Try again, sent step), `points-member-api.test.ts:185` (body, 200/201 ok, network → unavailable). Request id: `GiftDialog.tsx` keeps one id per opening (`key={recipient.id}`), `nextRequestId(…submitOutcome)` keeps it on unknown outcomes. Screenshots `form-390`, `confirm-390`, `error-390`, `empty-390`, `sent-390`, `form-1280` match the plan's copy and steps.
- [x] Sender balance refresh; recipient notification, celebration and both histories — evidence: `GiftDialog.tsx` calls `balanceChanged()` after `ok`; `CookieCelebrationProvider.tsx:202` maps it to the shell's `onOwnCheckIn` (bumps `balanceTick`, `AppShell.tsx:50`). Notification copy unchanged from SIM-258 (`cookie-copy.test.ts`). Celebration: `celebration.test.ts:236`, `celebration-lines.test.ts` ("Lan gave you 20 cookies"). History: `history-format.test.ts:131`, `HistoryList.test.tsx:141`. Screenshots `history-390` ("Gift from Nguyễn Thị Ánh" +20 / "Gift to Trần Đức Bình" −20 with the message), `celebration-390`.
- [x] Cookie rules page mentions gifts; PTS-11 wording — evidence: `cookie-rules-rows.test.ts` (earn `gift_received`, cost `gift`, new fair-play line), `CookieRulesView.test.tsx:87`, `cookie-copy.test.ts:112`; `copy.test.ts` (banned words) green. Spec PTS-13 Fair play line updated to the D233 wording (`docs/spec-v1.md:3259-3261`), as planned.
- [x] Keyboard-operable, screen-reader labelled, 390 px, component tests, screenshots — evidence: `GiftButton.test.tsx` (`aria-label="Gift cookies to Lan"` per variant), `GiftDialog.test.tsx` (`aria-describedby="hint-amount bal"`, `aria-invalid`, counter `aria-hidden`, prompt `tabindex="-1"` + submit `aria-describedby`); confirm step moves focus to the prompt (visible in `confirm-390.png`). All 10 screenshots opened: 390 px dialogs fit with footer visible, no clipping of names or buttons.

Ming verification after merge (from plan, carry to the PR):
- A real gift between two accounts in one org: sender's header balance drops at once; both Cookies histories show "Gift to …" / "Gift from …" with the message; recipient's bell shows "<sender> gave you N cookies"; celebration opens on the recipient's next navigation or notification.
- The four entry points on a phone (390 px), especially the Online card and the chat author header with two icons.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/gifts/**` imports only ui and `@/lib/**`; dev page imports ui/lib; `check:layers` green. R4: all product files are in the plan's file list. `work/backlog.md` and `work/tickets/SIM-258/ticket.md` changes are orchestrator state bookkeeping (SIM-258 → MERGED, SIM-259 → IN_PROGRESS), not product scope. R5: new logic has tests. R3/R6/R7: no server, config or auth change. D36: copy in `src/ui/copy/points.ts`, `cookie-rules.ts`, `cookie-celebration.ts`. Dev page returns `notFound()` outside development (`page.test.tsx`).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `src/ui/gifts/GiftDialog.tsx:224-225`: when the re-check in `send()` fails, `error` is dispatched and then `back`, which clears `error` again, so the user lands on the form without the message. Practically unreachable (fields cannot change on the confirm step), but dispatching `back` first (or setting the error in the same action) would be correct.
- 💭 `GiftDialog.tsx:107`: `outline-none` on the confirm prompt does not win over the unlayered global `:where([tabindex]):focus-visible` rule (`src/app/globals.css:338`), so a focus ring box shows around the prompt (`confirm-390.png`). Same as other `tabIndex={-1}` precedents; cosmetic.
- 💭 `error-390.png`: the amount field carries `aria-invalid` but has no visible error styling (only the focus ring); the error text below the fields is the only visual cue. Consistent with the existing `DialogField`.
- 💭 No screenshot of the member card or seat detail with the two text buttons; covered by component tests and the Ming phone check above.

### Follow-ups (out of scope)
- After an unknown outcome, closing the locked dialog and reopening it starts a fresh request id; if the first send did land, a second gift is possible. A short "check your history before trying again" hint or a balance re-read on close could help.
