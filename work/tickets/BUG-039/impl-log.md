## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/follow.ts` | Root cause: tag and pill were written at the raw head x. Now CSS-clamped; the emote gets the clamped rects; the bubble uses the shared helper (same result) |
| `src/lib/sprites/follow.test.ts` | Three regression tests; two assertions that expected a raw tag / pill x updated |
| `work/tickets/BUG-039/impl-log.md`, `screenshots/*` | Log and UI PR screenshots |

### Tests added / changed
- `follow.test.ts` › `BUG-039: a tag next to the left or right edge is clamped by its own width`
- `follow.test.ts` › `BUG-039: the pill is centred on the clamped tag`
- `follow.test.ts` › `BUG-039: the emote goes beside the clamped tag`
- Updated: the tag assertion in the first `applyFollow` test and the pill assertion in the pill test. Bubble and emote assertions unchanged.

### Failing before the fix
Test 1, written and run alone first (1 failed, 6 passed):

```
Expected: "translate3d(clamp(50%, 10px, calc(300px - 50%)), 198px, 0)"
Received: "translate3d(10px, 198px, 0)"
```

With tests 2 and 3 added, still before the fix (3 failed, 6 passed): pill received `translate3d(10px, 174px, 0)`, emote received `translate3d(42px, 173px, 0)` (expected x 62). After the fix: 9 passed.

### Browser check (plan step 5)
`next dev` on 127.0.0.1:3177, `/dev/roommap-lobby`, "Pocketed door", Playwright script outside the repo. The member was clicked to tile (0,5), then (9,3). Matrix: zoom 1 and 2, reduced motion off and on, plain / with pill / long name with pill (24 cases per run). Rects were sampled every 80 ms during the walk and at rest, against the first map `<canvas>`, tolerance 0.5 px. `LobbyDemo.tsx` was edited temporarily (query parameters for a `need_help` status and a long name) and reverted.

Values are `left..right` in px from the canvas left edge, at rest (canvas width 320 at zoom 1, 640 at zoom 2):

| Zoom | Case | Side | Tag before | Tag after | Pill before | Pill after |
|---|---|---|---|---|---|---|
| 1 | "Nguyễn Thị Hằng" | left | -52.5..84.5 | 0..137.1 | -31.5..63.5 | 22..117 |
| 1 | same | right | 235.5..372.5 | 182.9..320 | 256.5..351.5 | 203..298 |
| 2 | same | left | -36.5..100.5 | 0..137.1 | -15.5..79.5 | 22..117 |
| 2 | same | right | 539.5..676.5 | 502.9..640 | 560.5..655.5 | 523..618 |
| 1 | long name (272 px tag) | left | -120.1..152.1 | 0..272.2 | -31.5..63.5 | 32.5..127.5 |
| 1 | same | right | 167.9..440.1 | 47.8..320 | 256.5..351.5 | 192.5..287.5 |
| 2 | same | left | -104.1..168.1 | 0..272.2 | -15.5..79.5 | 32.5..127.5 |
| 2 | same | right | 471.9..744.1 | 367.8..640 | 560.5..655.5 | 512.5..607.5 |

After the fix all 24 cases had tag and pill inside the canvas at rest and in every sample while walking (0 samples outside). Before the fix every case ended outside. Reduced motion gave the same rest rects.

Screenshots (`screenshots/`, zoom 2, deviceScaleFactor 2): `left-wall-before.png` (name cut to "guyễn Thị Hằng"), `left-wall-after.png`, `right-wall-after.png` (full name visible in both). "Before" was taken with `follow.ts` from HEAD, then the fix was restored. The dev server was stopped by process id.

### Checks (actual output summary)
- typecheck: exit 0 (`pnpm typecheck`); `pnpm check:layers` exit 0, "2632 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- test: exit 0, run as two shards: 1/2 5822 passed, 1 skipped; 2/2 5444 passed, 6 skipped. No snapshot file changed
- build: exit 0
- test:db: not run (CI-only; no DB change)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The pill and emote use the estimated tag width (`tagWidth`, capped at 160 px). At a wall, beside a name wider than that, the pill sits off the tag's centre (measured: up to 56 px for the 272 px long name; about 1 px for "Nguyễn Thị Hằng"). It stays inside the map. The emote can be partly covered by a very long tag (noted in the plan).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +69 / -10 lines (source and tests)
