# SIM-146 consult: api-platform-engineer

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09. The consultant could not read the SIM-145 plan; facts about it were given in the prompt. SIM-145 ledger id is `uuid default gen_random_uuid()`.)

Repo facts checked: withAuth (`src/server/http/with-auth.ts`), apiError (`{error:{code}}` + optional extras, `ApiErrorBody` in `src/lib/api/error.ts`, `item_in_use` `rooms` precedent), `src/app/api/org/settings/route.ts` (GET user, PUT admin, readJson, 400 invalid_request, 422 domain), writeAudit, writeNotifications (`src/server/notifications/write.ts`), withTx (`src/server/db/tx.ts`), notification list cursor (`src/lib/validate/notifications.ts`), chat_mention migration `20261204120000`, `src/lib/notifications/types.ts`.

## Findings
1. withAuth gives 401/403/503 before the handler; `ctx.sub`, `ctx.tier`, `ctx.access` ("super_admin" = Admin, no member row), `ctx.scope`. Handler refusals only 400/404/409/422 (R7).
2. `writeNotifications` drops recipients whose `members.sub` = actor's sub, joins recipients via `members` of the scope org. An Admin reversing their own row gets no notification (fine). A super-admin actor notifies normally.
3. `notifications` has `entity_id uuid not null` and an `entity_type` CHECK (seat, seat_request, device, device_handoff, room). Migration must widen BOTH checks, like 20261204120000.
4. `payload` jsonb, object, `pg_column_size <= 1024`.
5. `types.ts` NOTIFICATION_KINDS / NOTIFICATION_ENTITY_TYPES mirror the checks and must change with the migration; `NotificationPayload` needs new optional fields; `build.ts` and `src/ui/copy/` may need the new kinds. List and DTO must accept them now.
6. Existing cursors: keyset `(created_at, id)` as `<iso6>_<uuid>`, limit default 20 max 50, `before`/`limit` params.
7. `apiFetch` re-sends once after 401/403; wrapper rejects before writes, so a repeat only matters when the first attempt reached the handler — the request id covers it.

## A. Routes (`dynamic = "force-dynamic"`, `Cache-Control: no-store`, withAuth)

| Method and path | Tier | Purpose |
|---|---|---|
| GET `/api/points/settings` | user | Public view `{enabled, rules:{<source>:{on,points}}, checkinCutoffMinutes, kudos:{points,weeklyBudget,pairLimit}}`; no caps/updatedBy. Never 409. No row → `enabled:false` + defaults. |
| GET `/api/admin/points/settings` | admin | Full settings incl. caps, updatedAt, updatedBy. |
| PUT `/api/admin/points/settings` | admin | Full-replace strict body (unknown keys 400), like PUT org/settings. 422 `invalid_points` out of range. One audit row. |
| GET `/api/points/limits` | manager | `{perGrantCap, monthlyBudget, used, remaining}`; Admin: budget fields null. 409 `points_off`. |
| GET `/api/points/me` | user | `{month:"2026-12", spend, earnedMonth, earnedAll}` (D161 per-org call). |
| GET `/api/points/me/history?limit&before` | user | Own rows. |
| GET `/api/points/granted?limit&before&memberId` | manager | Rows the caller made (D). |
| GET `/api/admin/points/members/[id]` | admin | Balance of any org member. |
| GET `/api/admin/points/members/[id]/history?limit&before` | admin | Any member's full history. |
| POST `/api/points/grants` | manager | `{memberId, amount, reason, requestId}` |
| POST `/api/admin/points/reversals` | admin | `{ledgerId, reason, requestId}` |

- Balance/history reads while off: recommend 409 `points_off` (also a clean "not enabled" signal for the D161 cross-org total). Alternative: 200 with data. Settings GET always 200. (OQ 2)
- Grant: `amount` integer; `reason` NFC 1–200 code points; `requestId` canonical UUID (reuse `isCanonicalUuid`) in `src/lib/validate/points.ts`.
- Grant success 201 `{entry: HistoryItem}` (client refetches `/me`). Reversal 201 with the reversal entry. Replay: 200 with the same body.

Errors (extend `API_ERROR_CODES`, `ApiErrorBody`):

| Condition | Status, code |
|---|---|
| Bad JSON, unknown key, wrong type, bad uuid, bad query | 400 `invalid_request` |
| Points off on earn/spend path (grant, reversal, limits, `/me`) | 409 `points_off` |
| Amount not a positive whole number / settings out of range | 422 `invalid_points` |
| Reason empty or too long | 422 `invalid_reason` |
| Grantee = caller (target `members.sub` = `ctx.sub`) | 422 `self_grant` |
| Grantee deactivated / removal pending | 422 `member_not_active` (or reuse `invalid_recipient`; OQ 3) |
| Unknown or other-org member/ledger id | 404 `not_found` |
| Over cap or budget | 422 `grant_limit` |
| Reversing a purchase or reversal row | 422 `not_reversible` |
| Row already reversed | 409 `already_reversed` |

Grant check order: validate body → points on → target member in org (404) → self_grant → replay lookup → active status → per-grant cap → monthly budget.

`grant_limit` body: `{error:{code:"grant_limit", limit:"per_grant"|"monthly", cap:number, remaining:number|null}}` (Manager: monthly remaining floored at 0; Admin: cap only, `remaining:null`). Add an `apiErrorWith(status, code, extra)` helper or `Response.json(... satisfies ApiErrorBody)` like `map-items/[key]/route.ts`.

## B. Request id and D168 repeat
- `requestId` → `ref`; unique `(org_id, member_id, source, ref)` makes a repeat a no-op.
- Replay lookup BEFORE cap/budget/active checks (else a legit re-send after the budget is used returns `grant_limit`). Keep `points_off` first.
- `src/server/points/ledger.ts` `insertLedgerRow(tx, scope, row)`: `insert ... select from (select $1::uuid as org_id) o ... on conflict do nothing returning ...` (satisfies `orgQuery`'s `org_id = $1` guard like writeAudit) → `{inserted:true,row}` | `{inserted:false}`.
- **Trap:** `on conflict do nothing` without a target also swallows the partial unique `(org_id, reverses)`. On `inserted:false` select by `(org, member, source, ref)`: found → replay (first result); not found → concurrent reversal with another id → 409 `already_reversed`. Never treat "0 rows" alone as replay.
- Write audit and notification ONLY when `inserted:true`. Test: two identical POSTs → one ledger row, one audit row, one notification.
- Same requestId, different amount/reason: return the first result (D168), no 409 (OQ 6).
- Reversal `ref` = requestId, `reverses` = original id.

## C. Manager budget
- Used this month = `sum(amount)` where `actor = ctx.sub`, `source in ('grant','mission')`, `earn_month = currentEarnMonth(now)` (month rule lives in the trigger).
- `remaining = max(0, budget − used)`; refuse if `amount > per_grant_cap` or `amount > remaining`.
- Admin: `admin_grant_cap` only; super-admin = Admin; actor = `ctx.sub`.
- Refund on reversal: recommend NO (reversal row's actor is the Admin; PTS-03 counts grants + mission approvals per month; blocks grant/reverse/regrant laundering). OQ 1.
- Race: serialize on the grantor with `pg_advisory_xact_lock(hashtextextended(org_id||':'||sub, 0))`. Avoid `for no key update` on both members (deadlock between two Managers granting each other).
- Tx order: withTx → advisory lock (grants) / original ledger row `for update` (reversals) → read settings → points-on → target member `for key share` (conflicts with deactivateMember's FOR UPDATE) → replay lookup → cap/budget sums → insertLedgerRow → writeAudit → writeNotifications last.
- Settings read in the tx is a statement snapshot; concurrent settings change acceptable.

## D. History paging and visibility
- Item: `{id, amount, source, reason|null, date, createdAt|null, actor:{displayName}|null, reverses|null, reversed:boolean, earnMonth}`. `actor` null for system; else display name via `members` on `(org_id, sub)`; never a raw sub.
- Never return `ref`. For `checkin_early` return `date = ref` (work date) and `createdAt:null` (PTS-04, PTS-10: no arrival time leaves the server).
- **Cursor leak:** a plaintext `<created_at>_<id>` cursor from a `checkin_early` row exposes arrival time → opaque cursor (base64url of the keyset). (uuid ids are not monotonic, so keep the keyset but encode it.)
- Keyset `order by created_at desc, id desc`, `limit+1`, `nextCursor`, default 20 / max 50, via `orgQuery`.
- Own: member lookup by sub (super-admin with no member row → empty).
- Admin any member: member must exist in the org (404); deactivated readable.
- Manager "sees only rows they made": no per-member endpoint; `GET /api/points/granted` returns `actor = ctx.sub` and `source in ('grant','mission')`; `memberId` only narrows (404 for foreign ids). Include `reversed`.
- Reversal rows carry the Admin's reason and display name; visible to Admin and the member, not the originating Manager.

## E. Settings write
- Ranges: follow the SIM-145 DB checks (points 1–1000; cutoff 0–1425 step 15; kudos budget 0–50; pair limit 1–10; Manager budget 0–100000).
- Cross-field (OQ 4): recommend `manager_grant_cap <= manager_monthly_budget` and `manager_grant_cap <= admin_grant_cap` → 422 `invalid_points`.
- Upsert: insert defaults `on conflict do nothing`, `select ... for update`, compute old values, write if changed, one tx. No-op PUT: no audit, 200 with current values.
- Audit `points.settings_update`, entity `points_settings`, `{changed:{field:{old,new}}}` (field names and numbers only). `updated_by = ctx.sub`.

## F. Audit and notification contents
- Audit `points.grant` / `points.reverse`, entity `points_ledger` (uuid id), meta `{memberId, amount, source, ledgerId, reversesId?}`; no reason, no names.
- Notifications `points_granted` / `points_reversed`, entity type `points`, `entity_id` = recipient member id (or ledger id), payload `{amount, ledgerId}` (no reason; < 1024 bytes). `NotificationPayload.amount?: number`.

## G. Notification migration (High path)
- `db/migrations/<ts>_notification_points.sql` like `20261204120000_notification_chat_mention.sql`: `set local lock_timeout = '5s';`, drop/re-add `notifications_kind_check` (13 existing + `points_granted`, `points_reversed`), drop/re-add `notifications_entity_type_check` with `'points'`. Expand-safe (superset); keep plain drop/add precedent.
- **Rollback trap:** check that the previous image's `toNotificationDto` / list read tolerates an unknown kind; if not, flag the risk.
- OQ 5: add mission/kudos kinds now? (Consultant leans yes.)
- Update `NOTIFICATION_KINDS`, `NOTIFICATION_ENTITY_TYPES`, README note, kind-count tests.

## H. R7 and other traps
- No 401/403/`org_required` outside withAuth; all checks before the insert; after it only audit + notification, a failure rolls back (500).
- Map pg errors after rollback: 23514 `points_ledger_reversal_rule` → 422 `not_reversible`; 23505 on `points_ledger_org_reverses_key` → 409 `already_reversed`; 55000 → 500 (bug). App pre-checks fire first; mappings are defensive.
- Reversal locks the original row `for update` (org-scoped), member_id and amount come from it, month from the trigger.
- Member read by id `where org_id = $1 and id = $2`; foreign id = unknown (404); test it.
- withAuth already writes `access.super_admin` audit for non-GET; separate from `points.*` audit.
- Never read `members.tier` for authorization (D127).
- `readJson`, strict keys; bad body on a repeat is still 400.
- requestId generated once per user action (not per attempt); SIM-149 regenerates it only after a definite result.

## Risks
- High path (notification migration, grant/reversal write path).
- Budget race without the advisory lock.
- Replay-before-limits order.
- `on conflict do nothing` hides the reverses unique violation.
- Plaintext cursor / createdAt on checkin_early leaks arrival time.
- Previous image reading unknown notification kinds on rollback.

## Open questions
1. Reversal refunds the Manager's monthly budget? (Recommend no.)
2. Balance/history while off: 409 `points_off` (recommended) or 200?
3. Deactivated grantee: `member_not_active` or `invalid_recipient`? Admin may reverse a deactivated member's row? (Recommend yes.)
4. Cross-field settings limits.
5. Mission/kudos notification kinds now or per ticket?
6. Same requestId, different payload: first result silently (recommended) or 409?
