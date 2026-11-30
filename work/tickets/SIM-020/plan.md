Status: READY

# Plan — SIM-020: Sync members from Identity (slice 1 of 2; remove-from-org is SIM-020.1)

## Scope summary
The ticket is too large for one implement/review cycle (see `## Split proposal`). This plan covers **slice 1: the
members sync**. Remove-from-org (the browser call to Identity plus the D34 release) moves to **SIM-020.1** and is only
outlined here.

Sources this slice implements:
- `docs/spec-v1.md` MEM-01, last item: "Once Identity offers the app-facing members endpoint, simap syncs the org's
  members from it so Managers can assign people who have not visited yet (D16, later ticket)."
- `docs/spec-v1.md` §2 (D16/D17): "simap syncs the org's member list from an app-facing Identity endpoint once
  org-admin-api ships it … an Identity display name becomes the default once the members endpoint or a token claim
  provides it."
- `work/decisions.md` D16: "(b) later — request an app-facing 'list org members' endpoint from org-admin-api and sync
  from it."
- `work/decisions.md` D17: "Display name: filled by the member on first visit (default: email local part), editable by
  Managers; an Identity display name becomes the default when available."
- `work/decisions.md` D34: "Members are never deleted in simap" (so a person missing from the read is marked, never
  deleted).
- Ticket scope bullets 1 and 3: "Server-to-server sync from the app-facing members endpoint (app credential, secret in
  env only)" and "Mark members who left the org".
- Ticket Notes / answers from Ming (2026-11-30): the read is `GET /api/v1/apps/simap/orgs/{org_id}/members`, key in env
  `MMLABS_ORG_MEMBERS_CREDENTIAL` (server only), `limit` ≤ 100 / `offset`, `display_name` may be null, "`updated_since`
  misses removals, so a full read at least daily"; the key is the deployment-repo secret
  `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL` and "SIM-020 must make `deploy-simap.yml` write it to the host env file as
  `MMLABS_ORG_MEMBERS_CREDENTIAL` (like the `SIMAP_GOOGLE_*` secrets), name it in `.env.example` and add it to
  `docs/go-live.md` step 5".
- Upstream contract: `docs/requests/org-admin-api-org-members.md` → "Answer from org-admin-api (2026-11-30)" →
  "Runtime key" and "Members read (USR-29)" (fields, `Page[T]` ordered by `user_id`, "`email` and `display_name` are
  always null for disabled users", rate limits, error codes 401 / 403 `app_credential_mismatch|app_credential_scope|app_disabled`
  / 404 `org_access_denied` / 422 `org_not_supported|validation_error` / 429 `rate_limited`).

Ticket acceptance criteria covered here: **AC1** (members appear before first visit after a sync) and **AC3** (the app
credential never reaches the browser or logs). **AC2** (remove releases seats/devices; access lost at token expiry) is
SIM-020.1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Members appear in simap before their first visit after a sync (AC1). | `src/server/identity/sync.db.test.ts` › "creates members for upstream active users with no row; they are listed by listMembers and getOrCreateMember returns the same row (needsProfile true)"; route test `src/app/api/members/sync/route.test.ts` › "Manager POST runs a sync and returns counts". |
| 2 | Members missing from a complete upstream read are marked "left the org" (`left_org_at`), never deleted; reappearing clears it; seats/devices are untouched (ticket scope "Mark members who left the org"; D34). | `sync.db.test.ts` › "marks absent members left, keeps their seats and devices", "a returning member has left_org_at cleared"; `sync-diff.test.ts` cases `leave` / `returned`. |
| 3 | A failed, partial, over-cap or rate-limited read changes no member row. | `sync.db.test.ts` › "upstream failure on page 2 leaves members unchanged and records last_result"; `org-members.test.ts` paging cases. |
| 4 | Display names follow D17: Identity name (normalized) or email local part for new rows; never overwrite a confirmed or Manager-edited name. | `sync-diff.test.ts` name cases (incl. Vietnamese diacritics NFC). |
| 5 | The app credential never reaches the browser, a response body, an error message, a log entry or audit meta (AC3). | `org-members.test.ts` › "canary credential never appears in thrown errors or log entries"; `route.test.ts` › "canary credential never appears in any response body or log"; `config.test.ts` › "loadOrgMembersCredential never prints the value"; static: `MMLABS_ORG_MEMBERS_CREDENTIAL` read only in `src/server/identity/config.ts` (grep), no `NEXT_PUBLIC_` variant; `pnpm build` then `grep -r mmak_ .next/static` finds nothing. |
| 6 | Feature off when the variable is unset: GET says `enabled: false`, POST answers 409 `sync_disabled`, the UI hides the control. | `route.test.ts` › "unset credential"; `MembersView.test.tsx` › "sync control hidden when disabled or for a User". |
| 7 | Sync is Manager+ only, org-scoped from the token (R6), and no sync response is 401/403 except from `withAuth` (R7). | `route.test.ts` › "User gets 403 from withAuth before any fetch", "upstream 401/403/404 map to 502/409, never 401/403"; `sync.db.test.ts` › "two orgs: sync of A never touches B". |
| 8 | One sync at a time per org; a second concurrent call answers 409 `sync_in_progress`; `auto` skips when the last success is < 24 h old, `now` skips when < 60 s old. | `sync.db.test.ts` › "lease: second claim refused while running, allowed after expiry"; `route.test.ts` › "auto skip / now cooldown". |
| 9 | Deploy writes `MMLABS_ORG_MEMBERS_CREDENTIAL` from `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL`: unset = line absent; malformed = run fails naming only the secret; value never printed. | `pnpm test scripts/deploy-envfile.test.ts` (new cases + updated static check). |
| 10 | Schema: `members.left_org_at`, `org_member_sync` exist with their constraints. | `pnpm schema:check` block 15 (reviewer runs against the local compose DB); `pnpm test:db`. |
| 11 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI. |

## Ming verification after merge
- Copy `deploy/deployment-repo/.github/workflows/deploy-simap.yml` (and the README paragraph) into the deployment repo
  (agents never touch the deployment repo), release simap, then rerun `deploy-simap` with `workflow_dispatch` from
  `main` so the host env file gains `MMLABS_ORG_MEMBERS_CREDENTIAL`.
- Production: as a Manager, open Members → the page runs an automatic sync on first open (or press "Sync from
  Identity"); people who hold a simap org role but never opened simap appear in the list and in the seat-assign picker.
  "Last synced" shows the time.
- Production log check: the app logs show `member_sync` entries with result/status codes only; no `mmak_` string, no
  email.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261130120000_member_sync.sql` | New: `members.left_org_at`, table `org_member_sync` (see Data model). | Left-org marker and sync state/lease (R2, expand-only). | **Yes** (DB migrations) |
| `scripts/schema-check.mjs` | Add block 15 after block 14 (~line 1184-1275) and the "later run applies" check near line 178. | Schema check covers the new objects. | No |
| `src/lib/validate/org-members.ts` | New pure validator `parseOrgMembersPage(json, limit)` → `{ items: UpstreamMember[] }` or `null`. | Upstream data is untrusted (Domain focus: input validation at the boundary). | No |
| `src/lib/validate/org-members.test.ts` | New unit tests. | R5. | No |
| `src/lib/members/sync-diff.ts` | New pure `diffMembers(upstream, local)` → `{ create, update, leave, returned }`. | Ticket test plan "Unit: sync diff". | No |
| `src/lib/members/sync-diff.test.ts` | New unit tests. | R5. | No |
| `src/lib/members/types.ts` | Add `leftOrgAt: string \| null` to `MemberDto` (line ~39-46); add `MemberSyncState`, `MemberSyncResponse`, `MemberSyncCounts`. | DTO for list/UI and the new route. | No |
| `src/lib/api/error.ts` | Append codes `sync_disabled`, `sync_in_progress`, `identity_unavailable`, `identity_org_unavailable`, `rate_limited` to `API_ERROR_CODES` (line 1-70). | One error shape; new domain refusals (R7). | No |
| `src/server/identity/config.ts` | Add `loadOrgMembersCredential(env)`: unset/empty → `null`; format `^mmak_[0-9a-f]{16}_[A-Za-z0-9_-]{43}$` else throw `IdentityConfigError("MMLABS_ORG_MEMBERS_CREDENTIAL is invalid")`. Same pattern as `loadSuperAdminRole` (line 41-49). | R3: the only place the variable is read. | **Yes** (`**/config.*`, `src/server/identity/**`) |
| `src/server/identity/config.test.ts` | Tests for the loader. | R5. | **Yes** (`src/server/identity/**`) |
| `src/server/identity/org-members.ts` | New (`import "server-only"`): `readAllOrgMembers({ issuer, credential, orgId, fetchFn, log, now })` → `{ ok: true, members } \| { ok: false, kind, retryAfterS? }`. Paging, timeouts, error mapping, safe logging. | Server-to-server read (ticket scope 1). | **Yes** (`src/server/identity/**`) |
| `src/server/identity/org-members.test.ts` | New unit tests with a fake `fetch`. | R5, AC3. | **Yes** |
| `src/server/identity/sync.ts` | New (`import "server-only"`): `getSyncState`, `runMemberSync(db, scope, actorSub, mode, deps)` — lease claim, upstream read, one-transaction apply, audit, state write. | Orchestration and DB apply (ticket "Files: `src/server/identity/sync*`"). | **Yes** |
| `src/server/identity/sync.db.test.ts` | New DB integration tests (`pnpm test:db`). | R5. | **Yes** |
| `src/server/members/manage.ts` | `memberSelect` (line 121-136): add `m.left_org_at`; `MemberRow`/`toDto` (line 67-115): map `leftOrgAt` (ISO or null). No other change. | List/detail show "left the org". | No |
| `src/app/api/members/sync/route.ts` | New `GET` and `POST`, `withAuth(..., { tier: "manager" })`. | Trigger and state for the UI. | No |
| `src/app/api/members/sync/route.test.ts` | New route tests (mocked deps, as `src/app/api/members/route.test.ts`). | R5, R7. | No |
| `src/ui/members/members-api.ts` | Add `syncState()` (GET) and `sync(mode)` (POST) to `createMembersApi` (line 57-102). | UI calls through `apiFetch`. | No |
| `src/ui/members/members-api.test.ts` | Cases for the two calls. | R5. | No |
| `src/ui/members/useMemberSync.ts` | New hook: loads state when `canManage`; if `enabled` runs `sync("auto")` once per page mount; exposes `runNow()`; calls `onSynced` (list reload) when `ran` and counts changed. | Lazy daily refresh + manual button. | No |
| `src/ui/members/member-sync-state.ts` (+ `.test.ts`) | Pure helpers: `syncLabel(state, now)` and error-code → copy key mapping. | Keep UI logic testable. | No |
| `src/ui/members/MembersPage.tsx` | Wire `useMemberSync(api, canManage, members.reload)`; pass props to `MembersView`. | UI. | No |
| `src/ui/members/MembersView.tsx` | Sync control (button + "Last synced …" + error line) for `canManage && enabled`; "Left the org" pill next to the status pill (line ~160-170) when `leftOrgAt`. | UI. | No |
| `src/ui/members/MembersView.test.tsx` | Cases for the control and the pill. | R5. | No |
| `src/ui/copy/members.ts` | Sync button, running, last synced, "Left the org" label, result summary. | D36. | No |
| `src/ui/copy/api.ts` | English copy for the five new codes. | D36; copy test requires every code. | No |
| `.env.example` | Add `MMLABS_ORG_MEMBERS_CREDENTIAL=` with comment "server only; deployment secret SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL; format mmak_<key_id>_<secret>; unset = member sync off". | R3, ticket note. | **Yes** (`.env.example`) |
| `deploy/deployment-repo/.github/workflows/deploy-simap.yml` | `envfile` step (line 85-140): env `MMLABS_ORG_MEMBERS_CREDENTIAL: ${{ secrets.SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL }}`; if set and not matching the regex → `::error::` naming only `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL`, exit 1 before the temp file; if set, `printf 'MMLABS_ORG_MEMBERS_CREDENTIAL=%s\n'` after the Drive block, before `chmod`. Update header comments (lines 7-9, 19-23). | Ticket note (Ming 2026-11-30). | **Yes** (`deploy/**`) |
| `deploy/deployment-repo/README.md` | One paragraph after the Drive paragraph (line 31-37). | Ops doc. | **Yes** (`deploy/**`) |
| `scripts/deploy-envfile.test.ts` | New cases; static check at line 211 allows the fifth secret. | R5. | No |
| `docs/go-live.md` | Step 5 (line 60-66): the deployment repo also has `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL` (optional; unset = sync off); rotation note (issue second key → update secret → deploy → revoke old `key_id`). Refs add M-42. | Ticket note. | No |
| `README.md` | Dev note: a production key does not work against a local org-admin-api; issue a local key; unset = sync off. | Contract "Local dev". | No |

Not touched: `src/proxy.ts`, `src/lib/security/headers.ts`, `src/server/http/**` (incl. `with-auth.ts`),
`src/server/members/gate.ts`, `src/server/members/members.ts`, `src/ui/auth/identityClient.ts`.

## Data model / migration
`db/migrations/20261130120000_member_sync.sql` (forward-only, expand-only; the previous image never reads either object):

```sql
-- SIM-020: member sync from Identity (D16 (b), D34). Expand-only.
-- left_org_at: set when a complete members read no longer lists the member (no simap org role in the org);
-- cleared when they reappear. Display marker only; never deletes (D34), never releases seats.
alter table members add column left_org_at timestamptz null;

-- One row per org: sync lease (single flight) and last result. Codes and counts only; no emails, no credential.
create table org_member_sync (
  org_id uuid primary key,
  running_until timestamptz null,
  last_attempt_at timestamptz null,
  last_success_at timestamptz null,
  last_result text null,
  last_counts jsonb null,
  updated_at timestamptz not null default now(),
  constraint org_member_sync_result_check check (last_result is null or last_result in
    ('ok', 'identity_unavailable', 'identity_org_unavailable', 'rate_limited'))
);
```
- `alter table … add column … null` takes no table rewrite. No new index: lookups use `members_org_sub_key`
  `(org_id, sub)` and the `org_member_sync` primary key.
- R6: `org_member_sync.org_id` is the key; every query uses `orgQuery` with `org_id = $1`.
- Downgrade: none (forward-only, D3). A later contract migration may drop them; nothing reads them in the old image.
- `pnpm schema:check` block 15: column exists and is nullable; table and check constraint exist; a bad `last_result`
  is refused with `23514 org_member_sync_result_check`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/members/sync` | — | 200 `{ enabled: boolean, lastSuccessAt: string\|null, lastAttemptAt: string\|null, lastResult: "ok"\|"identity_unavailable"\|"identity_org_unavailable"\|"rate_limited"\|null, counts: { created, updated, left, returned, total } \| null }`, `Cache-Control: no-store` | auth codes from `withAuth` only; 503 `unavailable` (no DB, or credential set but malformed) | Manager+ |
| POST | `/api/members/sync` | `{ "mode": "auto" \| "now" }` (strict; anything else 400 `invalid_request`) | 200 `{ ran: boolean, state: <GET body> }`. `ran: false` when `auto` and last success < 24 h, or `now` and last success < 60 s. | 400 `invalid_request`; 409 `sync_disabled` (variable unset); 409 `sync_in_progress` (lease held); 502 `identity_unavailable` (upstream 401, 403 `app_credential_*`/`app_disabled`, 422, 5xx, timeout, bad shape, page cap); 409 `identity_org_unavailable` (upstream 404 `org_access_denied`); 429 `rate_limited` with `Retry-After` (upstream 429, clamped 1-300 s, default 60); 503 `unavailable` (no DB / malformed credential); auth codes from `withAuth` only | Manager+ |
| GET | `/api/members`, `/api/members/[id]` | unchanged | `MemberDto` gains `leftOrgAt: string \| null` | unchanged | unchanged |

Upstream call (server only): `GET ${issuer}/api/v1/apps/simap/orgs/${orgId}/members?limit=100&offset=${n}`,
`Authorization: Bearer <credential>`, `Accept: application/json`, `cache: "no-store"`, `redirect: "error"`,
`AbortSignal.timeout(10_000)` per page, overall deadline 60 s, at most 50 pages (5 000 members), sequential, no retry.
`issuer` from `loadIdentityConfig(process.env)`; `orgId` from `ctx.scope.orgId` (validated canonical UUID), never
from the request.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/members/sync-diff.test.ts` › "upstream active user with no row → create with Identity name" | AC1 |
| › "… with null / invalid / 81-char display_name → create with defaultDisplayName(email)" | D17, null fields |
| › "upstream disabled user with no row → skipped (no email)" | contract: disabled = null email |
| › "existing unconfirmed member whose name is the email default → name updated to Identity name" | D17 |
| › "existing confirmed member (profile_confirmed_at set) → name never changed" | D17 |
| › "existing unconfirmed member with a Manager-edited name (≠ default) → name kept" | D17 "editable by Managers" |
| › "email changed upstream → email updated; null upstream email → email kept" | data |
| › "local member absent from upstream, not yet left → leave; already left → nothing" | ticket scope 3, idempotent |
| › "left member present upstream (active or disabled) → returned" | reappearance |
| › "disabled upstream existing member → no field change, not left" | disabled ≠ left |
| › "same input twice → second diff empty" | idempotency |
| › "Vietnamese name in NFD from upstream equals NFC local → no update" (e.g. `Nguyễn Thị Hạnh`) | Domain focus: diacritics |
| › "empty upstream list → every non-left local member leaves" (documents behaviour; the read never yields this, 404 instead) | edge |
| `src/lib/validate/org-members.test.ts` › "valid page parsed; extra fields ignored" | boundary validation |
| › "rejects non-object, missing items, non-UUID user_id, status not active/disabled, duplicate user_id in a page, active user with null/empty/>254/no-@ email, items.length > limit" | boundary validation |
| › "user_id lower-cased; display_name normalized with normalizeDisplayName, invalid → null" | normalization |
| `src/server/identity/config.test.ts` › "loadOrgMembersCredential: unset/empty → null; valid → value; malformed (prefix, key_id length/hex, secret length/charset, whitespace) → throws; message never contains the value" | AC3, R3 |
| `src/server/identity/org-members.test.ts` › "builds `${issuer}/api/v1/apps/simap/orgs/<org>/members?limit=100&offset=0`, Bearer header, redirect error, no-store" | contract |
| › "pages until a short page (100, 100, 37 → 3 calls, 237 members); exact multiple (100, 0) ends" | pagination bounds |
| › "page cap: 51st page never fetched → { ok:false, kind:'identity_unavailable' }" | pagination bounds |
| › "duplicate user_id across pages → identity_unavailable" | consistency |
| › "401 / 403 app_credential_mismatch / 403 app_disabled / 422 / 500 / timeout / invalid JSON → identity_unavailable" | error mapping |
| › "404 org_access_denied → identity_org_unavailable; 429 Retry-After 30 → rate_limited 30; missing/absurd Retry-After → 60 / clamped" | error mapping |
| › "orgId not a canonical UUID → identity_unavailable without any fetch" | URL safety |
| › "canary credential never appears in thrown errors or log entries; logs carry only event, status, upstream code, pages, durationMs" | AC3 |
| `src/server/identity/sync.db.test.ts` › "creates members for upstream active users with no row; they are listed by listMembers and getOrCreateMember returns the same row (needsProfile true)" | AC1 |
| › "one member.create (source sync) per created row, member.update (fields only, source sync) per updated row, member.left_org / member.returned_to_org per change, one member.sync summary with counts; no email in any meta" | audit, PII |
| › "marks absent members left, keeps their seats and devices" | ticket scope 3, D34 |
| › "a returning member has left_org_at cleared" | reappearance |
| › "upstream failure on page 2 leaves members unchanged and records last_result, last_attempt_at; lease released" | no partial apply |
| › "first-visit race: a row inserted by ensure() between read and apply → no duplicate, no error" | concurrency |
| › "lease: second claim refused while running, allowed after running_until passes" | single flight |
| › "auto skips when last success < 24 h; now skips when < 60 s" | trigger policy |
| › "two orgs: sync of A never touches B's members or sync row" | R6 |
| › "running the same sync twice: second run changes nothing and writes only the member.sync summary" | idempotency |
| `src/app/api/members/sync/route.test.ts` › "exports are wrapped by withAuth with tier manager" | R1/R7 |
| › "User gets 403 from withAuth before any fetch" | R7 |
| › "Manager POST runs a sync and returns counts" | AC1 |
| › "unset credential: GET enabled false, POST 409 sync_disabled, no fetch" | feature off |
| › "malformed credential: 503 unavailable, logged once without the value" | R3 |
| › "upstream 401/403/404 map to 502/409, never 401/403" | R7 |
| › "upstream 429 → 429 rate_limited with Retry-After" | rate limit |
| › "invalid body / unknown mode → 400 invalid_request" | validation |
| › "canary credential never appears in any response body or log" | AC3 |
| `src/ui/members/members-api.test.ts` › "syncState / sync('auto') parse bodies; error codes passed through" | UI API |
| `src/ui/members/member-sync-state.test.ts` › "syncLabel: never synced / minutes ago / date in UTC+7; error code → copy key" | UTC vs UTC+7 |
| `src/ui/members/MembersView.test.tsx` › "sync control shown for Manager when enabled; hidden when disabled or for a User"; "Left the org pill when leftOrgAt is set" | UI |
| `scripts/deploy-envfile.test.ts` › "org members secret unset: no MMLABS_ORG_MEMBERS_CREDENTIAL line"; "set and valid: line written after Drive lines, mode 600, value never printed"; "malformed: exit 1, names only SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL, old file unchanged"; static check updated to the five allowed secrets | deploy |
| `scripts/schema-check.mjs` block 15 | migration |

## Approach
1. **Migration** (R2): write the SQL above; add `schema-check.mjs` block 15. Run `pnpm migrate` + `pnpm schema:check`
   on the compose DB.
2. **Pure lib** (R1 lib layer):
   - `src/lib/validate/org-members.ts`: `UpstreamMember = { sub, email: string|null, displayName: string|null, status: "active"|"disabled" }`.
     Reject the whole page on any structural fault (listed in tests). Use `isCanonicalUuid` after lower-casing and
     `normalizeDisplayName` (`src/lib/validate/member.ts` line 22).
   - `src/lib/members/sync-diff.ts`: input upstream list + local rows `{ id, sub, email, displayName, profileConfirmed, leftOrgAt }`.
     Name rule: for a new row `displayName ?? defaultDisplayName(email)`; for an existing row update the name only
     when `!profileConfirmed && local.displayName === defaultDisplayName(local.email)` and the target differs
     (target = upstream name ?? `defaultDisplayName(targetEmail)`). Compare after NFC.
3. **Credential** (R3): `loadOrgMembersCredential` in `src/server/identity/config.ts`, read at call time from
   `process.env` in the route, never at import, never `NEXT_PUBLIC_`, never in `next.config`.
4. **Upstream client** `src/server/identity/org-members.ts`: injected `fetchFn` and `log`. Never log the request,
   headers, URL with query, or the credential; log `{ event: "member_sync_upstream", status, upstreamCode, pages, durationMs }`.
   Upstream error code read from `{error:{code}}` only for logging/mapping, and only if it matches `^[a-z_]{1,64}$`.
   Thrown/returned errors are plain kinds, never wrapping the original `Error` (which could carry the URL).
5. **Sync orchestration** `src/server/identity/sync.ts`:
   - Claim the lease in one statement: `insert into org_member_sync (org_id, running_until) … on conflict (org_id) do update set running_until = now() + interval '2 minutes' where org_member_sync.running_until is null or org_member_sync.running_until < now() returning last_success_at` (via `orgQuery`'s subselect form like `writeAudit`). No row → `sync_in_progress`. Check the `auto`/`now` freshness on the claimed row; skip → release lease, `ran: false`.
   - Read all pages **outside** any transaction. On failure: `update org_member_sync set running_until = null, last_attempt_at = now(), last_result = $code` and return the refusal. Members untouched.
   - On success, one `withTx`: `select id, sub, email, display_name, profile_confirmed_at, left_org_at from members where org_id = $1 for update`; `diffMembers`; inserts with `unnest` arrays and `on conflict (org_id, sub) do nothing returning id, sub` (same pattern as `ensure()` in `src/server/members/members.ts` line 56-64; `profile_confirmed_at` stays null so D17's first-visit prompt still runs); updates; `left_org_at = now()` for `leave`; `left_org_at = null` for `returned`; audit rows (actor = caller sub; meta: `source: "sync"`, field names, counts only); state row `running_until = null, last_attempt_at = last_success_at = now(), last_result = 'ok', last_counts`.
   - No seat/device/request changes for leavers (D34: release is a Manager/Admin decision through the existing deactivate dialog).
6. **Route** `src/app/api/members/sync/route.ts`: `withAuth` first (R7), then config, body validation, `getPool()`,
   `runMemberSync`. Map kinds → codes per API contract. For 429, build `apiError(429, "rate_limited")` and set
   `Retry-After` on its headers in the route (no change to `src/server/http/respond.ts`). `Cache-Control: no-store`.
7. **Members DTO**: add `leftOrgAt` in `manage.ts` select/map; fix test fixtures that build `MemberDto`.
8. **UI**: `members-api` calls, `useMemberSync`, control + pill in `MembersView`, copy in `src/ui/copy/members.ts` and
   `src/ui/copy/api.ts` (D36). Auto run once per Members page mount for Manager+ when enabled; the server decides
   staleness. After `ran: true`, reload the list.
9. **Deploy + docs**: workflow `envfile` step, its README, `scripts/deploy-envfile.test.ts`, `.env.example`,
   `docs/go-live.md` step 5, README dev note.
10. Run all Checks; `pnpm test:db` and `pnpm schema:check` locally against compose Postgres.

Rules: R1 (lib pure; server files start with `import "server-only"`; only `src/app/api/members/sync/route.ts` imports
`src/server/identity/sync.ts`; `pnpm check:layers`); R2 (expand-only migration); R3 (env-only credential, name in
`.env.example`, no value anywhere, canary tests); R6 (org from `ctx.scope`, every query via `orgQuery`); R7 (upstream
401/403/404 never forwarded; 429/409/502 are domain/transport codes); R4 (remove flow deferred to SIM-020.1); R5 (tests above).

## Specialist input used
From `consult-api-platform-engineer.md`:
- Adopted: full read only, no `updated_since` (§1); paging 100 with page cap and short-page end, sequential, 10 s
  timeout, `redirect: "error"` (§1, §5); apply only after a complete read, one transaction (§1 Security); pure diff in
  `src/lib` + lib validator (§1 Mapping); `left_org_at` column instead of a third status (§1 State); no auto-release on
  sync (§1, Risks); disabled upstream users not created (§1); name overwrite only when unconfirmed (§1, Q5 — tightened,
  see A3); audit with codes/counts and `source: "sync"` (§1 Idempotency); Manager+ trigger and on-demand + lazy daily
  refresh, no cron (§1 Trigger, Q1); credential loader pattern, format regex, canary tests (§5); deploy wiring and
  regex validation independent of the Drive block (§6); error mapping table (§2) with names adjusted below.
- Adjusted: single flight via a lease row in `org_member_sync` (`running_until`) instead of an advisory xact lock,
  because the upstream read must run outside a transaction. `sync_unavailable` 503 → `sync_disabled` 409, because 503
  carries `Retry-After: 5` (transient) and "unset" is permanent. `org_not_synced` → `identity_org_unavailable` (clearer
  cause). 429 is passed through once with `Retry-After`; no server-side retry (keeps the request short).
- Rejected: making `withAuth`/the member gate refuse members with `left_org_at` (consult §3 Token lag). Identity
  already refuses a new org token at once after removal, and AC2 accepts loss of access "at token expiry". A local
  deny keyed on a sync timestamp would lock out a re-invited person until the next sync, and it would need High-path
  edits to `with-auth.ts`/`verify.ts`. Members removed through simap (SIM-020.1) are deactivated by the release step,
  which already denies immediately.
- Rejected for this slice: a mass-"left" threshold guard (Risks §1). A complete read is required before marking, an
  empty org answers 404 (not an empty list), and "left" is display-only and reversible on the next sync.
- Deferred to SIM-020.1: §3 remove flow, §4 CSP check, `removal_requested_at`.
- Open questions resolved: Q1 → Manager+, lazy daily + button (A1); Q2 → `left_org_at`, keep seats (A2); Q3 → one
  dialog, SIM-020.1; Q4 → M-43 is done (`work/ming-todo.md` line 93: permission created and granted to `simap:admin`),
  so the simap Admin tier matches; Q5 → A3; Q6 → no CSP change needed: the browser Identity base is
  `https://api.mmlabs.online/api/v1` (`src/lib/identity/config.ts` line 3) whose origin equals the production issuer,
  and `connect-src` already carries it (`src/lib/security/headers.ts` line 38); verified again in SIM-020.1.

## Assumptions
For Ming (recommended defaults; none blocks the plan):
- **A1 Trigger**: Manager+ may sync (spec MEM-01 is Manager+). The Members page runs `auto` on open (skips if the last
  success is < 24 h old) and offers "Sync from Identity" (`now`, 60 s cooldown). No scheduled job/cron in v1; a
  host-cron job is a follow-up if Ming wants a sync even when nobody opens Members for days.
- **A2 Left the org**: a nullable `left_org_at` marker, shown as a "Left the org" pill. Seats and devices stay until a
  Manager uses the existing Deactivate (release) dialog. A left member is **not** blocked from assignment or access by
  simap in this slice (access ends upstream within the 12 h token lag). Blocking assignment of left members
  (`member_not_assignable` in `seats.ts:464`, `devices.ts:512`, `handoffs.ts:499`, `requests.ts:186`) is a follow-up.
- **A3 Display names (D17)**: Identity's name becomes the default for new rows and replaces the email-default name of
  members who never confirmed a name; a name the member confirmed or a Manager edited is never overwritten.
- **A4 Disabled accounts**: upstream `disabled` users count as present (not "left"); they are not created when
  unknown; existing rows are not changed. No "account disabled" marker in v1.
- **A5 Error codes**: `sync_disabled`, `sync_in_progress`, `identity_unavailable`, `identity_org_unavailable`,
  `rate_limited` (new simap codes, English copy).
- **A6 Size cap**: 50 pages (5 000 members per org); a larger org gets `identity_unavailable` and a log event.
- **A7 Credential format**: the secret part is base64url (`[A-Za-z0-9_-]{43}`); if the issued key does not match, the
  deploy run fails naming only the secret, and the regex is loosened in a follow-up.
- **A8 Deployment copy**: this PR changes the draft under `deploy/deployment-repo/`; Ming copies it to the deployment
  repo (Guardrails forbid agents touching it) and reruns `deploy-simap`.

Technical:
- Offset paging over a list ordered by `user_id` can skip a person if a membership changes during the read; that person
  is then marked left and returns on the next sync. Accepted (display-only marker).
- Upstream `Page[T]` field names other than `items` are not relied on; the read ends on a short page.
- `src/app/api/members/sync` is a static segment next to `[id]`; Next.js routes it before the dynamic one.
- Audit rows: one per created/updated/left/returned member; a first sync of a large org writes that many rows. Accepted
  (SYS-03 traceability).
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (`work/backlog.md`), so no expected rebase.
- High paths touched by this slice (plan-approval gate): `db/migrations/20261130120000_member_sync.sql`;
  `src/server/identity/config.ts`, `config.test.ts`, `org-members.ts`, `org-members.test.ts`, `sync.ts`,
  `sync.db.test.ts`; `.env.example`; `deploy/deployment-repo/.github/workflows/deploy-simap.yml`;
  `deploy/deployment-repo/README.md`. Not touched: `src/proxy.*`, `src/server/http/**`, `next.config.*`.

## Blocking questions
None.

## Split proposal
The full ticket (sync + remove-from-org with browser call, Admin routes, release ordering, retry state, upstream error
copy) is well over one cycle. Slice 1 alone is roughly 550 lines of production code plus tests, at the upper end; it
stays one slice because the UI part is thin (button, label, pill).

- **SIM-020 (this plan)**: members sync — migration (`left_org_at`, `org_member_sync`), credential, upstream read,
  diff/apply, `GET/POST /api/members/sync`, `leftOrgAt` in the DTO, Members page control and pill, deploy wiring and
  docs. Covers ticket AC1 and AC3.
- **SIM-020.1 (new ticket, Areas api, security, ui; Gate plan-approval; depends on SIM-020)**: remove from org (Admin),
  covering AC2. Outline from the consult §3: (1) `GET /api/members/[id]/deactivation-impact` + confirm dialog;
  (2) new Admin route `POST /api/members/[id]/removal` = `deactivateMember(..., release: true)` + `removal_requested_at`
  (new expand migration), returns the member's `sub`; (3) browser `identityClient.removeMember({ accountId, orgId, userId })`
  → `POST {identity}/auth/orgs/{org}/members/{sub}/remove` (cookie mode, `X-MM-App: simap`), 204 or 404
  `member_not_found` = done; (4) `POST /api/members/[id]/removed` (Admin, idempotent) sets `left_org_at`; English copy
  for `org_remove_member_forbidden`, `org_access_denied`, `self_removal_forbidden`, `member_outranks_caller`,
  `org_member_remove_unavailable`, `origin_not_allowed`, `last_org_owner`, `rate_limited`, `session_invalid`;
  "removal pending" + Retry; CSP test that `connect-src` contains the Identity origin (no `src/proxy.ts` edit expected).
- Follow-ups (not tickets yet, for Ming): scheduled daily sync (host cron + its own secret); refuse assignment to
  members with `left_org_at`; show Identity pending invitations (USR-31); refresh names from the `name` claim (USR-32).
