# SIM-147 consult: api-platform-engineer

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09.)

Existing responses stay byte-identical: every hook sits inside an existing transaction, returns nothing to the caller, adds no field or status. Only new HTTP surface: the portal-open endpoint (§6).

## Findings
- Self check-in `checkIn` (presence.ts:174): decision from `decideCheckIn`; `writeCheckIn` (l.139) inserts today's row (`reopenId === null`) or reopens (D81). Presence unique per (member, work_date) → "first check-in of the work date" = the insert branch. Reopen, move (never calls `writeCheckIn`), same room again = non-insert. `lockOwnMember` holds `members ... for no key update` (loads id, status only).
- Provider `applyProviderCheckIn` (l.243): insert only (`reopenId: null`), member resolved and locked (`locked[0].id`, status checked active). `at` = provider time, `now` = server time.
- Return confirm `confirmReturnOnce` (handoffs.ts:579): `lockPlacement` reads `p.d.expires_on` under the device `for update` lock before `clearDevice` nulls it = expiry in force; an approved extension already updated `devices.holding_expires_on` (`confirmExtensionOnce` l.649). `h.from_member_id` = holder. Return start time = `device_handoffs.created_at` (insert in `startReturnLocked`); no expiry snapshot on the handoff.
- Admin take-back (`takeBackLocked`, no handoff row) and transfers (`confirmTransferOnce`) are not touched → earn nothing for free.
- Profile is not one endpoint: portal Save does `PATCH /api/me` (`setOwnDisplayName`, members.ts:114), then look PUT (`saveOwnLook`, look.ts:93), then photo upload (`photo.ts` ~l.97).
- Definition columns on `members`: name changed once = `profile_confirmed_at is not null` (only `setOwnDisplayName` sets it); photo = `photo_drive_file_id is not null`; own look = `pixel_look_v2 is not null` (`resetOwnLook` nulls it).
- No single "portal open" call: `ProfileTab`, `my-seats.ts`, `AuthGate` all use `GET /api/me`, and AuthGate calls it on every app load. `GET /api/me` already writes (`getOrCreateMember`, `stampTier`) — do not add more.

## 1. Helper (`src/server/points/auto.ts`; pure predicates in `src/lib/points/auto.ts`)
```ts
type AutoSource = "checkin_early" | "device_return_on_time" | "profile_complete";
grantAuto(tx: Query, scope: OrgScope, i: {
  memberId: string; source: AutoSource; ref: string; now: Date;
  when?: (s: PointsSettings) => boolean;   // extra eligibility needing settings (cutoff)
}): Promise<boolean>                        // true = row inserted; callers ignore it
```
- (a) `readPointsSettings(tx, scope)`; (b) false if `!enabled`, rule off, or `when?.(s) === false`; (c) one pk select on members: `status = 'active' and left_org_at is null and removal_requested_at is null` (as SIM-146 / `recipients.ts`); (d) `insertLedgerRow(...)` with `reason: null`, `actor: "system"`; `inserted:false` → false.
- Do not trust the caller's member row (check-in loads only id/status, return loads none). No lock (FK takes key share).
- Match any source-specific checks in the SIM-145 migration.
- R7: no refusal path, returns a boolean. OQ-147: no `writeAudit`, `writeNotifications`, `notifyRoom`.
- Failure isolation: wrap (a)–(d) in `savepoint points_auto` / `rollback to savepoint`, log `points_auto_failed` (no ids beyond source), return false. Precedent: best-effort `stampTier`. Never try/catch without a savepoint.

## 2. Refs
`checkin_early` = work date `YYYY-MM-DD` (`workDateUtc7(now)`, same `today` as the presence row; no time stored anywhere, PTS-04); `device_return_on_time` = handoff id; `profile_complete` = `profile`.

## 3. Early check-in
- Self: in `checkIn` right after `writeCheckIn`, only when not a reopen; `grantAuto(c, scope, { memberId, source: "checkin_early", ref: today, now, when: s => beforeCutoff(now, s.<cutoffMinutes>) })`, before `notifyRoom`; `toDto` unchanged.
- A reopen never pays (row exists, nothing is "first").
- Pure `beforeCutoff(at, cutoffMinutes)`: UTC+7 minute of day `((at + 7h) mod 24h) / 1min`, strict `<`; reuse the UTC+7 offset constant; no SQL time-zone math. Unit-test 08:59:59, 09:00:00, 00:00 at day boundaries.
- Provider: in `applyProviderCheckIn` after `writeCheckIn` (before `notifyRoom`), `memberId = locked[0].id`.
- Open question: provider compares `now` (pull time, literal "server time") or `at` (stored `checked_in_at`)? Consultant recommends `at` guarded by `workDateUtc7(at) === today` (a 09:05 pull of an 08:50 check-in stays early). The database-optimizer recommends `now`.

## 4. On-time return
- Hook in `confirmReturnOnce` after `setConfirmed`, before `writeAudit` (or just before `loadOne`), using `p.d.expires_on` captured by `lockPlacement`.
- Extend only the locked handoff select in `confirmReturnOnce` (not shared `LITE`) to return `created_at` as ISO.
- Pure `isReturnOnTime(startedAt, expiresOn)` = `expiresOn !== null && workDateUtc7(startedAt) <= expiresOn`.
- Call `grantAuto(... memberId: h.from_member_id, source: "device_return_on_time", ref: id ...)` only when true. Late, no expiry, pending unapproved extension → nothing; approved extension counts (column already updated). Confirmation may come later (OQ-139).
- Open question: `decideReturnStart` lets a Manager start a return for the holder; spec says "the holder started". Recommend not checking `requested_by_id` (start time is real either way). Strict alternative `requested_by_id = from_member_id`.

## 5. Profile complete (OQ-138)
- `grantProfileCompleteIfMet(tx, scope, memberId, now)`: select `profile_confirmed_at is not null`, `photo_drive_file_id is not null`, `pixel_look_v2 is not null` (plus `pixel_look is not null` only while the old column exists) by id in the scope org; all true → `grantAuto(... "profile_complete", ref "profile")`. Incomplete exits before the settings read.
- Evaluate on every own save incl. no-ops (an already-complete profile pays on its next save or visit): in `setOwnDisplayName` before the early `return` at l.133 and after the update (deactivated branch returns earlier).
- Hook all three save points: `setOwnDisplayName`, `saveOwnLook` (inside `withLookLock`, after the update), photo set transaction (photo.ts ~l.97, success only; not on remove/reset). Ref `profile` makes it one-shot.
- Responses unchanged.

## 6. Portal-open hook: new endpoint
- `POST /api/points/profile-check` (tier user, withAuth, no-store), no body, always 204 (off, rule off, incomplete, already paid, deactivated, super-admin without member row) — no state leak, never 409. One `withTx` with `grantProfileCompleteIfMet`, member from verified `sub` + org (R6).
- Not `GET /api/me`: runs on every app load, hottest read path, GET-that-writes smell.
- Ships with a route test and no caller; SIM-149 wires a fire-and-forget POST on My Portal mount (idempotent, safe under apiFetch re-send). `routes-guarded.test.ts` must list it.

## Tests
- Check-in: before cutoff pays once (ref = work date, actor system); after cutoff nothing; checkout + reopen → one row; day first opened after cutoff then reopened → nothing; provider pays; off / rule off / deactivated / skipped provider outcome → nothing; response and audit rows identical with points on and off.
- Return: start day = expiry day pays, a day later not; extension makes it on time; no expiry nothing; take-back and transfer nothing; repeated confirm → 409 `handoff_not_pending`, one row; deactivated holder nothing.
- Profile: any part missing → nothing; last part saved (any order) pays once; no-op save of a complete profile pays after points are switched on; remove + re-complete → nothing more.
- Common: no audit, no notification from any hook; org-scoped; `grantAuto` false for a member of another org.

## Risks
- Helper errors roll back the host action without the savepoint.
- Lock order: only plain selects + one insert after existing locks; FK key share compatible.
- `look.ts` and `photo.ts` are outside the ticket's file list — name them in the plan (R4).
- Follow merged SIM-145/146 names if they change.

## Open questions (defaults)
1. Provider early check-in compares `at` (default) or `now`.
2. Manager-started returns pay the holder (default) or only holder-started.
3. New `POST /api/points/profile-check` (default) vs piggyback on `GET /api/me`.
