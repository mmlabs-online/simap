Status: READY

# Plan — SIM-271.1: Maintenance page and Admin notice (SHL-08)

No High path is touched: no migration and no change under `src/server/**`. Expected risk tier: medium.

## Scope summary
- SHL-08 *Switch* (`docs/spec-v1.md:1648`): "Only an Admin (including the D86 grant) turns it on or off, on Configurations →
  **Maintenance**, with a confirmation before turning it on. It stays on until an Admin turns it off."
- SHL-08 *Admin notice* (`:1659`): "While it is on, Admins see a notice in the shell that links to the Maintenance page."
- SHL-05 (`:1538`): "**Maintenance** (`/configurations/maintenance`) is the last sub-entry, after AI."
- D243 (A3): "notifications and Web Push are still sent, so a push text can show org content".
- D243 (A4): "other Admins' open tabs update the notice on their next page load or "Refresh permissions", the acting Admin
  sees it at once".

The spec and decision texts were merged with SIM-271 and need no change. `GET` / `PUT /api/org/maintenance`,
`ctx.maintenance` and the `lock` icon already exist.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | An Admin sees the current state, turns it on after a confirmation, or off | `MaintenanceSettingsView.test.tsx`, `MaintenanceDialog.test.tsx`; local run with a mocked API: "Turn on" sends no PUT until the dialog is confirmed, "Turn off" sends it directly |
| 1b | Managers and Users do not see the entry | `nav.test.ts`; `MaintenanceSettingsPage.test.tsx` › no-access view, no fetch |
| 2 | A failed save shows an error and leaves the shown state as stored | `maintenance-state.test.ts` › *runSave*; local run: PUT answers 503 and GET answers the old value |
| 3 | Notice with a link while on; at once for the acting Admin, on page load or "Refresh permissions" for others | `me/route.test.ts`, `flow.test.ts`, `dev-flow.test.ts`, `session.test.ts`, `AppShellView.test.tsx`; code read of the two gates; local run: confirm, and the notice appears without a reload |
| 4 | Works on mobile, by keyboard, in light and dark | Screenshots; local run by keyboard: open the dialog, Esc, focus is back on the button; turn off, focus stays on the button |

## Ming verification after merge
After the release that contains both slices: in a test org, turn maintenance on as an Admin, check that a User account gets
the maintenance screen, then turn it off.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/api/me/route.ts` | In `body()` (`:25-39`) add `...(ctx.maintenance && { maintenance: true as const })` | AC 3 | No |
| `src/lib/identity/flow.ts` | `maintenance?: true` in `MeResult.me` (`:54-64`) and the ready `MeView` (`:68-78`); map it in `viewForMe` (`:98-108`) and `readMeResult` (`:165-176`, only when `obj.maintenance === true`) | AC 3 | No |
| `src/lib/identity/dev-flow.ts` | The same field in the ready `DevView` (`:10-20`) | AC 3 in dev mode | No |
| `src/lib/session.ts` | `maintenance?: true` in `Session`; pure `withMaintenance(session, orgId, on)` | AC 3; testable outside the gates | No |
| `src/ui/session.tsx` | `setMaintenance?: (orgId: string \| undefined, on: boolean) => void` in `ShellActions` | AC 3 | No |
| `src/ui/auth/AuthGate.tsx` | Session field (`:268-278`); action beside `setDisplayName` (`:658`) | AC 3 | No |
| `src/ui/auth/DevGate.tsx` | Session field (`:138-148`); action beside `setDisplayName` (`:210`) | AC 3, screenshots | No |
| `src/lib/nav.ts` | `"maintenance"` in `NavId` and `ConfigChildId`; `MAINTENANCE_PATH`; last child after `ai`, icon `lock`, `minTier: "admin"` | AC 1 | No |
| `src/ui/copy/shell.ts` | `nav.maintenance`; notice texts | AC 1, 3 (D36) | No |
| `src/ui/copy/configurations.ts` | `descriptions.maintenance` | Card on the Configurations page | No |
| `src/ui/copy/maintenance.ts` | Create: page and dialog copy | D36 | No |
| `src/ui/maintenance/maintenance-api.ts` | Create: `get` and `put`, modelled on `theme-api.ts` | AC 1, 2 | No |
| `src/ui/maintenance/maintenance-state.ts` | Create (pure): `runSave` | AC 2 | No |
| `src/ui/maintenance/MaintenanceSettingsPage.tsx` | Create: tier check, loading, saving | AC 1, 2 | No |
| `src/ui/maintenance/MaintenanceSettingsView.tsx` | Create: pure view | AC 1, 2, 4 | No |
| `src/ui/maintenance/MaintenanceDialog.tsx` | Create: confirmation over `EntityFormDialog` | AC 1 | No |
| `src/ui/MaintenanceNotice.tsx` | Create: the notice bar | AC 3, 4 | No |
| `src/ui/AppShellView.tsx` | Render the notice between `</header>` (`:235`) and `<main>` (`:237`) | AC 3 | No |
| `src/ui/index.ts` | Export `MaintenanceSettingsPage` | Route file imports from `@/ui` | No |
| `src/app/(app)/configurations/maintenance/page.tsx` | Create, as `configurations/theme/page.tsx` | AC 1 | No |
| Test files under *Tests to write* | Create or extend | R5 | No |
| `work/tickets/SIM-271.1/screenshots/*` | Add | UI PR rule | No |

Do not name anything `MaintenanceView`: that is the member screen in `src/ui/auth/views.tsx:283`.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET, PATCH | `/api/me` | unchanged | adds `maintenance: true` for an Admin while the switch is on; the key is absent otherwise | unchanged | unchanged |

Additive: an old client ignores the key. `GET` / `PUT /api/org/maintenance` are used as they are.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/app/api/me/route.test.ts` › *maintenance*: gate `"maintenance"` with an Admin and with D86 → GET and PATCH carry `true`; gate `"active"` → key absent. `fakeAuth` (`:31`) gets an option for the gate answer. The exact-body tests stay as they are | AC 3 |
| `src/lib/identity/flow.test.ts` › *maintenance mapping*: only `true` is read (`false`, `"true"`, `1`, missing → key absent); `viewForMe` carries it | AC 3 |
| `src/lib/identity/dev-flow.test.ts` › *maintenance reaches the ready DevView* | AC 3 |
| `src/lib/session.test.ts` (new) › *withMaintenance*: on, off (key removed), other fields kept; other org or same value → the same object | AC 3, org guard |
| `src/lib/nav.test.ts` › add the entry to the lists (`:57-68`, `:70-80`, `:87-97`, `:111-121`, `:165-177`, `:191-201`); the `at(-5)`…`at(-2)` checks (`:98-104`) each move by one; `at(-1)` is Maintenance with `lock` | AC 1 |
| `src/ui/AppShellView.test.tsx:503-513`, `src/ui/NavGroup.test.tsx:36-46`, `src/ui/configurations/ConfigurationsView.test.tsx:13-23,34-44` › add the entry | AC 1 |
| `src/ui/AppShellView.test.tsx` › *maintenance notice*: Admin with the flag → labelled section, link to `/configurations/maintenance`, before `<main>`; not shown without the flag, for Manager and User with the flag, or signed out | AC 3 |
| `src/ui/maintenance/maintenance-api.test.ts` (new) › paths, methods and body; GET without a boolean `enabled` → `internal`; error codes; thrown error → `unavailable`; `signed_out` → `unauthenticated`; 2xx PUT with an unreadable body → the sent value | AC 1, 2 |
| `src/ui/maintenance/maintenance-state.test.ts` (new) › *runSave*: success; `forbidden` → failed with no GET; `unavailable` and `internal` → one GET: requested value → saved, old value → failed with the PUT's code, GET fails → unconfirmed | AC 2 |
| `src/ui/maintenance/MaintenanceSettingsView.test.tsx` (new) › loading; load error with Retry; on; off; saving (`aria-disabled`, not `disabled`); failed keeps the state text; unconfirmed shows neither "on" nor "off" | AC 1, 2, 4 |
| `src/ui/maintenance/MaintenanceDialog.test.tsx` (new) › closed renders nothing; text names the effect, the Admins and the notifications; error shown; Cancel disabled while saving | AC 1, 2 |
| `src/ui/maintenance/MaintenanceSettingsPage.test.tsx` (new) › Manager, User and signed out get the no-access text and no fetch | AC 1 |

Commands: format, typecheck, layers, test and build from `loop.config.md`. `pnpm test:db` runs in CI; no SQL changes here.

## Approach
1. **Field through the session.** `/api/me` → `readMeResult` → `viewForMe` / `devViewForMe` → both session literals, with the
   conditional spread used for `superAdmin`. The field is optional, so typecheck does **not** catch a missed place; go through
   the file table. "Refresh permissions" already re-runs `/api/me` in both gates and rebuilds the session, so it needs no
   further change.
2. **`withMaintenance` and the action.** It returns the same object when `session.orgId !== orgId` or the value is unchanged,
   otherwise a copy with the key set or removed. Both gates call it in their state updater, and return `cur` when the object is
   the same. A PUT that settles after an org switch therefore cannot mark the new org.
3. **One source for the shown state.** The page and the notice both read `session.maintenance`. A successful GET or PUT writes
   it through `setMaintenance`. They cannot disagree, and "Refresh permissions" updates the open page too.
4. **Page.** Below Admin: the no-access view, no data hook (as `ThemeSettingsPage.tsx:24-39`). For an Admin, `useLoaded` runs a
   stable `load`: `api.get()`, then `setMaintenance(orgId, value)` when it is ok. `useLoaded` needs a stable function and the
   gates create a new `actions` object on every render, so keep `setMaintenance` in a ref. Opening the page thus corrects a
   stale tab.
5. **`runSave({ enabled, put, get })`** returns `saved`, `failed` (with a code and, when known, the stored value) or
   `unconfirmed`:
   - PUT ok → `saved`.
   - PUT fails with `unavailable` or `internal` (network error, 5xx, unreadable error) → the write may have happened, so GET
     once. Requested value → `saved`; other value → `failed` with the PUT's code; GET fails → `unconfirmed`.
   - Any other code is a definite refusal → `failed`, no GET.
   The page then calls `setMaintenance` with the known value, also when it was unmounted meanwhile, because the org guard makes
   that safe. A `busy` ref blocks a second save. Nothing is shown before the server answers. `org_maintenance` needs no page
   code: the existing handler moves a demoted Admin to the member screen.
6. **View.** A card with the state as text ("Maintenance is on" / "Maintenance is off"), one line on what it means, and **one**
   button that stays the same element: "Turn on maintenance", "Turn off maintenance", or "Check again" when unconfirmed ("Check
   again" runs `load`; if it fails, the page stays unconfirmed). While saving, use `aria-disabled` and `aria-busy` with the
   `busy` ref, not `disabled`, because a disabled button loses the keyboard focus. A `role="status"` line is always mounted and
   announces a finished change. Errors use `role="alert"` and `apiErrorMessage`.
7. **Dialog.** Copy `PublishConfirmDialog` (`AnnouncementDialogs.tsx:14-35`), with `dismissible={!submitting}`. A failed
   turn-on keeps the dialog open with the error. `saved` and `unconfirmed` close it. Turning off has no dialog.
8. **Notice.** `<section aria-label>` with `flex-none`, one short sentence and a `next/link` ("Manage"). Shown only when
   `session.tier === "admin" && session.maintenance`. Classes: `border-b border-warning bg-warning-tint text-text-primary`,
   underlined link with `min-h-control`, wrapping allowed. No `role="alert"` (it is a lasting state) and no z-index: the header
   (`z-[5]`, 35 with a panel open) stays above it. The global `:focus-visible` rule (`globals.css:338`) covers the link.
9. **Copy** (English, D36), proposal:
   - Nav "Maintenance"; card "Close the organization to everyone except admins for a while."
   - Dialog title "Turn on maintenance?"; body "Managers and users can't use this organization until an admin turns maintenance
     off. Admins keep access. Notifications are still sent."; button "Turn on".
   - Unconfirmed: "Could not confirm whether the change was saved."
   - Notice: "Maintenance is on. Only admins can use this organization."
10. **Screenshots.** `next dev` with the dev gate; Playwright answers `/api/me` and `/api/org/maintenance`, as in SIM-271. Page
    off, dialog, page on with the notice, and one map page with the notice; desktop and 360 px, light and dark between them.

Rules: R1 (UI calls the API through `apiFetch`; pure code in `src/lib`), R6 and R7 (hiding is UX only; the wrapper and the
Admin route from SIM-271 enforce access), D36 (copy files).

## Specialist input used
**Adopted**
- API: one conditional spread in `body()`; `=== true` parsing; org guard in the setter; API client rules; GET after a lost
  response; no optimistic change; setter also called after GET.
- Frontend: page, view and dialog models; state text with one button instead of a switch control; notice position, element and
  tokens; `lock` icon; the lists of tests to update; screenshot method.
- Checked in code: `body()` serves GET and PATCH; both gates build the session field by field; no page computes its height from
  the viewport minus the header, so a bar above `<main>` only makes `<main>` shorter.

**Changed or rejected**
- API item 6, "reload the page's GET when `session.maintenance` changes": replaced by reading the session (Approach 3). No
  second copy to keep in step, and no loop to guard against.
- API item 5 and Frontend item 4, "GET after any failed PUT": only for `unavailable` and `internal`. A 4xx proves that nothing
  was written.
- Frontend, "the button must not still be disabled when the dialog restores focus": solved by never using `disabled` on it.

## Assumptions
Defaults chosen here (gate `none`):
- **B1.** Turning off needs no confirmation; the spec asks for one only before turning on.
- **B2.** The notice cannot be dismissed, and it also shows on the Maintenance page itself.
- **B3.** An Admin who opens the Maintenance page gets the current state in the notice too, slightly earlier than A4 says.
- **B4.** The copy in Approach 9 may be adjusted in review.

Accepted limits:
- A `/api/me` read that started before the PUT and ends after it can put the old value back in this tab until the next load,
  "Refresh permissions" or visit to the page. The server is not affected.
- `apiFetch` re-sends once after a 401 or 403 with the current token. If the Admin switches org in that short moment, a write
  could reach the new org. This exists today for every write; a fix belongs in `fetch.ts` as a follow-up, not here.

Hotspots: SIM-266 (`IN_PROGRESS`) has **no file overlap** according to its plan (`src/lib/pet-battle`, `src/lib/sprites`,
`src/ui/roomlayout`, `src/ui/checkin/CheckinPage.tsx`, `src/ui/pet-battle`, dev pages). The two meet only on screen: the check-in map is
about 44 px shorter while the notice is up. BUG-039 (`DONE`) edits `follow.ts` and has no overlap either.

## Blocking questions
None.

## Split proposal
None. Estimate: about 550 changed lines, roughly half of them tests. That is above the guide of 400, but the page without the
notice (or the reverse) would not be a useful slice, and there is no risky part to isolate.
