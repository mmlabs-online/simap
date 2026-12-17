Status: READY

# Plan — SIM-232: Bulk cookie grant API for Admins (PTS-15)

## Scope summary
From `docs/spec-v1.md` PTS-15 (l.3207-3238):
- **Who.** "Only an Admin (including the D86 super-admin grant) ... runs a bulk grant; a Manager or User gets 422
  `not_allowed` ... While points are off the action is hidden and the API answers 409 `points_off` (PTS-02)."
- **Selecting.** "ticks members by row checkbox (at most 1,000 per action, as DEV-14) or uses **Select all**, which
  grants every active member of the org ...; the server resolves "all" when it runs (OQ-293). Pending invitations,
  deactivated members and members who left or whose removal is pending are never selectable and are never part of
  "all" (MEM-01, OQ-141). Other Admins and Managers are included (OQ-292)."
- **One amount, one reason.** "one whole positive amount and one required reason (1–200 code points, NFC) ... before
  confirming shows the recipient count and the total ... The amount must be within the Admin per-grant cap ...: above it
  422 `grant_limit`, nothing written. Admin grants have no weekly budget."
- **Skip invalid members.** "the granting Admin themselves (`self_grant`; with **Select all** they are simply left out),
  a member deactivated or removed since the list was loaded (`inactive`), an unknown id or another org's member
  (`not_found`, R6). Every other member is granted. The response lists the granted count and the skipped members (id,
  reason)."
- **Writes.** "Each recipient gets one ordinary `grant` ledger row (PTS-01), one audit row (SYS-03, meta carries the
  bulk request id) and one NTF-01 notification ("The system gave you N cookies" with the reason, D217), all in one
  transaction (SYS-02). The request carries one browser request id (UUID, D168) used as each row's `ref`; the
  (org, member, source, ref) key makes a re-send or double click write nothing new for members already granted, and
  they are reported as granted. Every query is org-scoped (R6); domain refusals are 409/422, never 401/403 (R7)."
- **Tests.** "Unit tests for the recipient filter and skip reasons (self, inactive, unknown, other org), the cap check,
  the 1,000 limit and the idempotent re-send; a DB integration test (`pnpm test:db`) for the one-transaction write".
- OQ-291 (accepted): ordinary `grant` row, counts as earned. OQ-292 (accepted): Select all = every active member except
  the granting Admin; "super-admin grant accounts have no member row and never receive". OQ-293 (accepted): "ticked
  members at most 1,000 per action (as DEV-14, 422 above it); **Select all** has no count cap, is resolved on the server
  and runs in one transaction".
- Decisions: D217 (Admin bulk grant, system wording), D168 (request id = ledger `ref`), D86, R6, R7.

Settled by the orchestrator (not reopened): empty `all` set → 200 `granted: 0`; replay by another actor → per-member
skip `not_allowed`; `all` uncapped but chunked set-based statements in one transaction, measured with 1,000 members;
a cheap read of the Select-all recipient count (and the caller's own member id) for SIM-233.

Code findings:
- `src/server/points/grants.ts:115-196` `grantPoints` is per member (lock, settings, member `for key share`, self,
  `findLedgerRowByKey`, assignable, `checkGrantLimit`, `insertLedgerRow`, `writeAudit`, `writeNotifications`).
- `src/server/points/ledger.ts:41-66` `insertLedgerRow` is single-row with a bare `on conflict do nothing`;
  `findLedgerRowByKey` l.69-83 single key. Unique key `points_ledger_org_member_source_ref_key (org_id, member_id,
  source, ref)` (`db/migrations/20261209120000_points_ledger.sql:26`) covers `member_id = any(...)` lookups: no index
  or migration needed.
- `src/server/audit/write.ts:7-33` `writeAudit` single-row only.
- `src/server/notifications/write.ts:36-78` `writeNotifications` is already set-based (unnest); drops rows whose
  recipient `sub` = actor.
- `src/lib/notifications/build.ts:159-172` (SIM-231) `pointsGranted(memberId, ledgerId, amount, reason?)` → payload
  `{amount, excerpt}`.
- Pending invitations live in the separate `invitations` table (`init.sql:190-204`), never in `members`
  (`members.status in ('active','deactivated')`, `sub uuid not null`, init.sql:37-55).
- Statement timeout 5,000 ms per statement (`src/server/db/pool.ts:18`), also in the test pool (`createPool`).
- Role refusal convention: Admin-only points routes (`src/app/api/admin/points/*/route.ts`, e.g. reversals l.28) use the
  wrapper's `{ tier: "admin" }` → 403 `forbidden`. PTS-15 instead requires 422 `not_allowed`, which is the DEV-14
  pattern: `src/app/api/devices/bulk/delete/route.ts:12-15` (`{ tier: "user" }` + `if (!canBulk(ctx.tier)) return
  apiError(422, "not_allowed")` first) and `src/app/api/music/tracks/[id]/route.ts:12-17`. D178 explicitly keeps 422
  `not_allowed` for routes "where a lower tier is let in (music, devices bulk)". This ticket follows the spec and that
  devices-bulk pattern.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin (incl. D86 super-admin) may call it; Manager/User get 422 `not_allowed`; points off gives 409 `points_off`; no 401/403 after a side effect (R7) | `route.test.ts › Manager and User get 422 not_allowed on POST and GET; getPool and the service not called`; `› Admin and super-admin (orgAccess super_admin + role) reach the service`; `› points_off from the service -> 409`; `bulk-grants.db.test.ts › points off -> 409 points_off, nothing written`; code read: the tier check is the handler's first line, the only 403 path is the wrapper |
| 2 | Amount above the Admin cap refused as a whole (422 `grant_limit`), nothing written; > 1,000 ids refused (422) | `bulk-grants.db.test.ts › amount above adminGrantCap -> grant_limit per_grant, 0 ledger/audit/notification rows`; `route.test.ts › grant_limit body {code, limit, cap, remaining}`; `points.test.ts › validateBulkGrantBody 1,000 ok / 1,001 bulk_too_many / 0 bulk_empty`; `route.test.ts › 1,001 ids -> 422 bulk_too_many, service not called` |
| 3 | Self (`self_grant`; silent with `all`), deactivated/removed (`inactive`), unknown/other-org (`not_found`) skipped with a reason; all others granted; pending invitations never included | `bulk-grant.test.ts › planBulkGrant` (pure: every skip code, order, dedupe); `bulk-grants.db.test.ts › memberIds: self, deactivated, left, removal-pending, unknown and other-org ids skipped with codes; the rest granted` |
| 4 | `all: true` grants every active member of the caller's org (other Admins/Managers incl.) except the caller | `bulk-grants.db.test.ts › all: grants every active member except the caller; deactivated, left, removal-pending, other-org and a pending invitation get nothing; caller not in skipped`; `› all with a super-admin caller (no member row) grants everyone`; `› all in a one-member org -> 200 granted 0, skipped []` |
| 5 | Ledger, audit, notification rows in one transaction; re-send of the same request id writes nothing new and reports those members as granted | `bulk-grants.db.test.ts › 3 recipients -> 3 ledger (source grant, ref = requestId, actor = caller), 3 audit (points.grant, meta {memberId, amount, bulkRequestId}), 3 notifications (payload {amount, excerpt})`; `› a failure at pg_notify rolls back ledger, audit and notification rows`; `› re-send: same granted count, 0 new rows in all three tables`; `› partial replay writes only the new members`; `› same request id by another Admin -> those members skipped not_allowed` |
| 6 | Every query is scoped to the token's org (R6) | Every SQL goes through `orgQuery` (its `org_id = $1` guard; code read); DB tests above with another org's members (not_found with ids; untouched by `all`); GET count ignores other orgs (`bulk-grants.db.test.ts › readBulkGrantPreview`) |
| 7 | (settled) Select-all count + own member id readable cheaply for SIM-233 | `bulk-grants.db.test.ts › readBulkGrantPreview: recipients = active members minus caller; ownMemberId = caller's row or null for a super-admin`; `route.test.ts › GET returns {recipients, ownMemberId}` |
| 8 | (settled) `all` uncapped, chunked, measured at 1,000 | `bulk-grants.db.test.ts › all with 1,000 members -> granted 1000, 1000 rows in each table, no statement timeout`; duration recorded in impl-log |

Run: `pnpm typecheck && pnpm check:layers`, `pnpm format:check`, `pnpm test`, and locally
`DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres pnpm test:db src/server/points/bulk-grants.db.test.ts src/server/points/grants.db.test.ts`.

## Ming verification after merge
With SIM-233 (or curl with a real Admin token on the hosted app): grant to a few ticked members and to all; check one
recipient's notification reads "The system gave you N cookies: "<reason>"" and re-sending the same request id adds
nothing.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/bulk-grant.ts` (new) | Constants `BULK_GRANT_MAX_IDS = 1000`, `BULK_GRANT_BODY_MAX_BYTES = 131_072` (same as DEV-14 `src/lib/devices/bulk.ts:2-3`), `BULK_GRANT_CHUNK = 500`; types `BulkGrantSkipCode = "self_grant" \| "inactive" \| "not_found" \| "not_allowed"`, `BulkGrantReport = { granted: number; skipped: {id, code}[] }`, `BulkGrantPreview = { recipients: number; ownMemberId: string \| null }`; pure `isGrantableMember(m)` (status active, `left_org_at` and `removal_requested_at` null); pure `classifyGrantTarget({member, callerSub, prior})` → `not_found \| self_grant \| replay \| not_allowed \| inactive \| grant` in the single-grant order (missing, self, prior by actor, not assignable); pure `planBulkGrant(...)` → `{ toInsert: string[]; replayed: number; skipped }` (dedupe, first-seen order, `all` mode never reports self); `chunk<T>(xs, n)` | Shared per-member grant logic (ticket "shared per-member grant logic with the single grant") as pure, unit-tested code (rule 6) | no |
| `src/lib/validate/points.ts` | Add `BulkGrantInput = { target: { kind: "ids"; memberIds: string[] } \| { kind: "all" }; amount; reason; requestId }` and `validateBulkGrantBody(body)`: exact keys `{memberIds, amount, reason, requestId}` or `{all, amount, reason, requestId}` (`all` must be `true`; both or neither → body); ids canonical UUIDs, counted before dedupe (0 → `bulk_empty`, > 1,000 → `bulk_too_many`), deduped; amount via the l.131 rule; reason via `pointsReason` (l.35). Result `{ok:false; status: 400 \| 422; code: "invalid_request" \| "bulk_empty" \| "bulk_too_many" \| "invalid_points" \| "invalid_reason"}` | Validator in `src/lib/validate/` (R1), same NFC reason rule as single grant | no |
| `src/server/points/ledger.ts` | Add `insertGrantLedgerRows(db, scope, {memberIds, amount, ref, reason, actor})` (source `grant`; `insert ... select from unnest($ids::uuid[]) ... on conflict (org_id, member_id, source, ref) do nothing returning id, member_id`) and `findLedgerRowsByRef(db, scope, memberIds, source, ref)` → `{id, member_id, actor}[]`; update the l.34-40 doc comment ("the one ledger writer" + this set-based sibling) | Set-based writes (1,000 members in a few statements, consults) | no |
| `src/server/audit/write.ts` | Add `writeAuditMany(db, scope, rows[])`: one `insert into audit_log ... select from unnest(...)` in the same subselect form as l.19-24; no-op on `[]` | One audit row per recipient (Ming 2026-12-17), set-based | no |
| `src/server/points/bulk-grants.ts` (new) | `bulkGrantPoints(pool, scope, ctx: {sub}, input: BulkGrantInput): Promise<{ok:true; value: BulkGrantReport} \| PointsOff \| grant_limit>` and `readBulkGrantPreview(db, scope, sub): Promise<{ok:true; value: BulkGrantPreview} \| PointsOff>` (see Approach) | The service | no |
| `src/server/points/grants.ts` | `grantPoints` (l.139-155): use `classifyGrantTarget` / `isGrantableMember` from the lib module, keeping every status/code unchanged (404, 422 `self_grant`, 409 `not_allowed`, 200 replay, 422 `member_not_assignable`). No other change | Ticket: single and bulk share the per-member rules | no |
| `src/app/api/points/grants/bulk/route.ts` (new) | `POST` and `GET`, both `withAuth(..., { tier: "user" })` with `if (ctx.tier !== "admin") return apiError(422, "not_allowed")` as the first line (comment as devices bulk l.12). POST: pool → `readJson(req, BULK_GRANT_BODY_MAX_BYTES)` (fail → 400 `invalid_request`) → `validateBulkGrantBody` → `bulkGrantPoints`; `grant_limit` body built like `grants/route.ts:33-37`. GET: pool → `readBulkGrantPreview`. `Cache-Control: no-store` | The endpoint | no |
| `src/lib/points/bulk-grant.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/validate/points.test.ts` | Add `validateBulkGrantBody` cases | R5 | no |
| `src/app/api/points/grants/bulk/route.test.ts` (new) | Route tests (mock `@/server/points/bulk-grants`, `@/server/db/pool`, fake auth as `points-routes.test.ts:30-47`) | R5, R7 | no |
| `src/server/points/bulk-grants.db.test.ts` (new) | DB integration tests | R5 | no |

No High path file is touched (`src/server/http/**` unchanged). No `src/lib/api/error.ts` change: `not_allowed`,
`bulk_empty`, `bulk_too_many`, `grant_limit`, `invalid_points`, `invalid_reason`, `points_off`, `invalid_request` all
exist (l.8-142).

## Data model / migration
None. Uses `points_ledger` (`source = 'grant'`, `ref = requestId`, existing unique key), `audit_log`, `notifications`,
`members`, `points_settings`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/points/grants/bulk` | `{ memberIds: uuid[] (1–1,000, dups removed), amount: int > 0, reason: string (1–200 NFC, one line), requestId: uuid }` or `{ all: true, amount, reason, requestId }` | 200 `{ granted: number, skipped: [{ id: uuid, code: "self_grant" \| "inactive" \| "not_found" \| "not_allowed" }] }` (`granted` = new rows + replays by the same caller) | 400 `invalid_request` (shape, both/neither selector, non-UUID, body > 128 KiB); 422 `bulk_empty`, `bulk_too_many`, `invalid_points`, `invalid_reason`, `not_allowed` (non-Admin), `grant_limit` `{limit: "per_grant", cap, remaining: null}`; 409 `points_off`; 503 `unavailable`; 401/403 only from the wrapper | Admin (incl. D86 super-admin) |
| GET | `/api/points/grants/bulk` | — | 200 `{ recipients: number, ownMemberId: uuid \| null }` — `recipients` = active members (status active, not left, no removal pending) other than the caller, i.e. what `all: true` would grant now; `ownMemberId` = the caller's member row in this org or null (super-admin without a row) | 422 `not_allowed`; 409 `points_off`; 503 | Admin (incl. D86 super-admin) |

GET on the bulk route was chosen over a field on `/api/points/limits`: limits is also read by Managers and every single
grant dialog, and would pay a members count it does not need.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/bulk-grant.test.ts › classifyGrantTarget` | missing → not_found; same sub → self_grant (even if also inactive or with a prior); prior by caller → replay; prior by other → not_allowed; deactivated / left / removal-pending → inactive; prior by caller on an inactive member → replay (single-grant order) |
| `src/lib/points/bulk-grant.test.ts › planBulkGrant ids mode` | each skip code with the input id; unknown/other-org ids → not_found; duplicates counted once; skipped in request order; replayed counted as granted, not inserted |
| `src/lib/points/bulk-grant.test.ts › planBulkGrant all mode` | caller never reported; empty set → `{toInsert: [], replayed: 0, skipped: []}`; prior by another actor → not_allowed |
| `src/lib/points/bulk-grant.test.ts › chunk` | 0, 1, 500, 501, 1,000 items with size 500 |
| `src/lib/validate/points.test.ts › validateBulkGrantBody` | ids: 1 and 1,000 ok; 0 → bulk_empty; 1,001 (incl. 1,001 with duplicates) → bulk_too_many; non-UUID / non-canonical → 400; dedupe keeps first-seen order; `all: true` ok; `all: false`, `all: "true"`, both selectors, neither → 400; extra key → 400; amount 0, -1, 1.5, 2^53 → invalid_points; string amount → 400; reason "", 201 code points, control char → invalid_reason; Vietnamese NFD reason ("Cảm ơn") stored NFC and trimmed; 200 code points ok |
| `src/app/api/points/grants/bulk/route.test.ts › every export goes through withAuth` | WITH_AUTH_MARK on POST and GET |
| `route.test.ts › Manager and User get 422 not_allowed on POST and GET; getPool and the service not called` | AC1, R7 |
| `route.test.ts › Admin and super-admin reach the service with ctx.sub and the validated input` | AC1, D86 |
| `route.test.ts › invalid JSON / wrong content type -> 400; 1,001 ids -> 422 bulk_too_many; bad reason -> 422 invalid_reason; service not called` | AC2, validation at the boundary |
| `route.test.ts › service results map to 200 report, 409 points_off, 422 grant_limit {limit, cap, remaining}` | AC1, AC2 |
| `route.test.ts › GET returns {recipients, ownMemberId}; points_off -> 409` | AC7 |
| `src/server/points/bulk-grants.db.test.ts › 3 recipients: one ledger, audit and notification row each, in one transaction` | AC5 (ledger `source='grant'`, `ref=requestId`, `actor=caller`, reason NFC; audit `points.grant`, entity `points_ledger`, meta `{memberId, amount, bulkRequestId}`, no reason; notification `points_granted`, payload `{amount, excerpt: reason}`) |
| `bulk-grants.db.test.ts › a failure at pg_notify rolls back ledger, audit and notification rows` | AC5 (failing pool wrapper as `missions-api.db.test.ts:691-702`) |
| `bulk-grants.db.test.ts › memberIds: skip codes for self, deactivated, left, removal-pending, unknown and other-org ids; the rest granted; other org untouched` | AC3, AC6 |
| `bulk-grants.db.test.ts › all: every active member except the caller (an Admin-tier and a Manager-tier member included); deactivated, left, removal-pending, other-org members and a pending invitation get nothing` | AC4, AC3 (pending invitation = `invitations` row, init.sql:190) |
| `bulk-grants.db.test.ts › all with a super-admin caller (no member row) grants everyone and notifies them` | AC4, D86 |
| `bulk-grants.db.test.ts › all in an org whose only active member is the caller -> 200 granted 0, skipped []` | settled default |
| `bulk-grants.db.test.ts › re-send: same report, 0 new rows; partial replay writes only new members` | AC5 |
| `bulk-grants.db.test.ts › same request id by another Admin -> those members skipped not_allowed, nothing written for them` | settled default, D168 |
| `bulk-grants.db.test.ts › amount above adminGrantCap -> 422 grant_limit per_grant, nothing written; points off -> 409, nothing written` | AC1, AC2 |
| `bulk-grants.db.test.ts › all with 1,000 members -> granted 1000, 1000 rows in each table` | AC8 (members inserted in one `insert ... select generate_series` statement; the test pool keeps the 5 s statement timeout; log the elapsed ms into impl-log) |
| `bulk-grants.db.test.ts › readBulkGrantPreview: recipients excludes caller, inactive and other-org; ownMemberId = caller row / null` | AC7 |
| `src/server/points/grants.db.test.ts` (unchanged, must stay green) | Single-grant behaviour unchanged after using the shared classifier |

## Approach
1. **Lib (pure, rule 6).** Write `src/lib/points/bulk-grant.ts` and its tests first. `classifyGrantTarget` encodes the
   single-grant order (grants.ts l.140-155) so both paths decide identically.
2. **Validator.** `validateBulkGrantBody` in `src/lib/validate/points.ts`, reusing `isRecord`, `hasExactKeys`,
   `pointsReason`, `isCanonicalUuid`, and the DEV-14 counting rule (`device-bulk.ts:41-52`: count before dedupe).
3. **DB helpers.** `insertGrantLedgerRows` / `findLedgerRowsByRef` in `ledger.ts`, `writeAuditMany` in
   `audit/write.ts`; every statement through `orgQuery` with `org_id = $1` (R6).
4. **Service `bulkGrantPoints`** — one `withTx`, every refusal before the first write (R7):
   1. `lockGrantor(c, scope, ctx.sub)` once (grants.ts:49).
   2. `readPointsSettings`; off → `POINTS_OFF` (409).
   3. `checkGrantLimit({tier: "admin", amount, settings, usedThisWeek: 0})`; refused → 422 `grant_limit` (whole
      request, nothing written).
   4. Resolve members in one query: ids mode `select id, sub, status, left_org_at, removal_requested_at from members
      where org_id = $1 and id = any($2::uuid[]) order by id for key share`; all mode the same columns `where org_id =
      $1 and status = 'active' and left_org_at is null and removal_requested_at is null and sub <> $2::uuid order by
      id for key share`.
   5. Priors: `findLedgerRowsByRef(c, scope, candidateIds, "grant", requestId)` (chunked by 500).
   6. `planBulkGrant` → `toInsert`, `replayed`, `skipped`.
   7. For each chunk of `toInsert` (500): `insertGrantLedgerRows`; members missing from `returning` (a concurrent
      request by another Admin with the same id; same-caller races are serialised by the lock) are looked up again with
      `findLedgerRowsByRef` → same actor counts as replayed, other actor → `not_allowed` skip; a member neither returned
      nor found throws (never read 0 rows as a replay, ledger.ts:38-39). Then `writeAuditMany` (action `points.grant`,
      entity `points_ledger`, entityId = ledger id, meta `{memberId, amount, bulkRequestId: requestId}`, no reason per
      SYS-03), then one `writeNotifications(c, scope, ctx.sub, events)` with `pointsGranted(memberId, ledgerId, amount,
      reason)` for the inserted rows only.
   8. Return `{granted: inserted + replayed, skipped}` (200).
   With 1,000 members this is about 1 + 1 + 1 + 2 + (2 × 3 per chunk + notification cleanup/notify) statements, each a
   set operation well under the 5 s per-statement timeout; no `set local statement_timeout`.
5. **Preview `readBulkGrantPreview`.** `readPointsSettings` (off → 409), then one query: `select count(*) filter
   (where status = 'active' and left_org_at is null and removal_requested_at is null and sub <> $2::uuid)::int as
   recipients, (array_agg(id) filter (where sub = $2::uuid))[1] as own_member_id from members where org_id = $1`. Own
   member is matched by `sub` (not `myMemberId`, which returns null for any super-admin access), the same rule as the
   self skip.
6. **Single grant.** Replace the inline checks in `grantPoints` l.140-155 with `classifyGrantTarget`, mapping kinds to
   the existing results; `findLedgerRowByKey` still runs once the member exists. Existing grants DB tests unchanged.
7. **Route.** As in Files; the tier check is the first statement (R7: the 422 happens before any read or write; the
   wrapper remains the only 401/403 source). R1: the route imports only `@/lib/*` and `@/server/*`.
8. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, local `pnpm test:db` with the
   points DB tests (command above), `pnpm build`.

Rules: R1 (lib pure, route the only server entry), R5 (tests above), R6 (all SQL via `orgQuery`, recipients resolved in
the token org, caller identity from `ctx.sub`), R7 (role 422 before side effects; domain 409/422), R2 n/a (no schema
change), R3 n/a, R4 (only the listed files).

## Specialist input used
- api-platform-engineer: adopted refusal order (role, points off, validation, cap), one-query recipient resolution,
  dedupe, prefetch of priors + set insert + re-lookup on race, audit action `points.grant` with meta without reason,
  `{granted, skipped:[{id, code}]}` shape (mission bulk / DEV-14), super-admin without member row test, forced-failure
  rollback test. Its open Q1 answered: spec 422 `not_allowed` via the devices-bulk pattern (D178 allows it where a lower
  tier is let in); Q2: 200 `granted: 0` (settled); Q3: yes, `ref` = requestId = audit `bulkRequestId`, re-send writes
  no audit; Q4: partial replay allowed; Q5: SIM-231 landed `pointsGranted(memberId, ledgerId, amount, reason?)`.
  Rejected: "Validator before points-off" ordering is kept in the route (validation 4xx before the DB read), which does
  not change any outcome. "Add to API docs/route index": the repo has none.
- database-optimizer: adopted `order by id for key share`, explicit conflict target `(org_id, member_id, source, ref)`,
  set-based audit insert, notifications written last and only for inserted rows, chunks of ≤ 500, no global or local
  timeout change, 1,000-member DB test. Its open Q1 (cap `all`?) settled: uncapped (OQ-293). Q4: per-member
  `not_allowed` (settled).
- Not adopted: calling a per-member `grantOneLocked` in a loop (both consults: ~5 queries per member). The ticket's
  `grantOneLocked` extraction becomes the pure `classifyGrantTarget` shared by both paths plus set-based writers.

## Assumptions
- Stacked on SIM-231 (implemented in this tree): the bulk path reuses SIM-231's
  `pointsGranted(memberId, ledgerId, amount, reason?)` (`src/lib/notifications/build.ts:159-172`, payload
  `{amount, excerpt}`) and its NTF-01 text, so no new notification kind or copy. If SIM-231 changes in review, rebase.
- Hotspot: `src/server/points/grants.ts` is also edited by SIM-231 (l.190); SIM-233 (UI) depends on this API's
  contract (POST shape, GET `{recipients, ownMemberId}`). No other open ticket (SIM-226 lobby, GAME-044, SIM-225)
  touches these files.
- The cap is checked before member resolution, so a re-send after an Admin lowers the cap below the amount gets 422
  `grant_limit` instead of the replay report (the single grant replays first). Accepted as "refused as a whole".
- A replay is recognised by the D168 key only (member, `grant`, requestId) and caller; a re-send with another amount
  or reason still reports those members as granted, as the single grant does.
- With `all`, a member granted on the first send but deactivated before a re-send is no longer in the set and is not
  counted; nothing is written either way.
- Error statuses follow the single grant route: malformed body 400 `invalid_request` (DEV-14 uses 422 there; the
  points routes use 400). Success is 200 (DEV-14 / mission bulk), not 201.
- `readJson` limit raised to 128 KiB for this route only (1,000 UUIDs ≈ 39 KiB; DEV-14 uses the same cap).
- `writeNotifications` sends one `pg_notify` per recipient per chunk; acceptable for ≤ a few thousand recipients
  (signals are delivered on commit).

## Blocking questions
None

## Split proposal
None. Estimated ~400 lines of product code (lib ~90, validator ~45, ledger/audit helpers ~60, service ~150, route ~55,
single-grant refactor ~10) plus ~450 lines of tests. The slices are not useful alone (a validator without a writer, a
writer without a route), so one PR.
