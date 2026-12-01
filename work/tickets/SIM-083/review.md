# Review — SIM-083: Chat speech bubbles on the room map

## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, "Types generated successfully", tsc clean.
- `pnpm check:layers` — exit 0, "check-layers: 1130 files, no violations".
- `pnpm test` — exit 0, "Test Files 438 passed | 1 skipped (439); Tests 4353 passed | 7 skipped (4360)" (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, needs Postgres); no server or DB change in this diff.

### Acceptance criteria
- [x] A message that arrives by poll shows a bubble above its sender's character for about 5 s; messages from the initial load do not. Evidence: `bubbles.test.ts › applyArrival: one bubble per member…` (expiresAt = now + BUBBLE_MS), `› liveBubbles drops expired entries at exactly expiresAt`; `SeatOverlay.test.tsx › bubbles › is aria-hidden and non-interactive` (bubble renders at the seat). Only poll arrivals feed bubbles: `useRoomChat.ts:135` sets `arrival` only in `refresh`. `initial()` commits `INITIAL` (seq 0, lines 74-92), and `applyMessage` (lines 197-205) leaves `arrival` alone. The hook skips seq 0 and an unchanged seq (`useChatBubbles.ts:25-30`), resets on room change (lines 20-23), and a timer drops expired bubbles (lines 32-40). There is no hook test; see the note below. Ming checks the real 5 s timing.
- [x] The bubble shows the first ~40 characters, then "…". Evidence: `bubbles.test.ts › bubbleText` (41 → 40 + "…", exactly 40 unchanged, NFD → NFC Vietnamese, emoji not split at a code point, newlines collapsed and trimmed).
- [x] One bubble per person; a newer message replaces the older bubble. Evidence: `bubbles.test.ts › applyArrival: one bubble per member, newest wins, expiry restarts` (two members give two bubbles, the last message of a batch wins, the other member's bubble is unchanged).
- [x] No bubble when the sender is not present on the map. Evidence: `bubbles.test.ts › bubbleSeats maps present members to their seat, skips absent members and expired bubbles` (absent member, empty presence, seat not in this room). `CheckinPage.tsx:143-156` computes this from the live `members` list, keyed by `memberKey`, so a checkout removes the bubble on the next presence update.
- [x] Readable at every zoom incl. fit below 1.0×; no animation under reduced motion; hidden from screen readers. Evidence: `SeatOverlay.test.tsx › bubbles › position follows zoom, class (font size) does not` (zoom 0.5 vs 2), `› uses only motion-safe animation classes`, `› is aria-hidden and non-interactive` (aria-hidden, pointer-events-none, no tabindex). The bubble is an unscaled screen-px HTML layer (`SeatOverlay.tsx:82-109`), rendered only in the presence view (`always && bubbles`, line 248), so `/rooms/<code>` and the editor get none.

Hook tests (plan deviation, accepted): the plan listed `useChatBubbles.test.tsx`. The implementer did not write it because Vitest runs in the `node` environment (`vitest.config.ts`: `environment: "node"`), and the repo has no hook tests (`src/ui/checkin/` has no `use*.test.*`). All decision logic is in the pure `src/lib/chat/bubbles.ts` and is tested. The hook only wires state and a timer. This satisfies R5 under the repo's current test setup.

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/chat/bubbles.ts` imports only `@/lib` types. `src/ui/checkin/useChatBubbles.ts` imports react and `@/lib`. `check:layers` is clean.
- R3/R6/R7/R2: not touched (no server, API, env or schema change).
- R4: the code files match plan.md's file list. `work/backlog.md` and `work/tickets/SIM-082.1/ticket.md` changed only for loop bookkeeping (SIM-082.1 → MERGED, SIM-083 → REVIEW) on the session branch.
- D36: no new UI copy (the bubble text is user content).

### Blockers from review agents
None. No review trigger applies: no `src/server/`, auth, migration, DB or workflow path changed.

### Nits (do not block)
- `SeatOverlay.test.tsx:278` "stays inside the area near edges" only asserts `left >= 0` for seat `a` at zoom 2. It does not show that the clamp actually fires, and it does not cover the right edge or the "below the seat" placement (`SeatOverlay.tsx:93-104`). A seat at x=0 and one at the right edge with a long text would test this properly.
- `motion-safe:transition-opacity` (`SeatOverlay.tsx:99`) has no opacity change to animate, so the bubble appears and disappears instantly in every mode. This still meets the reduced-motion criterion. Impl-log notes it.
- `CheckinPage.tsx:143` names the local `bubbleText`, the same name as the exported `bubbleText()` helper in `@/lib/chat/bubbles`. It does not shadow anything here because only `bubbleSeats` is imported, but `bubbleSeatsBySeat` or similar would read more clearly.
- Width estimate `text.length * 7` (`SeatOverlay.tsx:90`) counts UTF-16 units, and `BUBBLE_H = 44` assumes at most two lines. A 40-character text at 160 px may wrap to three caption lines, and then a bubble "above" a seat near the top can be clipped. Check this visually.
- Race: if a chat poll is in flight when the user posts and the poll answer lands before the post answer, the user's own message counts as "fresh" (`useRoomChat.ts:124-125`) and shows a bubble over their own character. This is rare and harmless.
- If one refresh catches up over several pages, several `arrival` commits happen in one async run. React may batch them, so only the last page's batch produces bubbles. This only matters for large backlogs.

### Follow-ups (out of scope)
- Bubble follows the walking character instead of sitting at the destination seat (impl-log follow-up).
- Own-message bubble, if Ming wants it (plan Assumptions, open point from the ticket).

### Ming verification after merge
No browser check was possible in review (no dev token or DB). Ming please check manually:
1. Two browsers or accounts in the same room on the check-in view. Post from B: a bubble appears over B's character in A within one chat poll and lasts about 5 s.
2. No bubbles on page load or when loading older history. No bubble over your own character for your own post (spec: poll arrivals only; decide whether you want own bubbles).
3. Two quick messages from B: one bubble, showing the newer text, with the 5 s restarted.
4. Long message (over 40 characters, with Vietnamese diacritics and an emoji): cut with "…", nothing garbled, and the bubble is not clipped at the top or side edges of the map (seat in the top row and at the left or right edge).
5. Fit zoom below 1.0× and phone width (390 px): the bubble text is the same size as the name tags and readable. Check whether the bubble covers the speaker's name tag or other characters in a way that bothers you.
6. B checks out or moves to another room: the bubble disappears.
7. OS reduced motion on: the bubble appears and disappears without animation.
8. Screen reader: the bubble is not announced, and the chat list carries the message.
9. Visual taste: colour, border, shadow (no tail is drawn) against the style guide.
