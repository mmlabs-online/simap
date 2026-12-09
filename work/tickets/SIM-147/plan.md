Status: READY

(Batch 2026-12-09-1: the two questions under "Blocking questions" are for Ming's batch approval round. Each has a
default, and this plan uses the default. Another answer changes only the one line named in that question.)

# Plan — SIM-147: Points auto rules: early check-in, on-time return, profile complete

## Scope summary
- PTS-04 (`docs/spec-v1.md` lines 2069-2083):
  - "**Early first check-in** (D164, amends D78): the first check-in of a UTC+7 work date (D35) whose server time is
    before the org's cutoff earns the rule's points, source `checkin_early`, ref = work date. Self and provider
    check-ins both count (PRE-04, OQ-146). A reopen the same day (D81) or a later check-in never pays. ... The ledger
    row stores only the work date: the API never returns the check-in time with points data, and no points view lets a
    Manager or Admin see a member's arrival time."
  - "**Device returned on time**: when an Admin confirms a return to the org inventory (DEV-09) that the holder started
    on or before the expiry date in force at that moment (an approved extension counts, OQ-139), the holder earns the
    rule's points, source `device_return_on_time`, ref = handoff id. A device with no expiry date, an Admin direct
    take-back and a transfer earn nothing."
  - "**Profile complete**: the first time the member's profile meets the definition of OQ-138 while points are on
    (checked on every own profile save and on opening My Portal), the member earns the rule's points once, source
    `profile_complete`, ref `profile`. Removing a part later takes nothing back."
  - "Each rule pays only while points and that rule are on, only to an active member, and at most once per event
    (PTS-01 key). Auto credits notify nobody and are not audited (SYS-03 exception, OQ-147)."
- PRE-03 (line 1383): "While points are on, the first check-in of the work date (self or provider, PRE-04) runs the
  PTS-04 early check-in rule in the same transaction; a reopen (D81) or move never pays again." PRE-03 (line 1367):
  self check-in "records presence with source `self` and the server time. The client never sends a time."
- DEV-09 (lines 468-474): "The owner (or a Manager+) starts a return ... When an Admin confirms, in one transaction the
  device leaves its seat (if placed), loses its owner and is in the org inventory. ... An Admin can also take a device
  back directly, without a request".
- OQ-138 (line 2718): "the member has changed their display name at least once (any save, D17), uploaded a profile
  photo (POR-05) and saved their own pixel look (POR-06). Employee code and group are left out".
- OQ-139 (line 2722): "'on time' compares the day the holder started the return (UTC+7) with the expiry in force at
  that moment, so an approved extension counts; the Admin's confirmation may come later; no expiry = no points; one
  payment per handoff."
- OQ-140 (line 2726): "none; only events after the switch pay, except profile complete, which pays the first time it
  is detected while on (a member whose profile was already complete earns on their next profile save or My Portal
  visit)."
- OQ-146 (line 2746): "cutoff 09:00 UTC+7 (Admin sets it in 15-min steps); self and provider check-ins both count;
  every calendar day counts, weekends included". OQ-147 (line 2749): "auto credits, kudos and purchases are recorded
  only in the append-only ledger (it carries the actor)".
- SYS-03 (line 1046): "Points (PTS-01, OQ-147): auto-rule credits, kudos and purchases are recorded only in the
  append-only ledger". NTF-01 (line 1265): "Auto-rule credits (PTS-04), new missions and new claims notify nobody."
- D160 (auto rules "paid once per event through unique (org, member, source, ref)"), D164 ("Kept from D78: ...
  Managers and Admins do not see individual arrival times"), D167 (OQ-136 to OQ-151 answered with their defaults).
- CLAUDE.md R1 (layers), R6 (org scope, points data is org data), R7 (no 401/403 after a side effect), R5.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The first check-in of a work date before the cutoff earns the rule's points once; a reopen the same day (D81) or a check-in after the cutoff earns nothing; the ledger stores only the work date. | `auto.db.test.ts › early check-in (self)` and `› early check-in (provider)` cases (pays once with `ref` = work date, reason null, actor `system`, `created_at` = start of the work date in UTC+7; checkout + reopen → still one row; 09:00:00 → none; reopen of a day first opened after the cutoff → none). Unit: `src/lib/points/auto.test.ts › beforeCutoff`, `› workDateStartIso`. |
| 2 | A confirmed return started on or before the expiry in force earns once per handoff; no expiry, a late return, an Admin take-back or a transfer earns nothing (OQ-139). | `auto.db.test.ts › on-time return` cases (start day = expiry day pays, ref = handoff id; one day late none; applied extension makes it on time; no expiry none; take-back and transfer none; repeated confirm → 409 `handoff_not_pending` and still one row). Unit: `auto.test.ts › isReturnOnTime`. `auto.db.test.ts › deadlock regression`. |
| 3 | Profile complete pays once the first time the OQ-138 definition is met while points are on; removing a part later takes nothing back. | `auto.db.test.ts › profile complete` (each part missing → none; last part saved in any order pays once; no-op name save of a complete profile pays after points are switched on; `checkOwnProfileComplete` pays once and is idempotent; reset look then save again → still one row) and `photo.db.test.ts › points profile complete (db)`. Unit: `auto.test.ts › isProfileComplete`. |
| 4 | No rule pays while points or that rule is off, or to a deactivated member; auto credits notify nobody and write no audit row (OQ-147). | `auto.db.test.ts › common` (no settings row, `enabled=false`, each rule off, deactivated / left-org / removal-pending member → no row; audit rows and notifications identical with points on and off; no `points.*` audit action; another org's scope → no row). Unit: `src/server/points/auto.test.ts` (points off → no insert statement issued). |
| 5 | Existing check-in, return and profile endpoints keep their responses and status codes; DB tests cover each hook. | `auto.db.test.ts › responses unchanged` (DTOs of `checkIn`, `applyProviderCheckIn`, `confirmHandoff`, `setOwnDisplayName`, `saveOwnLook` equal with points on and off). Existing suites stay green unchanged: `presence.db.test.ts`, `handoffs.db.test.ts`, `members.db.test.ts`, `look.db.test.ts`, `photo.db.test.ts`, `photo.test.ts`, and the route tests `me/route.test.ts`, `me/look/route.test.ts`, `me/photo/photo-routes.test.ts`, `handoffs/handoffs-routes.test.ts`. Resilience: `auto.db.test.ts › savepoint` (a real failing ledger insert leaves the check-in committed). |

## Ming verification after merge
None required: every criterion is covered by DB tests. Optional on staging once SIM-149 ships the UI: turn points on,
check in before the cutoff, and see one "Early check-in" row in My Portal → Points with a date and no time.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/auto.ts` (new) | Pure: `AUTO_SOURCES`, `type AutoSource`, `AUTO_RULES` (source → settings keys), `autoRuleOn(s, source)`, `autoRulePoints(s, source)`, `beforeCutoff(at, cutoffMinutes)`, `isReturnOnTime(startedAtIso, expiresOn)`, `isProfileComplete(p)`, `workDateStartIso(workDate)`, `isSkippableDbError(err)`. | AC1-AC4, rule 6 (pure logic first) | No |
| `src/lib/points/auto.test.ts` (new) | Unit tests (listed below). | R5 | No |
| `src/server/points/auto.ts` (new) | `import "server-only"`; `grantAuto`, `grantProfileCompleteIfMet`, `checkOwnProfileComplete`, internal savepoint guard. | AC1-AC4 | No |
| `src/server/points/auto.test.ts` (new) | Unit tests of the savepoint guard with a fake client. | R5, resilience | No |
| `src/server/points/auto.db.test.ts` (new) | DB tests for every hook (listed below). | AC1-AC5 | No |
| `src/server/points/ledger.ts` (SIM-146 file) | `insertLedgerRow` gains an optional `createdAt?: string` (ISO), inserted as `coalesce($n::timestamptz, now())`. Nothing else changes. | AC1 "the ledger stores only the work date" | No |
| `src/server/points/ledger.db.test.ts` (SIM-146 file) | One case for `createdAt`. | R5 | No |
| `src/server/presence/presence.ts` | `checkIn` (l.174-225): hook after `notifyRoom` (l.222), only when `decision === "insert"`. `applyProviderCheckIn` (l.243-310): hook after `notifyRoom` (l.305). | AC1 | No |
| `src/server/devices/handoffs.ts` | `confirmReturnOnce` (l.579-607): holder `for key share` lock as the first statement (deadlock fix); the locked handoff select (l.590) also returns `created_at`; hook after `writeNotifications` (l.604). | AC2 | No |
| `src/server/members/members.ts` | `setOwnDisplayName` (l.114-143): hook on both the update path and the no-op path (l.133). | AC3 | No |
| `src/server/members/look.ts` | `saveOwnLook` (l.93-119): hook after the audit block (l.108-116). Not in `resetOwnLook`. | AC3 (OQ-138 "saved their own pixel look") | No |
| `src/server/members/photo.ts` | `setOwnPhoto` transaction (l.92-117): hook after `writeAudit` (l.104-115). Not on remove. | AC3 (OQ-138 "uploaded a profile photo") | No |
| `src/server/members/photo.db.test.ts` | New describe `points profile complete (db)`, reusing its local `fakeDrive` (l.22-45). | AC3, R5 | No |
| `src/app/api/points/profile-check/route.ts` (new) | `POST`, tier `user`, always 204 (PTS-04 "on opening My Portal"). | AC3 | No |
| `src/app/api/points/profile-check/route.test.ts` (new) | Route test with the service mocked (pattern `src/app/api/org/settings/route.test.ts:1-45`). | R5, R7 | No |

The ticket's "Files" note names `presence.ts`, `handoffs.ts`, `members.ts` and `src/server/points/*`. Three more files are
needed:
- `look.ts` and `photo.ts`: OQ-138 has three parts, and each is saved by its own endpoint (portal Save does
  `PATCH /api/me`, then the look PUT, then the photo upload). PTS-04 says "checked on every own profile save".
- The new route: PTS-04 also says "and on opening My Portal".

`src/lib/points/auto.ts` exists for rule 6 and R1. `src/app/api/routes-guarded.test.ts` is not changed. It finds route
files itself (`readdirSync`, l.1-13), so it checks the new route automatically.

## Data model / migration
None. The plan uses SIM-145's `points_ledger` and `points_settings` as they are. No index is needed: settings by PK,
members by `(org_id, id)`, the conflict probe on `points_ledger_org_member_source_ref_key`, and handoffs by
`(org_id, id)` (database-optimizer §4).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/points/profile-check` | no body (ignored) | 204, empty body, `Cache-Control: no-store` | 204 always: points off, rule off, profile incomplete, already paid, no member row (super-admin), or paid now. 503 `unavailable` with no pool. Auth codes only from `withAuth`. | user |

Existing endpoints do not change: `POST /api/me/presence` (check-in), `POST /api/handoffs/[id]/confirm`,
`PATCH /api/me`, `PUT /api/me/look` and `POST /api/me/photo` keep the same bodies and status codes. Every hook returns
nothing to its caller.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/auto.test.ts › beforeCutoff (cutoff 540): 2026-12-09T01:59:59.999Z → true; 02:00:00.000Z → false; 2026-12-08T17:00:00.000Z (00:00 UTC+7) → true; 2026-12-08T16:59:59.999Z (23:59:59 UTC+7, previous day) → false; cutoff 0 → always false; cutoff 1425: 16:44:59Z true, 16:45:00Z false; invalid Date throws` | AC1, UTC vs UTC+7 |
| `auto.test.ts › isReturnOnTime: started 2026-12-09T16:59:59.999Z with expiry 2026-12-09 → true; 2026-12-09T17:00:00.000Z (Dec 10 UTC+7) → false; started a day before expiry → true; expiry null → false` | AC2, OQ-139 |
| `auto.test.ts › isProfileComplete: true only when named, photo and look are all true (all 8 combinations)` | AC3, OQ-138 |
| `auto.test.ts › workDateStartIso("2026-12-09") === "2026-12-08T17:00:00.000Z"; workDateUtc7 of the result is the input; "2026-13-01", "x", "" throw` | AC1 date-only storage |
| `auto.test.ts › autoRuleOn / autoRulePoints read the right keys for each source (POINTS_DEFAULTS and a settings object with one rule off and other points); AUTO_SOURCES is a subset of POINTS_SOURCES` | AC4, drift |
| `auto.test.ts › isSkippableDbError: 23505, 23514, 23503, 40P01, 55P03, 57014, 42P01, 42703 → true; 08006, 40001, 22012, 53300, missing code, a plain Error, null, a string → false` | savepoint allowlist |
| `src/server/points/auto.test.ts › success: statements are savepoint points_auto, settings, member, insert, release savepoint points_auto, in that order` | guard shape |
| `auto.test.ts › insert throws {code:"23514", constraint:"x"} → rollback to savepoint points_auto + release, resolves false, one console.error JSON {event:"points_auto_failed", source, code, constraint} that contains neither the member id nor the org id` | resilience, R3 |
| `auto.test.ts › insert throws {code:"08006"}, no-code Error, TypeError → rejects with the same error, no rollback to savepoint` | rethrow rule |
| `auto.test.ts › points off / rule off / when() false → no insert statement; grantProfileCompleteIfMet with an incomplete profile → no settings read` | AC4, cost |
| `src/server/points/auto.db.test.ts › early check-in (self): cutoff 540, now 2026-12-09T01:59:59Z → checkIn ok and one row: amount = checkin_early_points, source checkin_early, ref 2026-12-09, actor system, reason null, created_at 2026-12-08T17:00:00Z, earn_month 2026-12-01` | AC1 |
| `› checkout then checkIn again the same day (reopen) → still one row; checkIn the same room again ("same") → still one row` | AC1, D81 |
| `› now 02:00:00Z (09:00:00 UTC+7) → no row, check-in succeeds; first check-in at 09:30 then checkout and reopen → no row` | AC1 cutoff edge |
| `› UTC+7 date edge: now 2026-12-09T17:01:00Z → ref 2026-12-10; checking in on 2026-12-09 and on 2026-12-10 (both early) → two rows` | AC1, UTC+7 |
| `› early check-in (provider): at 01:50Z, now 01:55Z → outcome applied and one row (ref = work date); at 01:50Z, now 02:30Z → one row (Blocking Q1 default); at 02:05Z → none; skip_active / skip_today_row / inactive_member → none; provider check-in then self checkIn the same day → one row` | AC1, OQ-146 |
| `› on-time return: holding_expires_on 2026-12-09, handoff created_at set to 2026-12-09T10:00:00Z (17:00 UTC+7), confirm on 2026-12-11 → one row, ref = handoff id, member = holder, amount = device_return_on_time_points` | AC2, OQ-139 (confirm may come later) |
| `› created_at 2026-12-09T17:30:00Z (Dec 10 UTC+7) with expiry 2026-12-09 → none; expiry null → none` | AC2 late / no expiry |
| `› extension approved via confirmHandoff (expiry 12-09 → 12-20), then return started 2026-12-15 and confirmed → one row` | AC2 "extension counts" |
| `› Manager-started return (requested_by_id = a Manager) on time → the holder is paid` | Blocking Q2 default |
| `› takeBack (Admin direct return, handoffs.ts:792) and a confirmed transfer → no row for the holder` | AC2 |
| `› confirmHandoff twice → second 409 handoff_not_pending, one row; holder deactivated after the start (raw status update) → confirm ok, no row` | AC2, AC4 |
| `› profile complete: name saved only / photo only (raw photo_drive_file_id update) / look only → no row; name + look + photo in each of the 3 "last part" orders → one row (ref profile) after the last save` | AC3 |
| `› complete profile while points off (no row), then points on, then setOwnDisplayName with the same name (no-op path, no audit row) → one row` | AC3, OQ-140 exception |
| `› checkOwnProfileComplete: complete profile → one row; second call → still one; incomplete → none; sub with no member row → no error, none` | AC3, endpoint service |
| `› paid, then resetOwnLook, then saveOwnLook → still one row, amount unchanged` | AC3 "takes nothing back" |
| `› common: for each hook, no settings row / enabled=false / that rule off → no row; deactivated (look and name refuse earlier, so via checkOwnProfileComplete and return), left_org_at set, removal_requested_at set → no row` | AC4 |
| `› common: per hook, audit_log rows and notifications rows for the org are identical in count and actions with points on and off; no audit action like 'points.%'` | AC4, OQ-147 |
| `› common: grantAuto with org B's scope and an org A member id → false, no row in either org` | R6 |
| `› responses unchanged: checkIn DTO, applyProviderCheckIn outcome, confirmHandoff DTO, setOwnDisplayName DTO and saveOwnLook value are equal with points on and off` | AC5 |
| `› savepoint: a pool wrapper whose client, on the helper's ledger insert, runs a real insert with amount 0 instead (23514 points_ledger_amount_check) → checkIn ok, presence row committed, no ledger row, console.error points_auto_failed logged once` | resilience, AC5 |
| `› concurrency: two parallel checkIn calls for one member before the cutoff → one presence row, one ledger row` | AC1 idempotency |
| `› deadlock regression: a raw client holds the device row for update; start confirmHandoff (return, on time) and wait for its lock wait (waitForLockWait); start deactivateMember for the holder and wait; commit the raw client → both calls ok, no 40P01 thrown, exactly one ledger row` | lock order (see Approach 5) |
| `src/server/points/ledger.db.test.ts › insertLedgerRow with createdAt 2026-11-30T17:00:00.000Z stores it and earn_month 2026-12-01; without createdAt created_at ≈ now()` | AC1 storage |
| `src/server/members/photo.db.test.ts › points profile complete (db): with name and look saved, setOwnPhoto pays once; removeOwnPhoto then setOwnPhoto → still one row; a lost compare-and-set (409 image_changed) pays nothing` | AC3 |
| `src/app/api/points/profile-check/route.test.ts › 204 with empty body and no-store; the service is called once with (pool, scope, sub); 503 unavailable with no pool (service not called); super-admin → 204; never 401/403 from the handler` | API contract, R7 |

DB test rules (same as SIM-145/146):
- Each test uses a fresh `newOrg()` plus `addMember`, because ledger rows cannot be deleted.
- Turn points on with a raw `insert into points_settings (org_id, enabled, ...) values (...)`.
- Pass `now` explicitly.
- Fixtures come from `src/test/db/fixtures.ts`: `addDevice`, `addHandoff`, `addTransfer`, `waitForLockWait`.
- Set handoff start times with a raw `update device_handoffs set created_at = ...`.

## Approach
Build on the SIM-145 and SIM-146 names:
- `readPointsSettings(db, scope)` → `PointsSettings`.
- `insertLedgerRow(tx, scope, { memberId, amount, source, ref, reason, actor, reverses })` →
  `{ inserted: true, row } | { inserted: false }`.
- `POINTS_SOURCES`, `POINTS_DEFAULTS`, and `workDateUtc7` from `src/lib/presence/work-date.ts:4`.
- Settings keys (camelCase of the SIM-145 columns): `enabled`, `checkinEarlyOn`, `checkinEarlyPoints`,
  `deviceReturnOnTimeOn`, `deviceReturnOnTimePoints`, `profileCompleteOn`, `profileCompletePoints`,
  `checkinCutoffMinutes`.

1. **Lib** (`src/lib/points/auto.ts`, pure, imports lib only, R1):
   - `AUTO_SOURCES = ["checkin_early", "device_return_on_time", "profile_complete"] as const`.
   - `AUTO_RULES` maps each source to its `{ on, points }` keys of `PointsSettings` (`satisfies Record<AutoSource, ...>`).
   - `beforeCutoff(at, cutoffMinutes)` = `DAY_MS - msUntilNextWorkDate(at) < cutoffMinutes * 60_000`. It reuses
     `msUntilNextWorkDate` (`work-date.ts:13-18`), so the offset constant is not copied and there is no SQL time-zone
     math. The comparison is strict `<`.
   - `isReturnOnTime(startedAtIso, expiresOn)` = `expiresOn !== null && workDateUtc7(new Date(startedAtIso)) <= expiresOn`.
   - `isProfileComplete({ named, photo, look })` = all three are true.
   - `workDateStartIso(d)`: checks `/^\d{4}-\d{2}-\d{2}$/` and that the date round-trips, then returns
     `new Date(\`${d}T00:00:00+07:00\`).toISOString()`.
   - `isSkippableDbError(err)`: `err` has a string `code` that starts with `23` or `42`, or equals `40P01`, `55P03` or
     `57014`.
2. **Ledger primitive** (`ledger.ts`, SIM-146): add `createdAt?: string` and insert `coalesce($n::timestamptz, now())`
   into `created_at`. The SIM-145 trigger derives `earn_month` from `created_at`, so a check-in row counts in the month
   of its work date.
3. **Helper** (`src/server/points/auto.ts`, `import "server-only"`; imports `@/lib/points/*`,
   `@/server/points/settings`, `@/server/points/ledger`, `@/server/http/org-scope`):
   - `guarded(tx, source, fn)`: `tx.query("savepoint points_auto", [])` → `fn()` → `release savepoint points_auto`.
     On a throw, `isSkippableDbError` → `rollback to savepoint points_auto` + `release savepoint points_auto`, log
     `console.error(JSON.stringify({ event: "points_auto_failed", source, code, constraint }))` and return false. Any
     other error is rethrown, and the host `withTx` rolls back as today. No ids or personal data are logged (R3). There
     is never a try/catch without the savepoint.
   - `grantAuto(tx, scope, { memberId, source, ref, when? }): Promise<boolean>` = `guarded(...)` around these steps:
     - (a) `readPointsSettings(tx, scope)`.
     - (b) Return false when `!s.enabled`, when `!autoRuleOn(s, source)`, or when `when?.(s) === false`.
     - (c) `select 1 from members where org_id = $1 and id = $2 and status = 'active' and left_org_at is null and
       removal_requested_at is null` (no lock; the FK takes KEY SHARE; the active rule is the same as
       `recipients.ts:15-18`). No row → false.
     - (d) `insertLedgerRow(tx, scope, { memberId, amount: autoRulePoints(s, source), source, ref, reason: null, actor:
       "system", reverses: null, createdAt: source === "checkin_early" ? workDateStartIso(ref) : undefined })`.
       Return `inserted`. `inserted: false` means it was already paid. The target-less `on conflict` trap does not
       apply, because `reverses` is null.
   - The helper writes no `writeAudit`, no `writeNotifications` and no `notifyRoom` (OQ-147, NTF-01). It has no refusal
     path and never returns 401/403 (R7). Callers ignore the boolean.
   - `grantProfileCompleteIfMet(tx, scope, memberId)` = `guarded(...)` around two steps. First, `select
     profile_confirmed_at is not null as named, photo_drive_file_id is not null as photo, pixel_look_v2 is not null as
     look from members where org_id = $1 and id = $2`. If the profile is incomplete, return false before the settings
     read. Otherwise, run the unguarded core of `grantAuto` with `source: "profile_complete"` and `ref: "profile"`.
   - `checkOwnProfileComplete(pool, scope, sub): Promise<void>`: one `withTx` → `select id from members where org_id = $1
     and sub = $2` → no row → return. Otherwise `grantProfileCompleteIfMet`. The member comes only from the verified
     `sub` and the scope org (R6).
4. **Check-in hooks** (`presence.ts`). Ledger last, after `notifyRoom` and before the final read:
   - `checkIn` (after l.222): `if (decision === "insert") await grantAuto(c, scope, { memberId, source:
     "checkin_early", ref: today, when: (s) => beforeCutoff(now, s.checkinCutoffMinutes) })`. `now` is the same instant
     stored as `checked_in_at` (l.212), which is PRE-03's "server time". `reopen` and `same` never call the helper
     (D81), and the unique key is the backstop.
   - `applyProviderCheckIn` (after l.305; this branch is insert only, l.289-292): `grantAuto(c, scope, { memberId,
     source: "checkin_early", ref: today, when: (s) => workDateUtc7(at) === today && beforeCutoff(at,
     s.checkinCutoffMinutes) })`. This uses Blocking Q1's default (`at`). The same-date guard is also enforced upstream
     by `providerCheckInAt` (`src/lib/presence/provider-time.ts:15`), but direct callers (tests) bypass that.
5. **Return hook** (`handoffs.ts` `confirmReturnOnce`):
   - The first statement inside `inTx` (before `lockPlacement`, l.589) is `orgQuery(c, scope, "select status from
     members where org_id = $1 and id = $2 for key share", [h0.from_member_id])`. It runs unconditionally, and the row is
     not used.
   - Why: today the transaction locks device → handoff and no member row. The ledger FK would then take KEY SHARE on
     the holder's row. `deactivateMember` takes that row `for update` first (`manage.ts:263`) and then waits for seats,
     devices and handoffs (`manage.ts:368-490`), which is a deadlock. The new order is member → room → seat → device →
     handoff → ledger, which matches the lock-order comment at l.453-455.
   - `confirmTransferOnce` (l.541-546) is the precedent for a member lock first. It uses `for share` on the recipient,
     but KEY SHARE is enough here: it conflicts with `for update` and not with presence's `for no key update`.
     `20261203150000_notifications.sql:4-7` documents the same deadlock for notifications, which is why
     `notifications.member_id` has no FK.
   - The locked select (l.590) becomes its own string, `select kind, status, from_member_id, to_member_id,
     to_char(created_at at time zone 'UTC', ${ISO}) as created_at from device_handoffs where org_id = $1 and id = $2 for
     update`. It reuses the local `ISO` (l.69). The shared `LITE` (l.374) is unchanged.
   - After `writeNotifications` (l.604): `if (isReturnOnTime(h.created_at, p.d.expires_on)) await grantAuto(c, scope,
     { memberId: h.from_member_id, source: "device_return_on_time", ref: id })`.
   - `p.d.expires_on` is read under the device lock before `clearDevice` nulls it. It is the expiry in force, including
     an approved extension (`confirmExtensionOnce` l.645-650 writes it). `handoff.created_at` is the moment the return
     started (`startReturnLocked` l.258-265).
   - `takeBackLocked` and `confirmTransferOnce` are not touched, so they pay nothing.
6. **Profile hooks:**
   - `members.ts` `setOwnDisplayName`: restructure the tail to `if (rows[0]) await writeAudit(...); await
     grantProfileCompleteIfMet(c, scope, row.id); return { ok: true, value: toDto(rows[0] ?? row) };`. The no-op path
     (l.133) is also checked, which is the OQ-140 exception. The deactivated branch (l.123) returns earlier, as today.
   - `look.ts` `saveOwnLook`: `await grantProfileCompleteIfMet(c, scope, memberId)` after the audit `if` block, before
     `return look`.
   - `photo.ts` `setOwnPhoto`: inside the transaction, after `writeAudit` (l.115) and before `return
     rows[0].photo_version`. It runs only when the compare-and-set applied.
   - In all three, the member row is already locked by the transaction (`for update` / `update`), so the FK KEY SHARE
     does not wait.
7. **Route** `src/app/api/points/profile-check/route.ts`:
   - Exports `export const dynamic = "force-dynamic"` and `POST = withAuth(async (_req, ctx) => { const pool = getPool();
     if (!pool) return apiError(503, "unavailable"); await checkOwnProfileComplete(pool, ctx.scope, ctx.sub); return new
     Response(null, { status: 204, headers: { "Cache-Control": "no-store" } }); }, { tier: "user" })` (pattern
     `me/notifications/read-all/route.ts`).
   - It reads no body. It is idempotent, so an `apiFetch` re-send is safe.
   - Deactivated members are refused by the wrapper's member gate before the handler, which is existing behaviour.
   - SIM-149 adds the caller: a fire-and-forget POST when My Portal mounts.
8. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Locally on
   `compose.dev.yml` Postgres: `pnpm migrate`, `pnpm test:db`. Manual check from the ticket test plan: `pnpm seed:dev`,
   turn points on with SQL, then check in before and after the cutoff and record the ledger rows in impl-log.

How the CLAUDE.md rules are met:
- R1: the predicates are in lib. Server files import server and lib. The route imports `@/server/points/auto`.
  `check:layers` enforces this.
- R2: no schema change.
- R3: no config, and the log has no ids.
- R6: every query goes through `orgQuery` with `org_id = $1`. Member ids come from rows already scoped to the org or
  from the verified `sub`.
- R7: nothing new returns 401/403, and the hooks add no refusal.
- D127: `members.tier` is not read.
- R5: the tests above.

## Specialist input used
- api-platform-engineer, adopted:
  - Helper split: `grantAuto` in `src/server/points/auto.ts`, pure predicates in `src/lib/points/auto.ts` (§1).
  - The helper reads settings, rechecks the active member itself, and inserts through `insertLedgerRow` with actor
    `system` and reason null (§1).
  - Refs: work date, handoff id, `profile` (§2).
  - Hooks only on the insert branch of `checkIn` and in `applyProviderCheckIn` (§3).
  - `confirmReturnOnce` uses `p.d.expires_on` and the handoff's `created_at` from an extended locked select, not
    `LITE` (§4).
  - `isReturnOnTime` (§4).
  - Profile hooks in all three save paths, including the no-op name save (§5).
  - The new `POST /api/points/profile-check`, always 204, instead of `GET /api/me` (§6).
  - The test list (Tests).
- api-platform-engineer, changed:
  - `grantAuto` has no `now` input. The ledger time comes from the DB, or from the work date for check-ins, and the
    time predicates close over the caller's `now` in `when`. An unused parameter would only invite misuse.
  - The hooks run after `notifyRoom` / `writeNotifications`, not before them. The orchestrator's "ledger last" rule
    comes from database-optimizer §3.
  - `routes-guarded.test.ts` needs no edit, because it discovers route files itself.
- api-platform-engineer, rejected: checking `pixel_look is not null` too (§5). Two sources show the app no longer
  reads or writes `pixel_look`: GAME-020 copied every index look into `pixel_look_v2`, and
  `db/migrations/README.md:173` records it. Only `pixel_look_v2` counts as "saved their own pixel look".
- database-optimizer, adopted:
  - The narrow SAVEPOINT with the SQLSTATE allowlist (class 23, 40P01, 55P03, 57014, class 42), rethrowing everything
    else (§2).
  - An error log with no personal data, and a real failing-insert test (§2).
  - Ledger last in every host transaction (§3).
  - The `confirmReturnOnce` deadlock fix with the holder `for key share` first, verified against the real code above
    (§3).
  - Calling the name hook before the no-op early exit (§3).
  - No indexes (§4).
  - The DB test list, including boundaries, the UTC+7 date edge, the parallel check-in pair and the deadlock
    regression (§5).
- database-optimizer, rejected:
  - The single-statement `insert ... select` with SQL time-zone math (§1). Reasons:
    - The orchestrator chose the api helper shape, which reuses `readPointsSettings` / `insertLedgerRow`.
    - SIM-145 keeps time math in lib (`workDateUtc7`), not in SQL.
    - The race with a concurrent settings change is the same either way.
    - The cost is two more PK reads.
  - Cutoff against the provider pull time `now` (§1): see Blocking Q1.
  - Locking the member `for no key update` in the portal-open service (§3). The only lock that transaction takes is the
    ledger FK's KEY SHARE, so no cycle is possible, and the unique key handles a double call.
- Not raised by either consult, added: check-in rows get `created_at` = the start of the work date (Approach 2-3).
  Without it the row's `created_at` would hold the arrival time to the millisecond. That contradicts PTS-04 "The ledger
  row stores only the work date" (AC1) and D164 "Managers and Admins do not see individual arrival times".

## Assumptions
- **SIM-147 is implemented only after SIM-146 is merged to `main`** (and so after SIM-145). This plan builds on the
  SIM-145 and SIM-146 plans of batch 2026-12-09-1 and uses their names exactly (top of Approach). If a name, settings
  key or signature changes during their review, the implementer follows the merged code and records it in impl-log.
- The expiry in force at confirm time equals the expiry when the return started. One pending handoff per device is
  enforced (`startReturnLocked` l.245-257), so no extension can be approved while a return is pending. A direct Admin
  edit of the expiry while a return is pending is the only exception, and it is rare. A snapshot column would need a
  migration (High path) for that case, so it is left out.
- The arrival time still exists in `presence.checked_in_at` (D78, OQ-70 retention open). This ticket only keeps it out
  of the points data.
- A member's own check-in is already refused for a non-`active` status (`lockOwnMember`). The helper's active check
  adds `left_org_at` / `removal_requested_at`, as SIM-146 does.
- Cost per hooked action: 2 savepoint statements, plus up to 3 PK statements when points are on. When points are off,
  it is 2 savepoint statements plus 1 settings read, and no write (database-optimizer §6).
- The month edge has a skew of seconds: the work date comes from the app clock and `earn_month` from the stored
  `created_at`. For check-ins both come from the work date, so there is no skew.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board checked 2026-12-09). In the same batch:
  - SIM-146 owns `src/server/points/ledger.ts` and `ledger.db.test.ts`, which this ticket edits slightly.
  - SIM-148/149 build on `src/server/points/` and `src/app/api/points/`.
  - SIM-149 adds the caller of `/api/points/profile-check`.
  - Expect rebases there.

## Blocking questions
(For Ming's batch approval round. The plan uses the defaults.)
1. **Provider check-in: which time is compared with the cutoff?** PTS-04 says a check-in "whose server time is before
   the org's cutoff" pays. For a self check-in, the server time is the time the check-in happens (PRE-03: "records
   presence with ... the server time. The client never sends a time"). For a provider check-in (PRE-04), simap pulls
   the badge record later. It pulls only when someone opens a presence view, at most once per 30 s
   (`provider/pull.ts:30-33`). The time simap stores as the check-in time is the provider's own time (`at`). That time
   is checked: it must be on today's UTC+7 date and not in the future (`provider-time.ts:5-17`).
   **Default: compare the provider's check-in time `at`** (the time simap stores, guarded by the same work date). Then
   a member who badged in at 08:50 still earns when nobody opened the app until 09:30.
   Alternative: compare the pull time `now`, the literal "time the server processed it". This is stricter, but the
   member then loses the points when the pull was late.
   Another answer changes only the provider `when` in Approach 4.
2. **Return started by a Manager for the holder: does the holder earn the on-time points?** DEV-09 lets "the owner (or
   a Manager+)" start a return. PTS-04 says "that the holder started".
   **Default: yes, the holder earns.** The start date is real either way, and the device came back on time.
   Alternative: pay only when the holder started it themselves (`requested_by_id = from_member_id`).
   Another answer adds one condition in Approach 5.

## Split proposal
None. The estimate is about 950 changed lines:
- About 250 lines of product code: lib about 70, helper about 90, five hooks about 50, route about 20, ledger about 5.
- About 700 lines of tests.

The hooks, the helper and their DB tests have to ship together (R5). The work is one implement/review cycle that is
heavy on tests, with no High path.
