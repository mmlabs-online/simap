## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/time-tint.ts` | New pure UTC+7 band / next-boundary / rgba functions (plan) |
| `src/lib/sprites/time-tint.test.ts` | R5 unit tests |
| `src/ui/roomlayout/useTimeTint.ts` | Boundary timer + visibilitychange hook (`subscribeTimeTint` and `timeTintSnapshot` exported so they are testable in the node test env) |
| `src/ui/roomlayout/useTimeTint.test.ts` | R5 hook tests, fake timers, stubbed `document` |
| `src/ui/roomlayout/RoomMap.tsx` | Tint div between WalkLayer and SeatOverlay; not rendered while fitting or before hydration |
| `src/ui/roomlayout/RoomMap.test.tsx` | Tint tests (mocks useAtlas / useReducedMotion / useTimeTint; static markup) |
| `docs/art/style-guide.md` | 3-line tint note under §3 |

### Tests added / changed
- time-tint.test.ts › band by UTC+7 hour; converts from UTC, not the local zone; msToNextBand; tint alphas; tintStyle
- useTimeTint.test.ts › switches band at the boundary with fake timers; re-reads on visibilitychange
- RoomMap.test.tsx › tint layer sits before the seat overlay in DOM order (canvas, then tint); tint renders under prefers-reduced-motion; tint shows on room page and presence view; no tint before hydration. The SeatOverlay order is by code placement; the test cannot render seats without a full manifest.

### Checks (actual output summary)
- typecheck: exit 0
- format:check: exit 0 (all matched files correct)
- check:layers: 1342 files, no violations
- test: 532 files passed, 1 skipped; 5314 tests passed, 7 skipped
- build: exit 0 (Compiled successfully)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Canvas-drawn seat-state overlays sit under the tint (plan Assumptions); repaint above the tint only if Ming wants it.
- Screenshot is a static mock (atlas image cropped under each tint colour, with a sample tag above), not the real RoomMap: /tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-010-tints.png (not committed).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +330 / -2 lines including tests and docs.
