
## Attempt 1

Files touched (each required by plan.md):
- `src/lib/chat/bubbles.ts` (new): pure helpers (bubbleText, applyArrival, liveBubbles, nextExpiry, bubbleSeats).
- `src/lib/chat/bubbles.test.ts` (new): unit tests for the above.
- `src/ui/checkin/useChatBubbles.ts` (new): hook applying each new `arrival.seq` once, one timeout to the next expiry, reset on room change.
- `src/ui/checkin/useChatPanel.ts`: also returns `arrival`.
- `src/ui/checkin/CheckinPage.tsx`: uses the hook, computes `bubbleSeats`, passes `presenceView.bubbles`.
- `src/ui/roomlayout/RoomMap.tsx`: optional `bubbles` in `PresenceMapProps`, passed to `SeatOverlay`.
- `src/ui/roomlayout/SeatOverlay.tsx`: `Bubble` component (screen px, clamped, aria-hidden, pointer-events-none, motion-safe only).
- `src/ui/roomlayout/SeatOverlay.test.tsx`: bubble tests (aria-hidden, zoom, edge clamp, motion-safe, none without bubbles).

Deviation from plan: `useChatBubbles.test.tsx` NOT written. Vitest runs in the `node` environment (no DOM, no hook renderer), so the hook cannot be tested. The logic (truncation, one per person, expiry, presence filter) is in the pure `bubbles.ts` and tested there; the hook is only state and timer wiring. `RoomMap.test.tsx` not changed (not needed).

Tests added: bubbles.test.ts (8 tests), SeatOverlay.test.tsx (5 tests).

Check results (all run):
- `pnpm format:check`, `pnpm typecheck && pnpm check:layers`: pass
- `pnpm test`: Test Files 438 passed | 1 skipped (439); Tests 4353 passed | 7 skipped (4360)
- `pnpm build`: pass

Out-of-plan files: none.
Follow-ups: the bubble appears at the destination seat while a walker is still walking; the "fade" is only a `motion-safe:transition-opacity` class (no keyframe entry animation). Hook is untested (no DOM env).

Scope self-check: only the listed files changed.
