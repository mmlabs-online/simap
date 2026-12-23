Status: READY

# Plan — SIM-271: Maintenance mode per org: only Admins can enter while it is on

**This plan covers slice 1 of 2**: storage, enforcement, the switch API and the member's maintenance screen. The Admin
page and the Admin notice are slice 2 (SIM-271.1, see *Split proposal*). Slice 1 has no button: an org is only put into
maintenance through the API until slice 2 ships.

## Scope summary
- Ming, 2026-12-23 (ticket): "tôi muốn thêm 1 công tắc, khi bật bảo trì thì tất cả user không có quyền access ORG chỉ
  role admin được vào. Công tắc bật theo org".
- Not in `docs/spec-v1.md` yet. This slice adds the spec item SHL-08 and decision D242 (texts below).
- R6: "roles come only from `org_roles`, except the D86 super-admin grant"; `members.tier` "is never read for
  authorization (D127)".
- R7: route handlers return 401/403 auth codes "only from the auth wrapper, before any side effect".
- D7 / AUT-02: "After a 403 from simap the client re-mints the token once and retries".

### Spec text to add
**`docs/spec-v1.md`, after SHL-07 (line 1642), before "Visual style":**

> **SHL-08 Maintenance mode (Admin; D242, Ming 2026-12-23; P2)**
> - [ ] **Switch.** Each org has one maintenance switch, off by default (no row = off). Only an Admin (including the D86
>   grant) turns it on or off, on Configurations → **Maintenance**, with a confirmation before turning it on. It stays on
>   until an Admin turns it off. Each change writes one audit row `org_settings.maintenance_set` with meta `{from, to}`;
>   setting the value it already has writes none.
> - [ ] **Refusal.** While it is on, every org API call by a Manager or User gets 403 `org_maintenance` from the auth
>   wrapper, before any side effect (R7). The tier comes from the verified token only (R6, D127). Admins and other orgs
>   are not affected. `member_deactivated` wins over `org_maintenance`, which wins over a route's own `forbidden`.
>   If the switch cannot be read the answer is 503.
> - [ ] **Member screen.** A refused member sees a maintenance screen with "Try again", "Switch organization" (when they
>   have several) and "Sign out". An open page moves to it at its next API call. A refusal for another org's token (D161)
>   does not move the current org.
> - [ ] **Admin notice.** While it is on, Admins see a notice in the shell that links to the Maintenance page.
> - [ ] **Not changed.** Members still sign in at mmlabs Identity. Time-based data (lottery, battles, streaks) follows its
>   normal rules and settles on the next request that reads it. Notifications and Web Push are still sent. Live event
>   streams that are already open end with their token (60 minutes at most) and carry no org data.
> - [ ] **Out of scope:** a schedule, a custom message, an allow list, one switch for all orgs.

**Other lines in the same file**
- AUT-02, after line 232: "While the org is in maintenance (SHL-08) a Manager or User gets 403 `org_maintenance` and the
  maintenance screen instead of "no permission"."
- SHL-05, after line 1535: "(SHL-08, D242) **Maintenance** (`/configurations/maintenance`) is the last sub-entry, after AI."
- §4, `OrgSeason` row (line 154): add the attribute `maintenance on/off (SHL-08)`, and change "Not used for
  authorization." to "The season and effects are not used for authorization; the maintenance switch is (SHL-08)."
- §12 change log: one row for D242 at the top.

**`work/decisions.md`:** one row, D242 (check that the number is still free): Ming's quote, the rule above, and the
assumptions A1 to A6 as Ming approves them.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Manager and User calls get 403 `org_maintenance` from the wrapper before any side effect; Admins and D86 are not affected | `with-auth.test.ts` › maintenance matrix; `gate.db.test.ts` |
| 2 | Tier only from the verified token; another org not affected | The gate SQL does not select `members.tier` (`gate.test.ts`); `gate.db.test.ts` › two orgs |
| 3 | Only an Admin changes it (403 for others); one audit row per change with old and new value | `api/org/maintenance/route.test.ts`; `org-settings.db.test.ts` › maintenance |
| 4 | Maintenance screen with its three actions; an open page moves there at its next API call | `flow.test.ts`, `fetch.test.ts`, `maintenance-recheck.test.ts`, `views.test.tsx`; screenshot; code read of `AuthGate.tsx` (it has no component test today) |
| 5 | A refusal from another org's token does not move the current org | `useCrossOrgTotal.test.ts` › that org is `failed`, the others count; `maintenance-recheck.test.ts` |
| 6 | After it is off, "Try again" lets the member in without a new sign-in | "Try again" is the existing `check()`, which keeps the session; local run: set the column to false, press the button |
| 7 | Expand-only migration; a failed read answers 503 | `pnpm schema:check`; `with-auth.test.ts` › gate throws → 503; `gate.test.ts` › query error throws |

## Ming verification after merge
- After slice 2 is released: turn maintenance on in a test org, and check with one Admin and one User account.
- "Switch organization" with a real account that belongs to several orgs (needs live Identity).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261223150000_org_settings_maintenance.sql` | Create. Use a later timestamp if a newer migration is on `main` | Storage | **Yes** |
| `db/migrations/README.md` | Note at the end: expand-only, rollback opens the org again, later DDL on `org_settings` now blocks every request while it holds the lock | Migration rules | **Yes** |
| `scripts/schema-check.mjs` | Column count 5 → 6 (`:3481`); checks for the new column; "later run applies org_settings_maintenance" beside `:880-883` | The count check fails otherwise | No |
| `src/server/members/gate.ts` | Read status and switch in one query; return `"maintenance"` | AC 1, 2 | No |
| `src/server/http/with-auth.ts` | Widen `MemberGate` (`:27`), add `maintenance?: true` to `AuthContext`, reorder the checks (`:77-100`) | AC 1 | **Yes** |
| `src/server/org-settings/org-settings.ts` | Add `setMaintenance`; `setOrgSettings` stays as it is | AC 3 | No |
| `src/lib/validate/maintenance.ts` | Create: body is exactly `{enabled: boolean}` | Input validation | No |
| `src/app/api/org/maintenance/route.ts` | Create: GET and PUT, Admin | AC 3 | No |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Add `org_maintenance` and its message | AC 4 | No |
| `src/lib/api/fetch.ts` | Add the code to `ApiAccessCode` and `ACCESS_CODES`; optional `onMaintenance` | AC 4, 5 | No |
| `src/lib/api/dev-fetch.ts` | Same option for dev-token mode | Dev parity, screenshot | No |
| `src/lib/identity/flow.ts`, `dev-flow.ts` | New view `{kind: "maintenance"}` | AC 4 | No |
| `src/lib/identity/maintenance-recheck.ts` | Create (pure): decides when a refusal starts a re-check | AC 4, 5; testable outside React | No |
| `src/ui/auth/runtime.ts` | `setMaintenanceHandler`, beside `setAuthLostHandler` | AC 4 | No |
| `src/ui/auth/AuthGate.tsx`, `DevGate.tsx` | Show the view, register the handler; org switch in `AuthGate` | AC 4, 6 | No |
| `src/ui/auth/views.tsx`, `src/ui/copy/auth.ts` | `MaintenanceView` and its text | AC 4 | No |
| `src/ui/copy/audit.ts` | Label for `org_settings.maintenance_set` | Readable audit row | No |
| `src/lib/chat/unread-summary-poll.ts:11`, `src/lib/layout-editor/ai-dialog.ts:211`, `src/lib/layout-editor/save-errors.ts:3`, `src/ui/notifications/NotificationsProvider.tsx:80`, `src/ui/seats/seat-actions.ts:22`, `src/ui/requests/requests-state.ts:60`, `src/ui/devices/transfer-device.ts:53`, `src/ui/devices/bulk-result.ts:52` | Add `org_maintenance` to each access-code list | These lists know the code as `forbidden` today; without this, polls continue and refusals look like possible writes | No |
| `docs/spec-v1.md`, `work/decisions.md` | Texts above | Feature is not in the spec | No |
| Test files under *Tests to write* | Create or extend | R5 | No |
| `work/tickets/SIM-271/screenshots/*` | Add | UI PR rule | No |

## Data model / migration
```sql
set local lock_timeout = '5s';
alter table org_settings add column maintenance_enabled boolean not null default false;
```
- Constant default: no table rewrite, no backfill, index or check. File header as in `20261223140000_points_event_ranking.sql`.
- The previous image never names the column: its insert takes the default and its update leaves the value alone.
- No downgrade (forward-only). A later migration may drop the column.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/org/maintenance` | — | `{enabled: boolean}`, `no-store` | 503 | Admin |
| PUT | `/api/org/maintenance` | `{enabled: boolean}`, no other key | `{enabled: boolean}`, `no-store` | 400 `invalid_request`, 503 | Admin |
| any | every `withAuth` route | — | — | new: 403 `org_maintenance` | Manager and User while the switch is on |

GET answers from `ctx.maintenance === true`; it needs no second query. `/api/org/settings` does not change.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `with-auth.test.ts` › *maintenance matrix*: user, manager, admin and D86 × on and off; a refusal calls neither the handler nor the access audit; `ctx.maintenance` is present only for Admins while on | AC 1 |
| `with-auth.test.ts` › *user on an admin route*: on → `org_maintenance`, off → `forbidden`, deactivated → `member_deactivated`, gate throws → 503 | Check order, AC 7 |
| `with-auth.test.ts` › change `:267-269`: a caller with a tier now reaches the gate. Keep `:210-219` and `:371-388` (no simap role → gate not called) | Check order |
| `gate.test.ts` › *switch on → maintenance; null or false → active; deactivated wins; no member row + on → maintenance*; SQL has no `tier` | AC 1, 2 |
| `src/server/members/gate.db.test.ts` (new) › *member row × settings row, present and missing; switch on and off; two orgs* | **Lockout risk**: real SQL, AC 1, 2 |
| `org-settings.db.test.ts` › *maintenance*: default off; on then off gives two audit rows with `{from, to}`; same value gives none; season and effects survive a toggle and the reverse; two orgs; failed write leaves no row | AC 3 |
| `src/app/api/org/maintenance/route.test.ts` (new) › *user and manager 403, nothing written; Admin and D86 200; bad bodies 400; no pool 503; an Admin can turn it off while it is on* | AC 3 |
| `src/lib/validate/maintenance.test.ts` (new) › *true and false pass; string, null, array, missing and extra keys fail* | Validation |
| `fetch.test.ts` › *refused twice → `onMaintenance` once and throws; refused then 200 → not called; stream body → called without a resend; `forbidden` → not called; option missing → only throws* | AC 4, 5 |
| `dev-fetch.test.ts`, `flow.test.ts`, `dev-flow.test.ts` › extend: *`org_maintenance` → maintenance view, from a response and from a thrown error* | AC 4 |
| `maintenance-recheck.test.ts` (new) › *not ready → nothing; many refusals → one re-check; a refusal during the re-check does not start another; works again after it settles or rejects* | AC 4, 5, no loop |
| `useCrossOrgTotal.test.ts` › extend: *one org answers `org_maintenance`* | AC 5 |
| `views.test.tsx` › *MaintenanceView: Try again always; Switch and Sign out only when their handlers are given* | AC 4 |
| `DevGate.test.tsx:86` › add `MaintenanceView` to the list | Production-data notice |
| Existing tests of the eight access-code lists › add the code where the test enumerates them | Lists |

Commands: all Checks in `loop.config.md`, plus `pnpm schema:check` and `pnpm test:db` against the local database.

## Approach
1. **Migration, README, schema check.**
2. **Gate query.** Scalar subqueries always return one row, so a missing member or settings row cannot skip the switch:
   ```sql
   select (select status from members where org_id = $1 and sub = $2) as status,
          (select maintenance_enabled from org_settings where org_id = $1) as maintenance
   ```
   Return `"deactivated"`, else `"maintenance"` when the value is `=== true`, else `"active"`.
3. **Wrapper order** (R7): verify → `org_required` → no simap tier: `forbidden` → gate (`member_deactivated`, then
   `org_maintenance` when `tier !== "admin"`) → route tier: `forbidden` → super-admin audit → handler. Today the tier check
   runs first (`:81`), so a User on a Manager route would get `forbidden` and AC 1 would fail. `ctx` is frozen and the gate
   needs its scope: build the scope first, then `ctx` after the gate. The gate and `ctx` must share the same scope object
   (`with-auth.test.ts:137`).
4. **`setMaintenance(pool, scope, actorSub, enabled)`**: one `withTx`, the same ensure-row and `for update` pattern as
   `setOrgSettings` (`:36-48`). Same value → return with no update and no audit. Otherwise update only
   `maintenance_enabled`, `updated_at` and `updated_by`, then `writeAudit`.
5. **Client fetch.** Keep the one re-mint (a newly promoted Admin gets in). Call `onMaintenance` after the second refusal,
   and on the stream-body path. It is optional, so the cross-org reader (`useCrossOrgTotal.ts:29`) needs no change.
6. **Gate handler.** A refusal does not set the screen. It re-runs `/api/me` for the current org and applies that answer,
   so a late answer from a previous org cannot move the new one. The ready page stays mounted meanwhile. The re-check's own
   refusal calls the handler again, so `maintenance-recheck.ts` keeps one re-check at a time; without that it would loop.
   In `AuthGate` the re-check is `runCheck(++seq.current)`; in `DevGate` it resets the single flight and loads.
7. **Screen.** `apply` sets `{kind: "maintenance", orgs: orgList.current}` and calls `fetchOrgs()` when the list is null
   (page restore). Extend the `setView` in `fetchOrgs` (`:185`) to fill `orgs` in this view too. "Switch organization"
   shows only with more than one org and opens the existing `orgPicker` view with `sortOrgs(orgs)`; it must not call
   `enterOrg`, which would enter the same org again. "Try again" is `check()`. `DevGate` has only "Try again".
8. **Copy** (English, D36). Title "Under maintenance"; text "This organization is under maintenance. Only admins can use it
   right now. Try again later."
9. **Screenshot.** Run `next dev` with the dev gate and let Playwright answer `/api/me` with 403 `org_maintenance`. No demo
   page is needed. The PR says that the two other buttons are covered by the view test.

PR notes: the release must run `migrate` before the new image, as `release.yml` states; otherwise every request answers
503. Rolling the image back while an org is in maintenance opens that org to everyone.

## Specialist input used
**Adopted**
- Database: migration, scalar subqueries, gate order, separate `setMaintenance`, no audit row for the same value, the
  `schema-check` count, DB tests of the real gate SQL. I confirmed `length === 5` at `schema-check.mjs:3481`.
- API: the new check order (confirmed at `with-auth.ts:81`), separate route, `ctx.maintenance`, injected `onMaintenance`,
  re-check through `/api/me`, separate view, picker instead of `enterOrg`, the access-code lists.
- API risk "re-mint burst": checked, no problem. `tokenStore.renew` shares one request in flight (`:154`), and a token newer
  than the rejected one is reused (`:221`).

**Changed or rejected**
- `coalesce(..., false)` in the gate SQL: not needed, the code tests `=== true`.
- `/api/me` always sends `maintenance: boolean`: moved to slice 2, and sent only when true. Absent already means off, and
  the exact-body tests in `me/route.test.ts` stay valid.
- "1 later run applies org_settings_maintenance" was optional: adopted, because `includes("org_settings")` already matches
  older files.

## Assumptions
For Ming to confirm at plan approval:
- **A1. Two PRs.** Slice 1 (this plan), then the Admin page in SIM-271.1.
- **A2. Every call is refused with the maintenance code**, also on routes the member could not use anyway.
- **A3. Notifications and Web Push are still sent** to members during maintenance, for example when an Admin changes a
  seat. A push text can therefore show org content on a member's phone. Suppressing them would be a follow-up ticket.
- **A4. Other Admins' open tabs** show or clear the notice on their next page load or "Refresh permissions" (slice 2). The
  Admin who flips the switch sees it at once.
- **A5. Setting the same value again writes no audit row.** The season setting does write one.
- **A6. A person's first visit during maintenance creates no member row.** It is created on their first visit afterwards.

Accepted limits:
- An Admin who loses the role keeps access until the token is renewed (D7).
- A request that passed the gate just before the switch was turned on still finishes.
- A super-admin change also writes the usual `access.super_admin` audit row (D86).

Hotspots: no file overlap with SIM-265 (`IN_PROGRESS`) according to its plan. BUG-039 (`DONE`) is a room map fix; its file
list was not checked. `docs/spec-v1.md` and `work/decisions.md` change often, so expect a small rebase.

## Blocking questions
None.

## Split proposal
Estimate for the whole ticket: about 1,200 changed lines including tests and docs, against a guide of about 400.

| Slice | Content | Size |
|---|---|---|
| **1. SIM-271 (this plan)** | Migration, gate, wrapper, switch API, member screen, audit, spec and decision | about 750 lines, more than a third of them tests |
| **2. SIM-271.1** (depends on 1) | The Admin page and the notice | about 450 lines |

Slice 1 is still above the guide. Splitting it further would put the server refusal on `main` without the screen that
explains it. The order is also the safe one: members' browsers already know the screen before any Admin gets a button.

**Slice 2 outline** (needs its own plan and board row, which the orchestrator adds on `main`):
- `src/app/(app)/configurations/maintenance/page.tsx` and `src/ui/maintenance/*` (API client, page, pure view, confirm
  dialog before turning on), modelled on `src/ui/theme/*` and `src/ui/announcements/AnnouncementDialogs.tsx`.
- `src/lib/nav.ts`: last Configurations entry, with the existing icon `lock`. `copy/configurations.ts` and `copy/shell.ts`.
  Update the entry lists in the nav, NavGroup, AppShellView and ConfigurationsView tests.
- `/api/me` sends `maintenance: true` from `ctx.maintenance`; `flow.ts`, `dev-flow.ts` and `Session` carry it; a
  `setMaintenance` shell action updates the acting Admin's tab.
- A notice bar in `AppShellView` that links to the page.
- Screenshots of the page, the dialog and the notice.
