## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format." (exit 0)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1561 files, no violations"
- `pnpm test` — exit 1: "Test Files 1 failed | 613 passed | 1 skipped (615); Tests 2 failed | 6334 passed | 7 skipped". Both failures are in `scripts/ci-workflows.test.ts` (D84 runner: "every job's runs-on is the D84 runner expression", "runs-on resolves per SIMAP_RUNNER and the dispatch input"; `Received: "ubuntu-latest"` / `not an expression: ubuntu-latest`). Reproduced on a clean `git worktree` of `origin/main` (fe5901f): `vitest run scripts/ci-workflows.test.ts` → "Tests 2 failed | 18 passed (20)", same two tests, same errors. Pre-existing on `main`, unrelated to this diff (no `.github/` or `scripts/ci-*` file changed). Every other test, including all new and changed ones, passes. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; this diff has no DB or server change.

### Acceptance criteria
- [x] AC1 season tokens in light and dark, light/dark choice unchanged, off/unknown → base — evidence: `season.test.ts › commitSeason sets/removes data-season and the cache…` (asserts `dataset.theme` stays "dark"), `readSeasonSetting` unknown key → null, `flow.test.ts › viewForMe ready carries org and season`; `SeasonController` mounted first in `ShellWithBadge` (`src/ui/AppShell.tsx:35`), inside both gates; no code in the diff writes `data-theme`; CSS blocks keyed on `[data-season]` / `[data-season][data-theme="dark"]` (`src/styles/seasons/christmas.css`). Visual look is Ming's after-merge step.
- [x] AC2 token test — evidence: `tokens.test.ts › seasons` (file ↔ `SEASONS` key, imported after `tokens.css`, exactly one light and one dark selector, only the 7 tokens and equal sets, `checkPairs` AA on `base light + season light` and `base light + base dark + season light + season dark`), all green.
- [x] AC3 first paint, pre-org screens use last org's season, base when unknown — evidence: `season.test.ts › SEASON_INIT_SCRIPT` (account+org pointer, `.last` fallback incl. malformed ids, no org / no entry / unknown value → unset); `src/app/layout.tsx:46-51` third inline script with `nonce` and `suppressHydrationWarning`, directly after the theme script; controller never clears `data-season` on unmount (sign-out keeps it).
- [x] AC4 org switch, other tab, throttled re-check — evidence: `season-sync.test.ts` (storage event own org applies / other org, `.last`, non-local ignored; ≥5 min fetch and commit, <5 min and hidden do nothing; error keeps season; stop aborts and drops late answer; publish event aborts in-flight and resets throttle); controller sits under `<Fragment key={view.generation}>` (`AuthGate.tsx:627`) and re-applies `session.season` in `useLayoutEffect([orgId, season])`. `GET /api/org/settings` is `tier: "user"` (`src/app/api/org/settings/route.ts`), so the re-check works for every member.
- [x] AC5 missing/unreadable storage and unknown values — evidence: `SEASON_INIT_SCRIPT › getItem throws or localStorage is undefined -> no season, no throw`, unknown value case; script wraps everything in its own try/catch, separate from the theme script.

Ming verification after merge (carry to the PR): palette look on a real screen (red/green with gold focus in dark), room map with the evening/night `useTimeTint` overlay in dark, focus ring on red buttons in both themes; manual pass in `pnpm dev` (reload without flash, org switch, sign-out to sign-in, two tabs).

### Scope
All changed `src/` files are in the plan's file list. `scripts/check-tokens.mjs` (one ALLOWLIST line for `src/styles/seasons/**`) is out of plan and justified in impl-log (the hex-colour guard and its test reject the palette file otherwise); not a High path. `work/backlog.md`, `work/batches/2026-12-06-2.md` and other tickets' `ticket.md` State lines are the orchestrator's board sync (commit cf0e1e6), not implementation. No High path changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: lib files import lib only (`device-keys.ts`, `season.ts`, `session.ts`), ui imports lib via `@/`, `layout.tsx` imports lib; `check:layers` clean. R6: the only data read is `GET /api/org/settings` scoped by the token's org; `orgId` comes from `/api/me` (UUID-validated); late answers dropped after stop/org switch. R7: no route handler changed; the re-check is a GET. R3: no env, secrets or PII; cache stores season keys and org UUIDs only. R5: new logic has tests.

### Blockers from review agents
None (`security-review.md` attempt 1: no blockers).

### Nits (do not block)
- `src/ui/shell/season-sync.ts:41` `type Listener = (e: any) => void;` — `unknown` plus casts in the handlers would avoid `any`.
- `readMeResult` puts `org` parsing inline in the object spread (`flow.ts:146-148`); a small helper would read more easily.

### Follow-ups (out of scope)
- `scripts/ci-workflows.test.ts` fails 2 tests on `main` (D84 runner expression vs `ubuntu-latest`); needs its own BUG ticket so `pnpm test` is green again.
- `--shadow-pixel` / `--px-*` stay base colours under a season (outside the 7 tokens, D146).
- A failed or empty re-check also resets the 5-minute throttle (no retry before the next interval) — by design, noted by the implementer.
