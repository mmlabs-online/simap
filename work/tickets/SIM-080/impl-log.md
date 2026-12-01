# Impl log — SIM-080

## Attempt 1
Files touched (all in plan): `src/lib/sprites/zoom.ts` (min param, CHECKIN_ZOOM_MIN, fitZoom, fitFloor, frameInner), `layout.ts` (comment), `ui/roomlayout/RoomMap.tsx` (minZoom, onFit, empty stage while fitting, fit layout effect), `RoomMapSection.tsx` (fitToFrame, fitKey, fitPending), `ui/seats/useRoomLayout.ts` (returns roomId, as planned), `ui/checkin/CheckinView.tsx`, `CheckinPage.tsx`.
Tests added: zoom.test.ts, RoomMapSection.test.tsx, RoomMap.test.tsx, useWheelZoom.test.ts, SeatOverlay.test.tsx, CheckinView.test.tsx (updated).
Deviation: SeatOverlay "tag classes" test compares size/style classes only; the edge-anchoring classes (left-0 vs left-1/2) legitimately differ at tiny zoom (seat near the edge).
Checks: format:check clean; typecheck ok; check:layers "1076 files, no violations"; pnpm test "4190 passed | 7 skipped"; pnpm build ok.
Out-of-plan files: none.
Follow-ups: manual browser pass (desktop and 390 px) not run here.
Scope self-check: only plan files changed.
