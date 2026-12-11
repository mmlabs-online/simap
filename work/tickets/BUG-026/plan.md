Status: READY

# Plan — BUG-026: Cookie celebration pop-up does not open when a cookie notification arrives

## Scope summary
Bug report (ticket.md): a member who stays on one page sees the bell update at once (member stream, D93) but the
PTS-14 celebration only opens after the next navigation or reload.

**Root cause confirmed** (code reading, with file:line):
- `src/ui/AppShell.tsx:37-38` — `useOwnBalance(pathname, balanceTick)`; `balanceTick` is bumped only by
  `onOwnCheckIn` (`AppShell.tsx:49`).
- `src/ui/points/useOwnBalance.ts:41` — the effect re-reads only on `api, signedIn, gateOn, orgId, pathname,
  refreshKey`.
- `src/ui/points/CookieCelebrationProvider.tsx:165-172` — checks on mount and on a `balance` value change;
  `celebration-flow.ts:48-53` runs a check only on a rise.
- `src/ui/notifications/NotificationsProvider.tsx:144-173` (`refreshCount`) computes the arrival delta `d` at line 154
  and only uses it for the screen-reader announcement; `:200` wires the member stream to `refresh` only. Nothing links
  an arrival to the balance, so no re-read, so no rise, so no check. Matches the ticket's root cause; no correction.

Scope sources this ticket implements / amends:
- Ticket scope: "When the bell sees newly arrived unread notifications, re-read the header balance so the existing
  balance-rise trigger runs a celebration check. Amend PTS-14 "When it checks" / OQ-213 and record the decision."
- Ticket out of scope: "Auto credits that send no notification ... stay on navigation / reload as now. No timer poll
  (OQ-213 alternative b). No server or stream changes."
- `docs/spec-v1.md:2598-2607` PTS-14 **When it checks** (OQ-213): "on each page navigation, only when the header
  balance re-read (SHL-01, BUG-024) is higher than the value the tab last saw; a balance that did not rise causes no
  history read".
- `docs/spec-v1.md:2608-2614` PTS-14 **When it opens**: "A page navigation, a page load and the end of the member's
  own check-in are natural breaks ... it never opens in the middle of other work. When it is blocked it waits".
- `docs/spec-v1.md:3591-3597` OQ-213 default: "it checks on provider mount, on each page navigation when the header
  balance rose, and right after the member's own check-in".
- `work/decisions.md` D186 (line 193): "opens after load, sign-in, org switch, a navigation with a higher balance or
  the member's own check-in, never over a dialog or a focused field".
- Ming, ticket Notes: "fix now in this session (option C, "sửa luôn")".

Trigger wording (caller's note, frontend consult item 3): the unread-count API returns counts only, no kinds, so the
trigger is **"a new unread notification"** (any kind). The balance rise stays the real gate: a notification that did
not credit cookies causes one cheap `/api/points/me` read and no history read.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug: fails on `main` before the fix, passes after | `src/ui/notifications/notifications-state.test.ts` › `BUG-026 arrival signal` › "a new unread notification bumps arrivals once and the balance rise it causes runs a celebration check". On `main` `countUpdate` does not exist (import fails / `TypeError`), so the test fails; after the fix it passes. Reviewer may confirm by `git stash` of the non-test changes + `pnpm test -- notifications-state`. |
| 2 | A new unread notification while the member stays on a page re-reads the balance once; a rise then runs the check without navigation | Same test (arrivals 0→1 for a rise of the unread count; `flowStep` balance 5→7 gives `check: true`); plus code review of the wiring: `NotificationsProvider.refreshCount` writes `arrivals` from `countUpdate` in the same `setState` as `unread`; `ShellWithBadge` passes `balanceTick + arrivals` as `useOwnBalance`'s `refreshKey`. Local run: two browsers, B sends A kudos while A stays on the check-in view → A's header balance updates and the pop-up opens without navigation. |
| 3 | No re-read when the unread count does not rise (mark-read, first load, failed refresh) | Test `countUpdate` › "first load (no baseline), equal count and a drop do not bump arrivals". Failed refresh: code review that the `!r.ok` and stale-`seq` early returns in `refreshCount` (`NotificationsProvider.tsx:149-153`) stay before any `arrivals` write. |
| 4 | Open rules (dialog open, editable focus, What's new first, never stacked) unchanged | `git diff` shows no change to `celebration-gate.ts`, `celebration-flow.ts`, `CookieCelebrationProvider.tsx` logic (a doc-comment edit only); existing tests `celebration-flow.test.ts` and `celebration-gate` tests stay green unchanged. |
| 5 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- On the deployed app with two accounts in one org: A stays on the check-in view; B sends A kudos (or an Admin grants
  A cookies). Within a few seconds A's bell rises, the header balance updates and the celebration pop-up opens
  without a navigation (unless a dialog is open or a field is focused; then it opens after the dialog closes / the
  field loses focus / the next navigation).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/notifications/notifications-state.ts` | Add pure `countUpdate(shown: number \| null, server: number, arrivals: number): { delta: number; arrivals: number }` next to `arrivalDelta` (line 111): `delta = arrivalDelta(shown, server)`, `arrivals = delta > 0 ? arrivals + 1 : arrivals`. Doc comment cites PTS-14 / D188. | Pure logic first (planner rule 6); makes the arrival signal unit-testable | No |
| `src/ui/notifications/NotificationsProvider.tsx` | `State` (37-51) + `INITIAL` (60-71): add `arrivals: number` (init 0) with a doc comment ("count of refreshes that saw the unread count rise; drives the header balance re-read, PTS-14 / D188"). `refreshCount` (154-167): replace the `arrivalDelta` call with `countUpdate(baseline ? latest.unread : null, server.unread, latest.arrivals)`; in the `d > 0` branch set `arrivals` in the same `setState` that sets `unread`. `d === 0` branch unchanged. Update the provider doc comment (96-101) with one line on `arrivals`. Drop the now-unused `arrivalDelta` import only if unused. | Arrival signal | No |
| `src/ui/AppShell.tsx` | Import `useNotifications`; in `ShellWithBadge` read `const arrivals = useNotifications()?.arrivals ?? 0;` and call `useOwnBalance(pathname, balanceTick + arrivals)` (line 38). No other change. | Bump the balance re-read on arrival | No |
| `src/ui/points/useOwnBalance.ts` | Doc comment only (lines 10-13): `refreshKey` bump = own check-in or a new unread notification (BUG-026, D188). | Keep docs truthful | No |
| `src/ui/points/CookieCelebrationProvider.tsx` | Doc comment only (lines 43-46): balance rise now also follows a new notification. No logic change. | Keep docs truthful | No |
| `src/ui/notifications/notifications-state.test.ts` | New `describe("BUG-026 arrival signal")` with the regression test and the no-bump cases (see Tests). | R5, bug rule 9 | No |
| `docs/spec-v1.md` | Amend PTS-14 "When it checks" (2598-2607): fourth bullet. Amend "When it opens" (2608-2614) natural-breaks sentence. Amend OQ-213 default (3591-3597). Align SHL-01 (1092-1093, 1109-1111) and NTF-02 (1392-1395) mentions. Wording in Approach step 4. | Ticket scope: "Amend PTS-14 ... / OQ-213" | No |
| `work/decisions.md` | Append row D188 after D187 (line 194). Text in Approach step 5. | Ticket scope: "record the decision" | No |

No High path touched.

## Data model / migration
None.

## API contract
None (reuses `GET /api/notifications/unread-count` and `GET /api/points/me` unchanged).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/notifications/notifications-state.test.ts` › `BUG-026 arrival signal` › "a new unread notification bumps arrivals once and the balance rise it causes runs a celebration check" (**regression, first**) | `countUpdate(1, 2, 0)` → `{ delta: 1, arrivals: 1 }`; the shell key `0 + 1` differs from `0 + 0` (so `useOwnBalance` re-reads); then `flowStep` from `initialFlow` with `{type:"balance",value:5}` then `{type:"balance",value:7}` gives checks `[false, true]` (import `flowStep`, `initialFlow` from `../points/celebration-flow`). Fails on `main` (no `countUpdate`). |
| same › "first load (no baseline), equal count and a drop do not bump arrivals" | `countUpdate(null, 3, 0)` → `{0, 0}`; `countUpdate(2, 2, 4)` → `{0, 4}`; `countUpdate(3, 1, 4)` → `{0, 4}` (mark-read / mark-all) |
| same › "a burst raises arrivals once per refresh that saw a rise, not per notification" | `countUpdate(1, 4, 2)` → `{ delta: 3, arrivals: 3 }` (one re-read for three new rows) |

Provider-level jsdom/RTL test: **not feasible in this repo as it stands.** `vitest.config.ts:16` sets
`environment: "node"`; `package.json` has no `jsdom`, `happy-dom` or `@testing-library/*`; every existing `.tsx` test
(e.g. `src/ui/announcements/AnnouncementsProvider.test.tsx:1`) uses `renderToStaticMarkup`, which runs no effects, so
it cannot observe `refreshCount` or `useOwnBalance`. Adding jsdom + RTL is a test-tooling change under D2 ("Vitest
(light unit tests in the first phase)"; "Do not change the stack without Ming's explicit decision"), so it is out of
this ticket; proposed as a follow-up. The wiring in the provider and shell (two lines each) is verified by review and
the local two-browser run.

## Approach
1. `notifications-state.ts`: add `countUpdate` (pure, `src/ui` → no new imports). Tests first (regression test fails,
   then passes).
2. `NotificationsProvider.tsx`: add `arrivals` to `State`/`INITIAL`; in `refreshCount` use `countUpdate`, write
   `arrivals` in the existing `d > 0` `setState` (reading `s.arrivals` inside the updater is fine too: use
   `arrivals: s.arrivals + 1` in the updater to avoid a stale `latest`, and keep `countUpdate` for `delta`; either is
   acceptable as long as the bump happens only when `delta > 0`). Do not touch the early returns (failed fetch,
   stale `seq`, unmounted), `setUnread`, `markAll`, or the open-panel effect: local decrements never bump. `arrivals`
   is never reset (monotonic; sign-out / org switch already resets `baseline` at line 131, so the first load after
   gives `delta 0`).
3. `AppShell.tsx`: `ShellWithBadge` already consumes the notifications context through `useTabTitle()` (line 39,
   `src/ui/shell/useTabTitle.ts:33`), so reading `useNotifications()` adds no extra re-renders. Pass
   `balanceTick + arrivals` as `refreshKey`; both counters only increase, so the sum changes on every bump of either.
   `useOwnBalance`'s `counter` ref already drops stale responses (`useOwnBalance.ts:22-37`).
4. `docs/spec-v1.md` amendments (English, keep line style):
   - PTS-14 **When it checks**, new third bullet before the own check-in bullet or after it: "when the bell sees a new
     unread notification while the member stays on a page (the NTF-01 unread count rose on a stream signal, poll or
     focus refresh), the header balance is re-read once; the check runs only when that balance rose, like after a
     navigation. Any kind of notification triggers the re-read, because the unread count carries no kinds; a
     notification that brought no cookies causes no history read (BUG-026, D188). Credits that send no notification
     (provider check-in, device return, profile complete) stay on the next navigation or page load; there is no
     timer."
   - PTS-14 **When it opens**: change "A page navigation, a page load and the end of the member's own check-in are
     natural breaks, so unlike the NTF-02 pop-up it may open in an already open tab after navigation" to also cover
     "or when a new notification brought cookies"; state that for that trigger "never in the middle of other work"
     rests on the dialog and editable-focus guards (UX consult finding). Keep the waiting clause as is.
   - OQ-213 default: add "and when a new unread notification arrives (balance re-read, check on a rise; BUG-026,
     D188)".
   - SHL-01 (1092-1093): "It refreshes on each page navigation (BUG-024) and when a new notification arrives (BUG-026)";
     SHL-01 (1109-1111) and NTF-02 (1394-1395): add "or a new notification" next to "after a navigation".
5. `work/decisions.md` D188 row (format of D186/D187):
   `| D188 | 2026-12-11 | Cookie celebration also checks when a notification arrives (BUG-026; Ming: "tại sao popup thông báo cookie được nhận không hiện ngay khi có thông báo?", "tạo ticket bug và sửa luôn đi"). Amends the OQ-213 default and D186: when the bell's unread count rises on a refresh (stream signal, poll, focus), the shell re-reads the header balance once; a rise runs the PTS-14 check under the unchanged open rules (visible tab, no dialog, no focused field, What's new first, never stacked). Any new unread notification triggers it, since the unread-count API has no kinds; the balance rise is the gate. No re-read on first load, mark-read or a failed refresh. Credits without a notification stay on navigation / reload; no timer (OQ-213 alternative b still rejected). UI only: no API, stream or migration change. The bell item stays unread (the celebration has its own marker, OQ-215). | Show the celebration when the credit is announced, not on the next navigation (Ming) |`
6. Run all checks. Rules: R1 (only `src/ui` files import each other; `@/lib` unchanged; `pnpm check:layers`), R4
   (no change outside the list), R5 (regression + edge tests), D36 (no new UI copy).

## Specialist input used
- frontend-developer 1 (`arrivals` counter in State, bumped in the `d > 0` branch): adopted.
- frontend-developer 2 (`balanceTick + arrivals` as `refreshKey`, no change to `useOwnBalance` / celebration logic):
  adopted.
- frontend-developer 3 (no kind filter, "a new unread notification" wording): adopted, per caller's note.
- frontend-developer 4 (stream, poll and focus all go through `refreshCount`): adopted; confirmed at
  `NotificationsProvider.tsx:195-235`.
- frontend-developer 5 (pure helper test; RTL provider test if available): helper adopted as `countUpdate` (returns
  delta and arrivals so the provider uses exactly the tested code); provider test rejected: no jsdom/RTL in the repo
  (see Tests).
- frontend-developer 6 (docs): adopted, plus the `CookieCelebrationProvider` doc comment and SHL-01 / NTF-02 lines.
- ux-architect 1, 3 (keep every guard, no debounce, one re-read per rise): adopted.
- ux-architect 2 (a trigger landing while typing must not be lost): already met by existing code, no change needed:
  the pending celebration stays in `flow.pending` and `CookieCelebrationProvider.tsx:181-193` retries on `focusout`,
  `visibilitychange` and any dialog `open` attribute change. The consult's optional "wake on blur" follow-up is
  therefore already in place; no follow-up.
- ux-architect 4 (amend "natural breaks" rationale, not just the trigger list): adopted (Approach 4).
- ux-architect "bell item stays unread": adopted; recorded in D188; no code touches read state.
- ux-architect 5 (kind filter optional): rejected, not possible from the count API.

## Assumptions
- Grant and mission-approval credits write their notification in the same transaction as the ledger row, as kudos
  does (`src/server/points/kudos.ts:189-283`, `withTx` + `writeNotifications`), so when the unread count rises the
  balance read already sees the credit. If one of them commits the notification first, that case falls back to the
  next navigation (no regression); reviewer may spot-check `src/server/points/` grants and missions.
- One extra `GET /api/points/me` per refresh that saw a rise (any kind, including chat mentions): accepted cost.
- `arrivals` stays in the public `NotificationsValue` (harmless; `NotificationBell` and `useTabTitle` ignore it).
- Hotspots: no other ticket in `IN_PROGRESS` / `REVIEW` / `DONE`. SIM-199 (Cookie rules page, PLANNING) may also edit
  `docs/spec-v1.md` (PTS-13) and `work/decisions.md`; expect a trivial rebase on those two files.
- Plan gate: P1 under policy `high-paths+P1`, so Ming approves this plan before IMPLEMENT (no High path).

## Blocking questions
None.

## Split proposal
None (about 40 code lines + tests + docs).

Follow-up proposal (not in this ticket): add `jsdom` + `@testing-library/react` as devDependencies (needs Ming, D2) so
providers with effects (`NotificationsProvider`, `CookieCelebrationProvider`) can get behaviour tests.
