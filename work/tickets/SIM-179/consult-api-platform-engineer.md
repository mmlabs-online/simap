# Consult — api-platform-engineer (SIM-179, 2026-12-09)

SIM-179 consult (API platform, read-only). Everything below is checked against the repo files named.

## Findings (existing conventions to copy)

- **Route wrapper**: every handler is `withAuth(handler, { tier })` from `src/server/http/with-auth.ts`. Tiers are `user`, `manager` and `admin`. `src/app/api/routes-guarded.test.ts` fails any `route.ts` method that is not wrapped, so new routes are covered automatically. withAuth already does the following before the handler runs:
  - It returns 401 or 403 (`forbidden`, `org_required`, `member_deactivated`) before any side effect. This satisfies R7.
  - It builds `ctx.scope` from the verified `org` claim.
  - The D86 grant is resolved by `accessFromToken` to tier admin with `ctx.access === "super_admin"`. So `tier: "admin"` includes the grant.
  - For super-admin non-GET requests it writes the `access.super_admin` audit row itself (503 if that fails). Do not duplicate it.
- **Member gate**: `src/server/members/gate.ts` treats a missing member row as `active`. A D86 caller therefore passes and reaches the handler, and close can be keyed by `sub` alone.
- **Handler skeleton** (copy `src/app/api/points/grants/route.ts` and `src/app/api/requests/[id]/approve/route.ts`):
  - `export const dynamic = "force-dynamic"`.
  - `getPool()`, and `apiError(503, "unavailable")` when there is no pool.
  - `readJson(req)` from `@/server/request/read-json`. On failure answer `apiError(400, "invalid_request")`.
  - A validator in `src/lib/validate/*` returning `{ok:false, field}`. Field `"body"` answers 400 `invalid_request`. A per-field failure answers 422 with a per-field code (see `src/app/api/org/settings/route.ts`: `invalid_season`, `invalid_effect`; and points grants: `invalid_points`, `invalid_reason`).
  - Path ids are checked with `isCanonicalUuid` (`@/lib/validate/uuid`). A bad id answers `apiError(404, "not_found")`.
  - Domain results are `{ok:false,status,code}` mapped through `apiError(r.status, r.code)`.
  - Success is `Response.json(x, { headers: { "Cache-Control": "no-store" } })`.
- **Idempotency by request id (D168)**: `src/server/points/grants.ts`. It runs in `withTx` (`@/server/db/tx`) and takes a `pg_advisory_xact_lock`. It looks up the prior row by key with `findLedgerRowByKey` and returns it with status 200 and no audit or notification write. A fresh insert returns 201. The request id is a UUID in the body, validated with exact keys (`hasExactKeys`) in `src/lib/validate/points.ts`. There is a replay by a different actor, which returns 409 `not_allowed`.
- **Audit**: `writeAudit(c, scope, {actorSub, action, entity, entityId, meta})` from `src/server/audit/write.ts`. Call it inside the same transaction. The `action` column is free text, with no check constraint or registry in the migrations. There is one occurrence of `points.grant`, and it is in the server code only.
- **Pagination**: only `/api/audit` is a paginated list. It uses `parseAuditQuery` (`src/lib/validate/audit-query.ts`) with `limit` (default and max in `AUDIT_LIMITS`, `src/lib/audit/types.ts`) and an opaque base64url `cursor` of `{at, id}` (`src/lib/audit/cursor.ts`). Bad query parameters answer 400 `invalid_request`. The response comes from `listAudit` (`src/server/audit/audit.ts`).
- **Me route**: `GET /api/me` (`src/app/api/me/route.ts`) returns `{sub,email,org,tier,access,member,season,effects}`. It uses the best-effort `readSettings` pattern, where a failure never fails `/api/me`. The D86 branch there does not create a member row.
- **Spec**: NTF-02 at `docs/spec-v1.md` lines 1282 to 1360. §4 row at line 162 covers the dismissal. Line 161 is the Announcement row and is too long to read in the grep. Read it in full during PLAN.
- **Migration style**: `db/migrations/20261206150000_org_settings.sql` has a header comment, `set local lock_timeout = '5s'`, a plain `create table`, and named constraints. The latest migration is `20261209140000_map_items_decor.sql`, so use a later timestamp.

## Recommendations

1. **Routes**. These paths follow the existing naming: nouns, `[id]/<action>` as POST, and `me/*` for caller-specific reads.

   | Method and path | Tier | Notes |
   |---|---|---|
   | `POST /api/announcements` | admin | Publish. `src/app/api/announcements/route.ts` |
   | `GET /api/announcements` | admin | History. Same file |
   | `POST /api/announcements/[id]/withdraw` | admin | Mirrors `requests/[id]/approve` |
   | `POST /api/announcements/[id]/close` | user | Every tier, including D86 |

   Do not use `/api/me/announcement/close`. `[id]` is needed so that a closed id from another org answers 404.

2. **Current-for-me**. Fold it into `GET /api/me` as an `announcement` field, `null` when there is none. Reasons:
   - The spec (line 1350) says open tabs pick it up on the next `GET /api/me` read.
   - The banner shows on every page load.
   - It avoids a second round trip.

   Make it best-effort like `readSettings`: on failure return `null` and log an event such as `announcement_read_failed`. Put it in `body()`, and cover both the D86 branch and the normal branch. Closing must not require a member row, so the read must key by `ctx.sub` and not by `member.id`. Add `announcement` to the `/api/me` DTO and extend `src/app/api/me/route.test.ts`. If SIM-180 wants a standalone refresh, a thin `GET /api/announcements/current` (user tier) over the same server function costs almost nothing, but is optional (R4). Settle at PLAN.

3. **Publish**. Body is `{ requestId, title, versionLabel?, body }`.
   - Use a validator `src/lib/validate/announcement.ts`: trim, `normalize("NFC")`, count code points with `[...s].length` (title 1–80, label 1–20 or absent, body 1–2000). Require exact keys (`hasExactKeys`) and a canonical-UUID `requestId`.
   - A non-object body or bad requestId or extra key gives 400 `invalid_request`. A bad field gives 422 `invalid_title`, `invalid_version_label` or `invalid_body`.
   - Check the trimmed value, because whitespace-only must fail. Decide whether the body trim removes only the ends and keeps inner line breaks (spec line 1320).
   - Server function in `src/server/announcements/` (each non-test file starts with `import "server-only"`): `withTx`, then an advisory lock `simap.announcement_publish:<org>`, then look up by `(org_id, request_id)`.
   - On a hit return the first row with 200. If the first publisher is a different `sub`, mirror grants and return 409 `not_allowed`.
   - Otherwise insert, then `writeAudit` with `action: "announcement.publish"`, entity `announcement`, `entityId: id`, `meta: {id}`. Return 201.
   - The unique `(org_id, request_id)` constraint is the backstop. If an insert hits a unique violation anyway, re-read the row and return it.
   - Do not rely only on the advisory lock; order "newest" by `published_at, id`.
   - Response: `{ announcement: AdminAnnouncement }`.

4. **Withdraw**. In `withTx` and `for update`, load the row with `org_id = $1 and id = $2`; no row means 404. Rules:
   - Already withdrawn: return 200 with the row and write no audit row.
   - Not the latest published in the org (`published_at, id` order): 409 `not_current`.
   - Otherwise set `withdrawn_by`, `withdrawn_at`, write one audit row `announcement.withdraw` with meta `{id}`, and return 200.
   - Check order matters. If a replaced one was also withdrawn earlier, idempotent success wins over `not_current`; the spec only refuses a replaced one that is not withdrawn. Confirm this in a test.
   - A withdrawn current one is idempotent even when a newer one exists, because it was withdrawn while current. Test it.
   - Take the same per-org advisory lock as publish so publish and withdraw cannot interleave.

5. **Close**. `POST /api/announcements/[id]/close`, tier `user`, with no body.
   - First check the announcement exists in the scope org: `select 1 from announcements where org_id = $1 and id = $2`. If not, return 404 `not_found`; this covers other orgs.
   - Then `insert into announcement_dismissals (org_id, announcement_id, sub) ... on conflict (org_id, announcement_id, sub) do nothing`.
   - Return 204 or `{closed: true}` (pick one and test it) every time. There is no audit row, as in spec line 162.
   - No member lookup, so the D86 grant works with no member row. The dismissal's `sub` is the verified `ctx.sub`, never client input.
   - The dismissal composite FK should include `org_id` (`foreign key (org_id, announcement_id) references announcements (org_id, id)`, which needs a unique `(org_id, id)` on `announcements`). Do not add a FK from `sub` to `members` (the D86 case has no row).
   - Closing a withdrawn or replaced announcement succeeds and changes nothing visible.

6. **Current read** (the server function behind `/api/me`). Pick the org's latest row by `published_at desc, id desc limit 1`. If that row is withdrawn, return `null`; an older one must never come back (do not filter `withdrawn_at is null` before picking the latest). Then hide it if `exists` a dismissal for `(org_id, id, sub)`. Index `announcements (org_id, published_at desc, id desc)`.
   - Member DTO: `{ id, title, versionLabel, body, publishedAt }`. No sender, no counts.
   - Do not expose `publishedBy` to non-admins; there is a leak risk, since `/api/me` is for every tier.

7. **History**. `GET /api/announcements?limit&cursor`, tier `admin`, newest first.
   - Reuse the audit cursor style: an opaque base64url cursor over `(published_at, id)`.
   - Either generalise `src/lib/audit/cursor.ts` or add a sibling `src/lib/announcements/cursor.ts` with its own tests. The `AT_RE` there requires microsecond text, so the cursor must be built the same way as `listAudit` does (check its SQL for how it formats `at`).
   - Share limit and cursor parsing with `parseAuditQuery`. Use the same defaults, 400 `invalid_request` on bad query.
   - Items: `{ id, title, versionLabel, body, publishedAt, publishedBy, withdrawnAt, withdrawnBy, current: boolean, closedCount }`, plus `nextCursor`.
   - Counts: `left join lateral (select count(*) ...)` or a grouped subquery, scoped with `org_id = $1` in both tables (the `orgQuery` guard only checks the text, so review both joins by eye).
   - No names, per OQ-173. The spec lists "sender" in the history, which needs a display of `published_by`. Decide at PLAN whether that is the sender's display name via members (an Admin-only read, so names of senders are fine; closers stay anonymous) or just the sub. This is an open question.

8. **Migration**.
   - `announcements`: `id uuid pk`, `org_id`, `title`, `version_label null`, `body`, `request_id uuid`, `published_by uuid`, `published_at timestamptz default now()`, `withdrawn_by null`, `withdrawn_at null`.
   - Constraints: `unique (org_id, request_id)`, `unique (org_id, id)`, and length checks (`char_length`, which counts code points).
   - Add a check that `withdrawn_at` and `withdrawn_by` are both null or both set.
   - `announcement_dismissals`: `org_id`, `announcement_id`, `sub uuid`, `dismissed_at`; primary key `(org_id, announcement_id, sub)`; composite FK as above, `on delete cascade` is unnecessary since announcements are kept indefinitely (D38).
   - Expand-only, header comment, `set local lock_timeout = '5s'`. Do not use `members.dismissed_announcement_id` (the architect suggestion): it would be a column on a table the previous image still writes, it cannot serve the D86 grant (no member row), and it conflicts with spec line 162. Record this as settled in the ticket.

9. **Audit**. `announcement.publish` and `announcement.withdraw`, entity `announcement`, meta `{id}` only. No text in the meta (spec 1326). Check that the audit UI facets or labels (`src/app/api/audit/facets/route.ts`) tolerate unknown actions; the grep found no registry, but confirm with a quick check of `src/lib/audit/*` and the audit UI copy before PLAN closes.

10. **Tests** (R5).
    - Unit: `src/lib/validate/announcement.test.ts` (trim, NFC, code points such as emoji and combining marks, limits at the boundary, extra or missing keys, bad uuid).
    - Server: tests with a fake pool in the style of `src/server/points/*.test.ts`, covering current, withdraw and close rules.
    - Route tests, copied from `src/app/api/points/points-routes.test.ts` and `src/app/api/org/settings/route.test.ts`:
      - Manager and User get 403 on publish, withdraw and history, and the write function is not called.
      - The D86 grant passes on admin routes.
      - User tier can close.
      - 400, 422 and 404 mappings.
    - DB (`pnpm test:db`): `src/server/announcements/announcements.db.test.ts`, covering:
      - the unique `(org_id, request_id)` constraint and the replay returning the first result;
      - two concurrent publishes with the same request id producing one row;
      - the same request id in a different org creating a separate row;
      - cross-org 404 for withdraw and close;
      - closed counts in history;
      - the new publish reappearing after a close;
      - withdraw leaving none even when an older announcement exists;
      - exactly one audit row per publish and per withdraw, and none on a replay or a repeated withdraw;
      - close by a `sub` with no member row.
    - Run `pnpm schema:check`, `pnpm migrate:smoke` and `pnpm check:layers`. Add the new tables to whatever list `schema:check` expects, if one exists.

## Risks

- A High path (migration) means a plan-approval gate.
- A late 401/403 or any write before the auth wrapper repeats writes through `apiFetch` (R7). All checks that can refuse (422, 409, 404) must precede the insert or update, and only the audit write comes after.
- Same-request-id replay by another admin: return the first row (200) or 409 `not_allowed`? Grants use 409. Decide, then test it.
- Publish and withdraw races without a per-org lock could leave the "current" notion inconsistent. Use the advisory lock plus ordering by `(published_at, id)`.
- Two publishes in the same transaction timestamp: `now()` is equal inside a single transaction. Order by `published_at, id` is fine across transactions, but use `clock_timestamp()` or a bigserial to avoid ties. Consider a monotonic column if tie-breaking by uuid would put an older one ahead of a newer one.
- `/api/me` growing a field means the SIM-180 contract must be agreed now; keep the DTO small and additive (new optional field, so older clients are unaffected).
- Bodies contain user text: render as plain text only (SIM-180 concern), never log the text, and keep it out of audit meta (R3 spirit and the spec).
- An admin-readable `publishedBy` sub is not a name. A name lookup must be scoped by org and must handle a D86 sender with no member row.
- OQ-166 to OQ-176 defaults may change after approval.

## Open questions (for PLAN)

1. Fold current into `/api/me` only (recommended) or also add `GET /api/announcements/current`?
2. Close response: 204 or a JSON body?
3. History "sender": display name or sub? How is a D86 sender with no member row shown?
4. A replay of a request id by a different admin: 409 `not_allowed` (as grants) or the first result?
5. Is withdrawing an already withdrawn but replaced announcement 200 (idempotent, recommended) or 409 `not_current`?
6. History page size: reuse the audit defaults (`AUDIT_LIMITS`) or set an announcement-specific max?
7. Does the settled schema choice (dismissals table keyed by `sub`, not the architect's `members` column) need Ming's note in `work/decisions.md`?

Files to touch (new unless noted): `db/migrations/<ts>_announcements.sql`, `src/lib/validate/announcement.ts` (+ test), `src/server/announcements/*` (+ db test), `src/app/api/announcements/route.ts`, `src/app/api/announcements/[id]/withdraw/route.ts`, `src/app/api/announcements/[id]/close/route.ts`, edited `src/app/api/me/route.ts` and `src/app/api/me/route.test.ts`.
