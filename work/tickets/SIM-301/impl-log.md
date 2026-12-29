## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/tug.mjs` | `FLOOR_ROWS`, `floorRope`, and the ten win and lose frames use it. |
| `public/sprites/tug.png` | Regenerated with `pnpm sprites:tug --export`. |
| `src/lib/sprites/tug.ts` | `TUG_ROPE_FLOOR_ROWS`, the comment on `TUG_ROPE_ROWS`, sheet version `679db6fb71af`. |
| `src/ui/tug/TugStage.tsx` | One flat path on the result (`slack` and pose `win` or `lose`). |
| `scripts/sprites/tug.test.ts` | Rope rows per pose; the 19 other frames pinned. |
| `src/ui/tug/TugResult.test.tsx` | Rope path per state. |
| `docs/art/style-guide.md` | The rope rule. |
| `work/tickets/SIM-301/screenshots/` | Ten results at 390 px (dsf 2) and `contact-before-after.png`. "won" and "lost" are the player's. |

### Tests added / changed
- `scripts/sprites/tug.test.ts` › the other 19 frames are unchanged (hashes taken from the untouched generator; passed there before any edit: 9/9)
- same › exact frame list, frame size and rope rows ...; › the silhouette edge ...; › every pose stands on row 61 ... (rope rows per pose)
- `src/ui/tug/TugResult.test.tsx` › a decided match lays the rope flat; › an undecided finished match keeps the rope to the paws

### Differences from the plan
- Elephant `lose`: `floorRope([22, 57])` is called before the far front leg, not at the old place in the draw order.
  At the old place the rope covered that foot and its toenails; now the foot is painted over the rope. The end point
  is the plan's.
- The other nine paths are the plan's starting points; none needed a change.
- The eye check used the single-file demo (`pnpm demo:tug`: the real sheet and rules), not `pnpm dev`. No server was
  started.

### Drawing checks
- Sheet compared with the previous one by cell: only the `win` and `lose` columns of the five rows differ.
- Frames compared with a rope-less render: the only animal pixels that differ are the body's outline or line where it
  lies on the rope.
- All ten results by real matches with the SIM-294 scripted player, before (`origin/main`) and after; all first
  attempt, no console errors, no requests. The plan's forced-result fallback was not used.
- Also: reduced motion (one won, one lost), 320x568, 844x390, 1280x800 (one won, one lost each). No step or gap at the
  join. Sending state: both sides shifted 18 px, rope and opponent stay together. Refused result: the curve to the
  paws, as before.
- At the join the pattern changes: the frame's rope has a light top row and slanted twist, the sheet's has dashes. This
  is how the rope already looks during a match.

### Checks (actual output summary)
- typecheck: exit 0; `check:layers`: 2964 files, no violations
- format:check: all matched files use the correct format (3128 files)
- test: 12757 passed, 7 skipped, exit 0 (first run, no timeout)
- build: exit 0; `check:dev-bundle`: no dev-token strings
- `pnpm demo:tug`: rebuilt, `.cache/tug-demo.html`
- office atlas and `assets/art/export`: no diff against `origin/main`

### Not verified
- No real phone and no browser other than headless Chromium.
- The real server and `pnpm dev` `/dev/tug` page were not opened.
- "Trying again" was looked at only as the sending state; the "could not confirm" message itself was not waited for
  (the refused result stands in for it, and a unit test covers `unconfirmed`).
- `pnpm test:db` (no database change).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- While the result is being sent, the drawing can still show a peak (plan, default 3).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +103 / -27 lines of code and docs, plus the sheet and screenshots.
