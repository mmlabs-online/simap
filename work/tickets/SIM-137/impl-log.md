## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/styles/seasons/christmas.css` (new) | Palette: light and dark blocks, 7 tokens each |
| `src/app/globals.css` | Import the season file after `tokens.css` |
| `src/lib/identity/device-keys.ts` (new) | R1: key names and `UUID_RE` for the lib init script |
| `src/ui/auth/accountId.ts`, `src/ui/auth/orgId.ts` | Import the key names from device-keys (no behaviour change) |
| `src/lib/season.ts` | Cache helpers, `commitSeason`, `seasonFromStorageEvent`, `recheckDue`, `readSeasonSetting`, `SEASON_INIT_SCRIPT` |
| `src/lib/season.test.ts` | Tests for the above |
| `src/lib/identity/flow.ts`, `flow.test.ts` | `org` parsed in `readMeResult`; "ready" carries `org` and `season` |
| `src/lib/identity/dev-flow.ts`, `dev-flow.test.ts` | `DevView` ready type and expectations |
| `src/lib/session.ts` | `Session.orgId?`, `Session.season?` |
| `src/ui/auth/AuthGate.tsx`, `src/ui/auth/DevGate.tsx` | Put org and season on the session |
| `src/ui/shell/season-sync.ts` (+ test) | Storage / publish / visibility sync, node-testable |
| `src/ui/shell/publishSeason.ts` (+ test) | Same-tab publish for SIM-139 |
| `src/ui/shell/SeasonController.tsx` | Applies session season, wires the sync |
| `src/ui/AppShell.tsx` | Mounts the controller inside both gates |
| `src/app/layout.tsx` | Third first-paint script |
| `src/lib/color/tokens.test.ts` | Shared `checkPairs`; `seasons` describe |

### Tests added / changed
- season.test.ts: cache helpers, commitSeason, seasonFromStorageEvent, recheckDue, readSeasonSetting, SEASON_INIT_SCRIPT (6 cases)
- flow.test.ts / dev-flow.test.ts: ready shape, org parsing
- season-sync.test.ts, publishSeason.test.ts: all plan cases
- tokens.test.ts › seasons: file/registry, import order, selectors, 7 tokens, AA pairs light and dark

### Checks (actual output summary)
- typecheck: 0 errors
- format:check: All matched files use the correct format.
- check:layers: 1561 files, no violations
- test: Test Files 1 failed | 613 passed; Tests 2 failed | 6334 passed. The 2 failures are `scripts/ci-workflows.test.ts` (D84 runner), failing the same way without this ticket's changes (checked with a stash).
- build: exit 0

### Out-of-plan files
- `scripts/check-tokens.mjs` — the hex-colour guard flagged `christmas.css` (and its own test fails on it); added an ALLOWLIST entry `src/styles/seasons/**` next to `tokens.css`.

### Follow-ups (noticed, not done)
- `--shadow-pixel` / `--px-*` stay base colours (outside the 7 tokens).
- Manual pass in `pnpm dev` (palette look, room-map night tint, org switch, two tabs) not run here; Ming verifies after merge.
- A failed or empty re-check also resets the 5 min throttle (no retry before the next interval).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git show --stat
