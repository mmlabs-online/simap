# SIM-137: Season colour framework and the Christmas palette

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | architecture, ui |
| Gate | plan-approval |
| Depends on | SIM-136 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/314 |

## Goal
Show the org's season colours on every page, in light and dark, from the first paint, and return to the normal theme
when the season is off.

## Scope reference
`docs/spec-v1.md` §6 SHL-04 (A separate axis from light/dark, Contrast, No flash, Sign-in and pre-org screens, Change
reaches members, Applies to every member); D146 (answers OQ-102: 7 tokens; OQ-104: last used org's season on
pre-org screens; OQ-105). SHL-02.

## Scope
- `src/styles/seasons/christmas.css`: light and dark blocks keyed on `<html data-season="christmas">`, setting only
  `--color-workspace-primary`, `--color-workspace-hover`, `--color-workspace-action`,
  `--color-workspace-action-hover`, `--color-pixel-primary`, `--color-pixel-hover`, `--color-focus`; imported in
  `globals.css`.
- Inline first-paint script (next to the theme script in `layout.tsx`, with the nonce) that applies the cached season
  of the device's last used org, also on sign-in and other pre-org screens.
- A client controller in the app shell that applies the season from the session, keeps the per-org device cache,
  follows other tabs (storage event) and re-checks the setting when the tab becomes visible (at most about every
  5 minutes); org switch and sign-out show the right season.
- Generalised token test for every season.

## Out of scope
- Storage and API (SIM-136); Admin page (SIM-139); decorations of any kind (§10).

## Acceptance criteria
- [ ] With a season on, every signed-in page shows the season tokens in light and in dark; the member's light/dark
  choice is unchanged; with it off (or an unknown key) the base tokens show.
- [ ] Token test: for each season, light and dark palettes meet the existing AA pairs, set only the 7 allowed tokens,
  and set the same tokens in light and dark; the file is imported in `globals.css`.
- [ ] First paint already has the cached season (no base-then-season flash on reload); the sign-in and pre-org screens
  use the season of the device's last used org, and the base theme when none is known.
- [ ] Switching org shows the new org's season or none; a change in another tab of the same browser applies at once;
  a returning tab re-checks the setting (throttled).
- [ ] The first-paint script handles missing or unreadable storage and unknown values (falls back to no season).

## Technical notes
- Files: `src/styles/seasons/christmas.css`, `src/app/globals.css`, `src/app/layout.tsx`, `src/lib/season.ts`
  (init script; shares the registry from SIM-136), `src/lib/session.ts`, `src/ui/auth/AuthGate.tsx`,
  `src/ui/auth/DevGate.tsx`, new `src/ui/shell/SeasonController.tsx`, `src/lib/color/tokens.test.ts`.
- Can start before SIM-136 merges by seeding the device cache; live data needs SIM-136 (`/api/me` season field).
- Risks: cascade trap (a light-only override leaks into dark, hence the equal-sets test); check the look with the
  room map's `useTimeTint`.

## Test plan
- Unit: init script in jsdom (happy path, unknown value, no account, storage throws); controller (mount, unmount,
  session change, storage event); token test.
- Manual: toggle the cache and the setting in `pnpm dev`, light and dark, reload, org switch, sign-in screen.

## Notes / answers from Ming
Gate `plan-approval`: P1 (policy `high-paths+P1`).

Plan approved (2026-12-06, batch 2026-12-06-2): Ming, in the `/run-batch` call ("Duyệt plan rồi mở PR") and the follow-up answer "Already approved, go on" (approve plans without a separate round; stop only if a plan is BLOCKED).

## Handoff
- 2026-12-06 — claude (/run-batch 2026-12-06-2) — PLANNING → BACKLOG (plan READY, approved). Consults saved; plan.md committed; predicted tier medium. Next: built on the session branch after the landing PR (tickets + plans) is merged; PRs one at a time in order SIM-136, SIM-137, SIM-138, SIM-139. Claim cleared while waiting.

### 2026-12-07 — claude — DONE
- Agent calls: 3 (implementer×1 67k, reviewer×1 68k, security-ai-generated-code-auditor×1 42k; default models)
- Done: attempt 1 PASS; security review no blockers; PR https://github.com/mmlabs-online/simap/pull/314 (real tier medium).
- In progress / next: Ming reviews and merges #314; then `/run-batch --resume` builds SIM-138 (session branch only, one PR at a time).
- Gotchas: 2 pre-existing failures in `scripts/ci-workflows.test.ts` on main (reproduced on origin/main); out-of-plan allowlist line in `scripts/check-tokens.mjs`; manual `pnpm dev` look not done.
