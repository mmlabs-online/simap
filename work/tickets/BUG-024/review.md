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

## Attempt 2 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer, whole branch at 08a1441)
- `pnpm format:check` — pass (exit 0; "All matched files use the correct format.")
- `pnpm typecheck && pnpm check:layers` — pass; "check-layers: 2086 files, no violations"
- `pnpm test` — pass; Test Files 817 passed | 1 skipped, Tests 8341 passed | 7 skipped
- `pnpm build` — pass (exit 0)
- `pnpm test:db` — CI only, not run (no DB change)

### Acceptance criteria
- [x] 1 Regression test fails on `main`, passes after — unchanged from attempt 1; `src/ui/AppShellView.test.tsx` › "AppShellView cookie balance (BUG-024)" passes.
- [ ] 2 Cookie icon + `formatPoints` number in the header — met at `sm` and wider (`src/ui/AppShellView.tsx:179-180`; reviewer capture at 1200 px shows the icon and "12,345" left of the theme toggle). Below `sm` the number is now hidden. This is not met on phones, see Issue 1.
- [x] 3 Hidden when points off / unknown / failed — unchanged, tests pass.
- [x] 4 Accessible name "Cookies: 120" — unchanged (`AppShellView.tsx:176`).
- [x] 5 Links to the Cookies tab — attempt-1 Issue 1 is fixed: `next/link` `<Link href="/portal?tab=points">` (`AppShellView.tsx:1,174`).
- [x] 6 Updates on the next read — unchanged.
- [x] 7 No API/DB change — `git show HEAD --stat` lists only `AppShellView.tsx` and the work files.
- [x] 8 Spec amended — unchanged.
- [x] 9 All checks pass — see above.
- [ ] Mobile evidence — the impl-log screenshots are still not representative, see Issue 2.

### Issues
#### Issue 1 — 🔴 blocker — the number is hidden on phones, against the plan and the ticket
- **Where**: `src/ui/AppShellView.tsx:180` (`<span className="hidden sm:inline">`)
- **Expected**: the plan's decision is "icon + number at every width, with no visible word. On mobile it stays in the header". The ticket's Expected is a "cookie count (cookie icon + number)". My attempt-1 instruction said "Do not redesign beyond the plan, which allows 'hide only the thin spacing, not the item'". `CookieIcon` also documents that it is "never alone" (`src/ui/CookieIcon.tsx:2`).
- **Actual**: below 640 px only a bare 16 px cookie icon shows. A sighted phone user sees no count, and this is the case Ming asked to check after merge. The change also gains little. Reviewer capture with the real images (see Issue 2): the org name is 0 px wide at 390 px even on `main` without the item, so hiding the number does not bring the org name back. It only keeps a shrunken logo (38 of 74 px) and moves switch-org from x=20 to x=58. With the number shown, nothing overflows (scrollWidth 390), switch-org stays fully visible (44 px), and only the logo collapses.
- **Fix instruction**: remove the wrapper and render `{formatPoints(cookieBalance)}` directly inside the `<Link>` (attempt-1 markup), keeping `next/link`. Re-run `pnpm test src/ui/AppShellView.test.tsx` and the full checks. In impl-log, state plainly for the PR that at 390 px the header logo collapses when the count shows, and that the org name was already hidden on `main`, so Ming can judge it after merge. Alternative for the orchestrator only: if Ming explicitly approves icon-only below `sm` (a plan change), record the decision in `plan.md`/`ticket.md` and keep the current code. The implementer must not decide this.

#### Issue 2 — 🟡 should-fix — screenshots use broken images; the "26 px stub" finding is an artifact
- **Where**: `work/tickets/BUG-024/impl-log.md` Attempt 2 Evidence. The capture is made from `header.html` with `<base href="file:///home/user/simap/public/">`, and root-relative `src="/brand/…"` and `/sprites/cookie.png` resolve to `file:///brand/…`.
- **Expected**: evidence matches the real header. The logo is `simap-logo.svg`, 1185x502, about 74 px wide at `h-8`, and the cookie sprite should be visible.
- **Actual**: in both screenshots the logo is a broken-image alt and the cookie icon is invisible, so the logo takes about 30 px instead of 74. The reviewer re-ran it with absolute `file:///home/user/simap/public/...` srcs (`/tmp/claude-0/s/972799141425/scratchpad/rv/{none,numvis,after}-{390,1200}.png`). The org name is 0 px at 390 px in all three variants, including no cookie item (`main` behaviour), so it is not a ~26 px stub. With the number shown, logo 0 px, switch-org x=20 w=44, cookie link x=72 w=85. Icon only: logo 38 px, switch-org x=58, cookie x=110 w=32. No overflow in any variant.
- **Fix instruction**: correct the Evidence lines in impl-log with these facts, or re-capture with absolute image paths. Name the screenshot paths that show the final code.

### Rules (CLAUDE.md)
No violations found. R1: `next/link` is allowed in `ui` (check:layers clean). R4: only the planned file changed this attempt, but see Issue 1 for the deviation from a plan decision. R6/R7/R3: unchanged, no server code.

### Blockers from review agents
None

### Nits (do not block)
- Attempt-1 nits are still open (redundant `setBalance(null)`, duplicate label assertion). Harmless.

### Follow-ups (out of scope)
- The mobile header has no room for the org name even on `main` (0 px at 390 px with the real logo). A separate ticket could show the org name on phones, for example the logo icon instead of the wordmark below `md`, or the org name in the switch-org control.

## Attempt 3 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer, whole branch at 906bcb3)
- `pnpm format:check` — pass (exit 0; 2194 files)
- `pnpm typecheck && pnpm check:layers` — pass (exit 0); "check-layers: 2086 files, no violations"
- `pnpm test` — pass (exit 0); Test Files 817 passed | 1 skipped, Tests 8341 passed | 7 skipped
- `pnpm build` — pass (exit 0)
- `pnpm test:db` — CI only, not run (no DB change on this ticket)

### Acceptance criteria
- [x] 1 Regression test fails on `main`, passes after — unchanged from attempt 1; `src/ui/AppShellView.test.tsx` › "AppShellView cookie balance (BUG-024)" passes in the full run.
- [x] 2 Cookie icon + `formatPoints` number in the header, left of the theme toggle, at every width — attempt-2 Issue 1 is fixed: `src/ui/AppShellView.tsx:180` is now a plain `<span>{formatPoints(cookieBalance)}</span>` (attempt-1 markup), still inside `next/link`, before `<ThemeToggle />` (`:184`). Reviewer re-ran `shot.cjs` against a static capture whose cookie markup matches the current code exactly: 390 px — cookie link x=72 w=85, icon loaded (16 px), scrollWidth 390 (no overflow), switch-org x=20 w=44; 1200 px — cookie link x=780 w=85, org name 53 px.
- [x] 3 Hidden when points off / unknown / failed — unchanged, tests pass.
- [x] 4 Accessible name "Cookies: 120" — unchanged (`AppShellView.tsx:176`).
- [x] 5 Links to the Cookies tab — unchanged (`<Link href="/portal?tab=points">`).
- [x] 6 Updates on the next read — unchanged.
- [x] 7 No API/DB change — `git show HEAD --stat`: `AppShellView.tsx` (1 line) plus `impl-log.md` and `ticket.md`.
- [x] 8 Spec amended — unchanged.
- [x] 9 All checks pass — see above.
- [x] Mobile evidence — attempt-2 Issue 2 addressed: impl-log Attempt 3 corrects the attempt-2 claim and cites the reviewer captures in `/tmp/claude-0/s/972799141425/scratchpad/rv/` (`numvis-390.png`, `numvis-1200.png` show the final code).

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1 clean (check:layers). R4: only the planned file changed. R3/R6/R7: no server code, no config.

### Blockers from review agents
None

### For the PR (Ming verification after merge)
- Plan item: look at the header on desktop and on a phone (390 px) as a User in an org with points on; the count sits left of the moon icon and the header does not overflow; absent in an org with points off.
- Say plainly in the PR: at 390 px, with the count shown, the header logo collapses to 0 px (it is 74 px without the item). The org name is 0 px at 390 px on `main` already, so this ticket does not cause that. Impl-log Attempt 3 states the org-name fact but not the logo collapse; the orchestrator should add it to the PR body.

### Nits (do not block)
- Attempt-1 nits still open (redundant `setBalance(null)` in `useOwnBalance.ts`, duplicate label assertion in the test). Harmless.

### Follow-ups (out of scope)
- The mobile header has no room for the org name even on `main` (0 px at 390 px). A separate ticket could show the org name on phones (e.g. logo icon instead of the wordmark below `md`, or the org name in the switch-org control).
