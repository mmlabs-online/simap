Status: READY

# Plan — BUG-024: Header does not show the member's cookie balance

## Scope summary
Scope source is the bug report in `ticket.md` (a missing feature rather than a regression; Ming decided on 2026-12-10 to add it and to fix now, the spec amendment is part of the fix).

- Expected: "The member's own spend balance in the current org shows as a cookie count (cookie icon + number, `formatPoints`) in the header, just left of the theme toggle. Hidden when points are off for the org (PTS gate). Opening it may link to the Cookies tab (plan decides). Updates after an earn/spend on the next read."
- Scope: "Amend the spec (SHL-01 header; PTS cookie section) with the header balance." and "Add a header cookie-balance item fed by the existing `/api/points/me`, shown only when the points gate is on; copy in `src/ui/copy/`; accessible name (e.g. "Cookies: 120")."
- Out of scope: API or DB changes; cross-org totals (D161); Dashboard (D160).
- Root cause confirmed: `src/ui/AppShellView.tsx:168-170` renders `<div className="flex-1" />` then `<ThemeToggle />`; there is no balance element, and spec SHL-01 (`docs/spec-v1.md:1084-1086`) lists no header balance. The balance exists only in `PointsCard` (`src/ui/points/PointsCard.tsx:30`).
- Server side already answers correctly (`src/app/api/points/me/route.ts`, `readOwnBalance` in `src/server/points/history.ts:101`). Points off gives a `points_off` error. A caller with no member row (D86 super-admin) gets 200 with `spend: 0`, so the header shows `0`.

Decisions taken in this plan (Ming's report said "plan decides"):
- The item links to `/portal?tab=points` (the same URL notifications use, `notifications-state.test.ts:288`).
- It is icon + number at every width, with no visible word. On mobile it stays in the header; the org name already truncates (`max-w-[40vw] truncate`).
- It is refetched on mount, on org change and on every `pathname` change ("next read"). There is no polling and no new event bus.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | Run `pnpm test src/ui/AppShellView.test.tsx`. The new test "cookieBalance renders in the header before the theme toggle" fails on `main` (the prop does not exist, so no link renders) and passes after. |
| 2 | Cookie icon + `formatPoints` number in the header, left of the theme toggle | The same test: the header HTML has the link `href="/portal?tab=points"`, the text from `formatPoints(120)`, and the link's index is lower than the theme toggle's (`shellCopy.actions.toggleTheme`) index. |
| 3 | Hidden when points are off or the balance is unknown or failed | Tests: `cookieBalance={null}` and the prop omitted leave no `/portal?tab=points` link in the header. `useOwnBalance` returns `null` when the gate is off (see tests below). |
| 4 | Accessible name "Cookies: 120" | The test asserts `aria-label="Cookies: 120"` (from `shellCopy.cookieBalance.label(120)`). |
| 5 | Links to the Cookies tab | The test asserts the href. |
| 6 | Updates on the next read | `useOwnBalance` refetches when `pathname`, org or gate changes (state test). Local run: earn a cookie, navigate, and the number changes. |
| 7 | No API or DB change; the number comes from the existing `/api/points/me` under the token's org (R6) | `git diff --stat` shows no `src/app/api`, `src/server` or `db` files. |
| 8 | Spec amended | `docs/spec-v1.md` SHL-01 and PTS-05 each have the new checkbox line (see Files). |
| 9 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Look at the header on desktop and on a phone (390 px) as a User in an org with points on. The cookie count should sit left of the moon icon, and the header should not overflow. It should be absent in an org with points off.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `docs/spec-v1.md` | SHL-01 (after l. 1086): add "- [ ] While points are on for the org (PTS-02), the header shows the member's own cookie balance in the current org (cookie icon + number, PTS-05) just left of the theme toggle, linking to My Portal → Cookies; hidden while points are off or the balance cannot be read." PTS-05 (after l. 2289): add a one-line pointer to that header item. Check the tracking/decision list if the spec keeps one. | "Spec wins"; the ticket requires the amendment with the fix. Shared with BUG-023, edit only these two spots. | no |
| `src/ui/points/useOwnBalance.ts` (new) | Hook `useOwnBalance(pathname): number \| null`. It uses `useApiFetch`, `usePointsGate`, `useSession` and `createPointsMemberApi(apiFetch).me()`. It fetches only when signed in and `gate.on`. It returns `spend`, or `null` on `!ok`, on error or while loading. It uses a sequence counter against stale answers and refetches on `[pathname, orgId, gate.on]`. | Data source for the header. | no |
| `src/ui/points/own-balance-state.ts` (new, pure) | `balanceFromResult(r: PointsMemberResult<PointsBalanceDto>): number \| null` and any pure helper. | Pure logic, unit-testable without jsdom. | no |
| `src/ui/AppShellView.tsx` | Add optional prop `cookieBalance?: number \| null`. Before `<ThemeToggle />` (l. 170), when `session && cookieBalance != null`, render `<a href="/portal?tab=points" aria-label={shellCopy.cookieBalance.label(n)}>` with `<CookieIcon />` and `formatPoints(n)` (`tabular-nums`, `whitespace-nowrap`, min control height). Use the project's link component if `NavLink` or others show one is required. | Fixes the root cause. | no |
| `src/ui/AppShell.tsx` | In `ShellWithBadge` call `useOwnBalance(pathname)` and pass `cookieBalance={...}`. | Connects the hook. | no |
| `src/ui/copy/shell.ts` | Add `cookieBalance: { label: (n: number) => \`Cookies: ${formatPoints(n)}\` }` (or take a preformatted string to keep `copy` free of `ui/points` imports). | UI copy rule (D36). | no |
| `src/ui/AppShellView.test.tsx` | New tests (below). | Regression test. | no |
| `src/ui/points/own-balance-state.test.ts` (new) | Tests for the pure mapper. | Rule 6. | no |

No High path is touched, so no approval gate applies.

## Data model / migration
None.

## API contract
None (uses the existing `GET /api/points/me`, tier user, 200 `PointsBalanceDto`, 403/409 `points_off` when off).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/AppShellView.test.tsx › cookieBalance renders in the header, before the theme toggle, with accessible name and Cookies-tab link` (FIRST; fails on `main`) | The bug: link present, `formatPoints(120)` text, `aria-label` "Cookies: 120", href `/portal?tab=points`, position before the theme toggle. |
| `AppShellView.test.tsx › no cookie balance when cookieBalance is null or omitted` | Points off or load failure: nothing rendered. |
| `AppShellView.test.tsx › cookie balance 0 still renders` | Edge: `0` is not treated as falsy; the super-admin case. |
| `AppShellView.test.tsx › no cookie balance when signed out` | `session = null`. |
| `AppShellView.test.tsx › large balance uses formatPoints grouping` | e.g. 12345 uses the same formatting as the Cookies tab. |
| `own-balance-state.test.ts › balanceFromResult` | `ok` returns `spend`; `points_off`, `internal` and a 401 result return `null`; a missing or non-number spend returns `null`. |

## Approach
1. Write the regression test first and watch it fail on `main`.
2. Add the pure mapper and its test.
3. Add `useOwnBalance` (client hook, in `src/ui/points/`; it imports only `ui`/`lib`, so R1 holds). Show nothing on any error. It makes no write, so R7 is not touched.
4. Add the copy and the `AppShellView` item; wire it in `AppShell.tsx`.
5. Amend the spec (SHL-01 and PTS-05).
6. Run all checks. Record in impl-log that no API/DB files changed (R4) and the D86 super-admin result (`0`).
Rules: R1 (the hook calls `/api/*` through `apiFetch`, no server import), R6 (the token's org scopes the answer; no cross-org call), R3 (no config).

## Specialist input used
None (Size S, Gate none; fast lane skips consult).

## Assumptions
- Hotspots: BUG-023 (announcement popup) also edits `docs/spec-v1.md` and AppShell files (`AppShell.tsx`, probably `AppShellView.tsx`) on the same branch, sequentially. Run this ticket after or before it and expect small merge adjustments in `AppShell.tsx` (the `ShellWithBadge` props block) and `AppShellView.tsx` (props list, header). The spec edits are in different sections (SHL-01 list end and PTS-05 vs. NTF-02/announcement text), though SHL-01 line 1100-1101 (banner item) is adjacent: put the new line directly after l. 1086, not at the end of the list.
- The balance is `spend` (the "Cookies to spend" number), not earned-this-month, matching the ticket ("spend balance").
- Pre-gate flicker: while the gate is `unknown` nothing is shown, then the number appears. Accepted.
- One extra `GET /api/points/me` per navigation while points are on; accepted as cheap (indexed own-member read), no cache.
- If the header is too tight at 390 px, the implementer may hide only the thin spacing, not the item; Ming checks after merge.

## Blocking questions
None

## Split proposal
None (about 120 changed lines including tests and spec).
