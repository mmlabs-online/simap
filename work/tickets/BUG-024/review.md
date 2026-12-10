## Attempt 1 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer, whole branch at 17afc58)
- `pnpm format:check` — pass (exit 0; "All matched files use the correct format.")
- `pnpm typecheck && pnpm check:layers` — pass; "check-layers: 2086 files, no violations"
- `pnpm test` — pass; Test Files 817 passed | 1 skipped, Tests 8341 passed | 7 skipped (matches impl-log)
- `pnpm build` — pass (exit 0)
- `pnpm test:db` — CI only, not run (no DB change)

### Acceptance criteria
- [x] 1 Regression test fails on `main`, passes after — `src/ui/AppShellView.test.tsx` › "AppShellView cookie balance (BUG-024)". On `main` there is no `cookieBalance` prop and no `shellCopy.cookieBalance`, so the render, balance-0 and grouping tests cannot pass (impl-log: 3 failed before the fix); all pass now.
- [x] 2 Cookie icon + `formatPoints` number left of the theme toggle — test checks `/sprites/cookie.png`, `>120<` and link index < toggle-label index; `src/ui/AppShellView.tsx:172-181`.
- [x] 3 Hidden when points off / unknown / failed — tests for `null`, omitted and signed out; `useOwnBalance.ts:27-30,43` returns null unless signed in and `gate.on`; `balanceFromResult` maps every `!ok` and malformed spend to null (`own-balance-state.test.ts`).
- [x] 4 Accessible name "Cookies: 120" — test asserts `aria-label="Cookies: 120"`.
- [ ] 5 Links to the Cookies tab — the href is right, but the link is a plain `<a>` (full document reload), see Issue 1.
- [x] 6 Updates on the next read — effect deps `[api, signedIn, gateOn, orgId, pathname]` (`useOwnBalance.ts:42`), sequence counter guards stale answers. No state test of the hook itself (plan row 6 named one); accepted, the pure mapper is tested and the hook is thin.
- [x] 7 No API/DB change — `git show HEAD --stat`: no `src/app/api`, `src/server` or `db` files. R6 holds: `/api/points/me` is scoped by the token's org.
- [x] 8 Spec amended — `docs/spec-v1.md:1087-1089` (SHL-01, directly after the header/nav bullet as planned) and `:2301` (PTS-05).
- [x] 9 All checks pass — see above.
- [ ] Mobile header at 390 px (plan "Ming verification", assumption on mobile) — evidence is incomplete and the impl-log claim is inaccurate, see Issue 2.

### Issues
#### Issue 1 — 🔴 blocker — full page reload on an in-app link
- **Where**: `src/ui/AppShellView.tsx:173-180`
- **Expected**: in-app navigation through `next/link`, like every other signed-in link (18 `next/link` users in `src/ui`, including `NotificationBellView.tsx:92`, which links to the same `/portal?tab=points`). The plan said: "Use the project's link component if `NavLink` or others show one is required."
- **Actual**: a plain `<a href="/portal?tab=points">`. A click reloads the whole document: the in-memory Identity token (D4) is dropped and must be restored, all client state and providers re-mount, and the auth gate shows again.
- **Fix instruction**: `import Link from "next/link"` in `AppShellView.tsx` and render `<Link href="/portal?tab=points" aria-label=… className=…>` with the same children and classes. The existing tests should pass unchanged, because `Link` renders an `<a href>` in static markup. Re-run `pnpm test src/ui/AppShellView.test.tsx` and the full checks.

#### Issue 2 — 🟡 should-fix — 390 px evidence not representative; org name disappears
- **Where**: `work/tickets/BUG-024/impl-log.md` (Evidence); screenshot `/tmp/claude-0/s/972799141425/scratchpad/bug024-header-390.png`
- **Expected**: a 390 px capture of the real header set. That includes the notification bell (the `bell` slot, about 40 px more). The impl-log should state accurately what happens to the org name.
- **Actual**: the capture has no bell. Even without it, the org name ("mmlabs", visible at 1200 px) is gone entirely at 390 px: it shrinks to zero width and is not truncated, as the impl-log claims. With the bell added, the `min-w-0 overflow-hidden` left group shrinks further and may clip the switch-org button.
- **Fix instruction**: re-capture at 390 px with a 40 px stand-in in `bell`. Record in impl-log whether the org name and the switch-org button are visible. Do not redesign beyond the plan, which allows "hide only the thin spacing, not the item". If the org name is still lost, say so plainly in impl-log so the orchestrator puts it in the PR for Ming's post-merge check.

### Rules (CLAUDE.md)
No violations found. R1: the new hook imports only `ui`/`lib` (check:layers clean). R3: no config. R4: only planned files changed. R6: per-org read only. R7: no new route handler. D36: copy is in `src/ui/copy/shell.ts`.

### Blockers from review agents
None

### Nits (do not block)
- `useOwnBalance.ts`: `setBalance(null)` in the effect body when the gate is off is redundant, because the return value is already masked (`:43`). Harmless.
- The test asserts both the copy-built label and the literal `"Cookies: 120"`; one of them is enough.

### Follow-ups (out of scope)
- None.
