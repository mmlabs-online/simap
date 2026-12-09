Status: READY

# Plan — SIM-179: Announcements schema and API: publish, withdraw, read current, close

This plan covers **slice 1 only**: the migration, the validator, the server module, the DB tests and the
schema-check. The route handlers and `GET /api/me` move to follow-up **SIM-179.1** (see `## Split proposal`). The
server function signatures and DTOs below are final, so SIM-179.1, SIM-180 and SIM-181 can be built against them.

## Scope summary
- `docs/spec-v1.md` §4 line 161, Announcement: "org, title (1–80 code points), version label (optional, 1–20), body
  (plain text, 1–2,000 code points, NFC), request id (UUID, unique in the org), published by (Identity `sub`), published
  at, withdrawn by (optional), withdrawn at (optional) | … Current = the org's latest by published at, if not
  withdrawn; at most one shows. Never edited or deleted; kept indefinitely for the Admin history (D38). Publish and
  withdraw are audited."
- §4 line 162, AnnouncementDismissal: "org, announcement, account (Identity `sub`), dismissed at | Unique (org,
  announcement, `sub`). Keyed by `sub`, not member, so the D86 grant (no member row) can close it. A new announcement has
  no rows, which is the "reset". Not audited (like chat posts). Never read for authorization."
- NTF-02 (lines 1305–1307): "An org has at most one **current** announcement: the one published last, unless it was
  withdrawn. … Withdrawing the current one leaves the org with none; an older announcement never comes back."
- NTF-02 (lines 1318–1322): "a **title** (required, 1–80 code points …), an optional **version label** (1–20 code
  points …), and a **body** (required, 1–2,000 code points). All plain text (no Markdown, no HTML), trimmed, stored as
  NFC. In the body, line breaks are kept … A missing or too-long field is refused with 422 before any write."
- NTF-02 (lines 1324–1327): "carries a browser-generated request id (UUID), stored unique per org, so an `apiFetch`
  re-send or a double click publishes once and returns the first result (as D168). Publish and withdraw each write one
  audit row (SYS-03): `announcement.publish` and `announcement.withdraw`, meta `{id}`".
- NTF-02 (lines 1329–1331): "Withdraw is idempotent: withdrawing an already withdrawn announcement succeeds and writes
  nothing (no second audit row); withdrawing one that a newer announcement replaced is refused with 409 `not_current`."
- NTF-02 (lines 1332–1333): "lists past announcements newest first (title, version label, sender, published at,
  withdrawn at), paginated, with the number of accounts that closed each one; no names (OQ-173)."
- NTF-02 (lines 1339–1347): "Closing is stored on the server per (org, account `sub`, announcement) … Close is
  idempotent … Closing an announcement that is no longer current succeeds and changes nothing visible. An id from
  another org answers 404 (SYS-01). … every publish creates a new announcement with a new id … no stored flag is
  cleared or rewritten."
- NTF-02 (lines 1358–1360, OQ-174): the help-button "What's new" entry "opens the org's current announcement in a dialog
  at any time, also after it was closed."
- `work/decisions.md` D176: "One current announcement per org, no backlog; closes keyed per (org, `sub`,
  announcement) so a new announcement resets them. Other NTF-02 questions (OQ-166 to OQ-176) stay open with the spec
  defaults." D168 (request id, "returns the first result"). D38 (audit and history kept).
- CLAUDE.md R2 (forward-only, expand), R6 (`org_id`, token `org` scope), R7 (refusals before side effects).

## Acceptance criteria → verification
Slice 1 verifies the ticket criteria at the server-module level; the HTTP-level parts (auth wrapper 403, 422/409/404
status mapping on the wire) are SIM-179.1's.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | R6: every query is scoped by the scope org; an id from another org answers 404 (withdraw, close). (Admin-only 403 from the wrapper: SIM-179.1.) | `announcements.db.test.ts` › "R6: withdraw and close of another org's id -> 404 not_found, nothing written"; "history and current never show another org's rows or counts". Reviewer greps `src/server/announcements/*.ts`: every SQL goes through `orgQuery` with `org_id = $1` on every table it reads, including the dismissals subquery. |
| 2 | Invalid title, version label or body is refused before any write; stored text is trimmed NFC. | `announcement.test.ts` (validator cases below); `announcements.db.test.ts` › "publish stores the validator output (trimmed, NFC, LF)"; "DB checks refuse empty, over-long and untrimmed values (23514, named)". |
| 3 | Re-sending a publish with the same request id creates one row and returns the first result. | `announcements.db.test.ts` › "replay by the same sub -> 200 with the first row, one row, one audit row"; "concurrent publishes with one request id -> one row"; "same request id in another org -> its own row". |
| 4 | Current = latest published if not withdrawn; withdrawing leaves none, an older one never returns. Withdraw idempotent (no second audit row); withdrawing a replaced one -> 409 `not_current`. | `announcements.db.test.ts` › "publish A, B, withdraw B -> current null (A does not return)"; "second withdraw -> 200, one audit row"; "withdraw a replaced, not withdrawn one -> 409 not_current, row unchanged"; "withdraw an already withdrawn one that was later replaced -> 200, no audit". |
| 5 | Close is stored per (org, `sub`, announcement), idempotent, hides only that announcement; a new publish shows again; closing a non-current one succeeds and changes nothing visible. | `announcements.db.test.ts` › "close twice -> one dismissal row"; "after close current.closed = true; after a new publish current is the new one with closed = false"; "close of a replaced or withdrawn one -> ok, current unchanged"; "close by a sub with no member row (D86) works". |
| 6 | Publish and withdraw each write one audit row with meta `{id}`; history newest first with closed counts. | `announcements.db.test.ts` › "publish and withdraw write exactly one audit row each: action, entity announcement, entity_id, meta {id}"; "history newest first, closedCount per row, keyset pages stable on equal published_at, nextCursor null at the end". |
| 7 | Migration expand-only; `pnpm schema:check` passes; previous image keeps working. | Diff of `db/migrations/` shows only the new file (two `create table`, one index, one function + two triggers; no alter/drop of existing objects). `pnpm migrate:smoke`, `pnpm schema:check` (section 35 + "1 later run applies announcements") and `pnpm test:db` green (CI). |
| 8 | Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI. |

## Ming verification after merge
- The migration applies on the shared mmlabs Postgres at the next release (Ming's release step; agents never apply it).
  Nothing in it needs a specific server version beyond what earlier migrations already use (`normalize()` is
  deliberately not used, see Data model).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261209150000_announcements.sql` | create | The two tables, index, append-only guard (R2). Sorts after `20261209140000_map_items_decor.sql`. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | modify: one bullet after the SIM-178 bullet (line 265) | Repo convention: every migration is described there (tables, guard, lock key, rollback). | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | modify: "1 later run applies announcements" after line 259; new section `// 35 announcements (SIM-179)` after section 34 (ends ~line 3649) | Real-schema check of constraints, index, trigger. Section 2 (line 263) already covers R6 rules for the new tables. | No |
| `src/lib/announcements/types.ts` | create | Pure DTO types and limits shared by server, routes (SIM-179.1) and UI (SIM-180/181): `MemberAnnouncement`, `AdminAnnouncement`, `AnnouncementHistoryPage`, `ANNOUNCEMENT_LIMITS`. | No |
| `src/lib/validate/announcement.ts` | create | Publish validator and history-query parser (trim, NFC, code points). | No |
| `src/lib/validate/announcement.test.ts` | create | Validator unit tests. | No |
| `src/server/announcements/announcements.ts` | create (`import "server-only"`) | `publishAnnouncement`, `withdrawAnnouncement`, `closeAnnouncement`, `readCurrentAnnouncement`, `listAnnouncementHistory`. | No |
| `src/server/announcements/announcements.db.test.ts` | create | DB integration tests (`pnpm test:db`). | No |

Not touched in this slice (SIM-179.1): `src/app/api/announcements/**`, `src/app/api/me/route.ts`, `src/app/api/me/route.test.ts`.

## Data model / migration
File `db/migrations/20261209150000_announcements.sql`. Header comment in the style of `20261208170000_music.sql`
lines 1–8: SIM-179 (NTF-02, D176); expand-only: two new tables, an index and a guard on the new table only, so the
previous image keeps working (it never reads them); rollback is forward-only (R2): a later migration drops the
triggers, the function and both tables; a future org purge must drop or disable the guard. Then
`set local lock_timeout = '5s';`. No `begin`/`commit`, no `concurrently`, no `grant` (README lines 6–16, 23–31).

**`announcements`**
| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | not null | `gen_random_uuid()` |
| `org_id` | uuid | not null | — |
| `request_id` | uuid | not null | — |
| `title` | text | not null | — |
| `version_label` | text | null | — |
| `body` | text | not null | — |
| `published_by` | uuid | not null | — (Identity `sub`, no FK, like `music_tracks.uploaded_by`) |
| `published_at` | timestamptz | not null | `now()` (the service sets `clock_timestamp()`, see Approach) |
| `withdrawn_by` | uuid | null | — |
| `withdrawn_at` | timestamptz | null | — |

Constraints:
- `announcements_pkey primary key (id)`
- `announcements_org_id_key unique (org_id, id)` (target of the dismissals FK)
- `announcements_org_request_key unique (org_id, request_id)` (D168 backstop)
- `announcements_title_check check (btrim(title) = title and char_length(title) between 1 and 80)`
- `announcements_version_label_check check (version_label is null or (btrim(version_label) = version_label and char_length(version_label) between 1 and 20))`
- `announcements_body_check check (btrim(body) = body and char_length(body) between 1 and 2000)`
- `announcements_withdrawn_check check ((withdrawn_by is null) = (withdrawn_at is null))`

Index: `announcements_org_published_idx on announcements (org_id, published_at desc, id desc)` — serves current
(`limit 1`) and history keyset paging.

Append-only guard (consult Q1, adopted): function `announcements_guard()` + `announcements_append_only_trg before update
or delete on announcements for each row` + `announcements_no_truncate_trg before truncate on announcements for each
statement`. Delete and truncate always raise; an update raises unless `old.withdrawn_at is null and new.withdrawn_at is
not null` and `(id, org_id, request_id, title, version_label, body, published_by, published_at)` is not distinct from
the old values. Raise `using errcode = '55000', constraint = 'announcements_append_only'` (pattern: music.sql lines
46–55, points_ledger line 75).

**`announcement_dismissals`**
| Column | Type | Null | Default |
|---|---|---|---|
| `org_id` | uuid | not null | — |
| `announcement_id` | uuid | not null | — |
| `sub` | uuid | not null | — (no FK: the D86 grant has no member row) |
| `dismissed_at` | timestamptz | not null | `now()` |

- `announcement_dismissals_pkey primary key (org_id, announcement_id, sub)` (uniqueness, close idempotency target and
  index for counts and the caller's point lookup)
- `announcement_dismissals_announcement_fkey foreign key (org_id, announcement_id) references announcements (org_id, id)`
  (NO ACTION; announcements are never deleted)

Not in the DB: NFC (`normalize()` is not used in any migration yet and needs a UTF8 database; precedent music.sql
line 14 "Title NFC is an app validator rule"). The validator is the authority; the DB checks are a floor.

Downgrade: none (forward-only, R2); described in the header and the README bullet.

## API contract
No HTTP endpoint in this slice. Server-module contract (the routes in SIM-179.1 map these 1:1; `scope` is the
`OrgScope` from the verified token, `sub` is `ctx.sub`):

| Function | Input | Result | Codes |
|---|---|---|---|
| `publishAnnouncement(pool, scope, {sub}, input)` | `{requestId, title, versionLabel: string \| null, body}` (validator output) | `{ok:true, status:201 \| 200, announcement: AdminAnnouncement}` | 201 new; 200 replay by the same `sub`; `{ok:false,status:409,code:"not_allowed"}` replay of a request id first used by another `sub` |
| `withdrawAnnouncement(pool, scope, {sub}, id)` | canonical uuid | `{ok:true, status:200, announcement}` | 404 `not_found` (missing or other org); 409 `not_current` |
| `closeAnnouncement(pool, scope, sub, id)` | canonical uuid | `{ok:true}` | 404 `not_found` |
| `readCurrentAnnouncement(db, scope, sub)` | — | `MemberAnnouncement \| null` | — |
| `listAnnouncementHistory(db, scope, {limit, cursor?})` | parser output | `AnnouncementHistoryPage` | — |

DTOs (`src/lib/announcements/types.ts`):
- `MemberAnnouncement = { id, title, versionLabel: string | null, body, publishedAt, closed: boolean }` — no sender, no
  counts (`/api/me` is read by every tier).
- `AdminAnnouncement = { id, title, versionLabel, body, publishedAt, publishedBy: { sub, displayName: string | null },
  withdrawnAt: string | null, current: boolean, closedCount: number }`.
- `AnnouncementHistoryPage = { items: AdminAnnouncement[], nextCursor: string | null }`.
- Timestamps are ISO strings with microseconds, formatted like `listAudit` (`src/server/audit/audit.ts` line 57).
- `ANNOUNCEMENT_LIMITS = { titleMax: 80, versionLabelMax: 20, bodyMax: 2000, historyDefaultLimit: 20, historyMaxLimit: 50 }`.

Planned HTTP contract for SIM-179.1 (informative; fixed here so SIM-180/181 can rely on it):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/announcements` | `{requestId, title, versionLabel?, body}` | `{announcement: AdminAnnouncement}` | 201, 200 replay, 400 `invalid_request`, 422 `invalid_title` / `invalid_version_label` / `invalid_body`, 409 `not_allowed` | `withAuth` tier `admin` (D86 included) |
| GET | `/api/announcements?limit&cursor` | — | `AnnouncementHistoryPage` | 200, 400 `invalid_request` | tier `admin` |
| POST | `/api/announcements/[id]/withdraw` | — | `{announcement}` | 200, 404, 409 `not_current` | tier `admin` |
| POST | `/api/announcements/[id]/close` | — | empty | 204, 404 | tier `user` |
| GET (and PATCH response) | `/api/me` | — | existing DTO + `announcement: MemberAnnouncement \| null` (best-effort, `null` + log `announcement_read_failed` on error) | unchanged | tier `user` |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/announcement.test.ts` › accepts a minimal valid input; versionLabel absent, `null` or whitespace-only -> `null` | AC2 |
| › trims (incl. NBSP and newlines at the ends), converts CRLF/CR to LF in the body, keeps inner body line breaks | AC2 |
| › NFD Vietnamese ("Nguyễn" decomposed) is stored NFC and counted after NFC | AC2, domain focus |
| › limits counted in code points: title 80 ok / 81 refused, with emoji (surrogate pairs) and combining marks; label 20/21; body 2000/2001 | AC2 |
| › empty or whitespace-only title or body -> `invalid_title` / `invalid_body` | AC2 |
| › title or label with a line break or other control character -> refused; body with `\n` and `\t` ok, other control chars refused | AC2 |
| › non-object, array, extra key, missing key, non-string field, non-canonical `requestId` -> `invalid_request` | AC2 |
| › `parseAnnouncementHistoryQuery`: default 20; 1 and 50 ok; 0, 51, "abc", repeated param refused; valid cursor round-trips via `encodeCursor`; bad cursor refused | pagination bounds |
| `src/server/announcements/announcements.db.test.ts` › DB checks refuse empty, 81-code-point and untrimmed title, 21 label, empty and 2001 body (23514, constraint names) and a half-set withdrawn pair | AC2, AC7 |
| › duplicate (org, request_id) refused 23505; same request id in another org allowed | AC3 |
| › append-only: delete, truncate, title/body update and a second withdraw update refused (55000 `announcements_append_only`) | spec "never edited or deleted" |
| › dismissal for another org's announcement refused (23503); duplicate dismissal refused (23505) | AC5, R6 |
| › publish stores the validator output (trimmed, NFC, LF), returns 201, `published_by` = sub | AC2 |
| › replay by the same sub -> 200 with the first row, one row, one audit row; different content in the replay is ignored | AC3 |
| › replay by another sub -> 409 not_allowed, nothing written | AC3 |
| › concurrent publishes with one request id (`Promise.all`) -> one row, one audit row | AC3 |
| › two publishes in sequence: current is the second; history order is second, first | AC4, AC6 |
| › publish A, B, withdraw B -> current null (A does not return) | AC4 |
| › second withdraw -> 200, still one withdraw audit row | AC4, AC6 |
| › withdraw a replaced, not withdrawn one -> 409 not_current, row unchanged, no audit | AC4 |
| › withdraw an already withdrawn one that was later replaced -> 200, no audit | AC4 |
| › close twice -> one dismissal row; current.closed = true for that sub, false for another sub | AC5 |
| › after close, a new publish -> current is the new one with closed = false | AC5 |
| › close of a replaced or withdrawn one -> ok, current unchanged | AC5 |
| › close by a sub with no member row (D86) works; current read for it works | AC5 |
| › R6: withdraw and close of another org's id -> 404 not_found, nothing written; random uuid -> 404 | AC1 |
| › history and current never show another org's rows or counts (two orgs, dismissals in both) | AC1, AC6 |
| › publish and withdraw write exactly one audit row each: action, entity `announcement`, entity_id, meta exactly `{id}` (no text) | AC6 |
| › history: closedCount per row; `current` true only on the live latest; publishedBy displayName from members or null (D86 sender); keyset pages of 2 over 5 rows with equal `published_at` (rows inserted directly) are complete and disjoint; nextCursor null at the end | AC6, pagination bounds |
| `scripts/schema-check.mjs` › "1 later run applies announcements"; section 35: both tables exist; named constraints, index `announcements_org_published_idx`, triggers `announcements_append_only_trg` / `announcements_no_truncate_trg` exist; a check insert refused per check constraint (23514, name); delete refused (55000) | AC7 |

## Approach
1. **Migration** as in Data model. Follow README rules; section 2 of schema-check then covers `org_id` not null,
   org-leading unique keys and FKs automatically (R6).
2. **README** bullet after line 265: tables, check constraints (NFC is app-only), append-only guard name and 55000
   code, lock key `simap.announcements:<org>`, close lock note (close takes KEY SHARE on the announcement; withdraw
   changes no key column, so no conflict), rollback note.
3. **schema-check**: one "later run applies" check after line 259; section 35 after section 34 using the existing
   `rows`, `tx`, `refused` helpers.
4. **Types** in `src/lib/announcements/types.ts` (pure, lib layer).
5. **Validator** `src/lib/validate/announcement.ts` (lib → lib only, R1):
   - `validateAnnouncementPublish(v: unknown)` → `{ok:true, value}` or `{ok:false, code}` with code
     `invalid_request | invalid_title | invalid_version_label | invalid_body` (codes, not field names, because the
     announcement field is literally called `body`).
   - Shape first (plain object, keys exactly `requestId`, `title`, `body` plus optional `versionLabel`; local
     `hasExactKeys` like `layout.ts` line 314; `isCanonicalUuid` for `requestId`) → `invalid_request`.
   - Normalise like `normalizeChatBody` (`src/lib/validate/chat.ts` lines 84–86): CRLF/CR → LF, `normalize("NFC")`,
     `trim()`. Count `[...s].length`.
   - `parseAnnouncementHistoryQuery(params)` modelled on `parseAuditQuery` lines 53–70, reusing `decodeCursor` from
     `@/lib/audit/cursor` (its `{at, id}` shape fits `(published_at, id)`).
6. **Server module** `src/server/announcements/announcements.ts`, first line `import "server-only"`; every SQL through
   `orgQuery` (`@/server/http/org-scope`) with `org_id = $1`; writes in `withTx` (`@/server/db/tx`):
   - Lock helper: `select pg_advisory_xact_lock(hashtextextended('simap.announcements:' || o.org_id::text, 0)) from
     (select $1::uuid as org_id) o where o.org_id = $1::uuid` (form of `grants.ts` lines 96–102). Publish and withdraw
     both take it first, so "latest" and `not_current` are race-free.
   - **Publish**: lock → select by `(org_id, request_id)`; found: other `published_by` → 409 `not_allowed`, else return
     it with 200 and no audit (as `grants.ts` lines 121–127) → insert with `published_at = clock_timestamp()` (taken
     under the lock, so publish order = time order, which `now()` at transaction start would not guarantee) → `writeAudit`
     `{action: "announcement.publish", entity: "announcement", entityId: id, meta: {id}}` → 201.
   - **Withdraw**: lock → `select … for update` by `(org_id, id)`; none → 404 → already withdrawn → 200, no audit
     (idempotency wins over `not_current`) → latest id by `order by published_at desc, id desc limit 1` ≠ id → 409
     `not_current` → update `withdrawn_by = sub, withdrawn_at = clock_timestamp()` → audit
     `announcement.withdraw` meta `{id}` → 200. All refusals precede the update (R7 spirit: no write before a refusal).
   - **Close**: one statement: CTE selects the announcement by `(org_id, id)`, inserts `(org_id, id, sub)` `on conflict
     do nothing`, returns whether the announcement was found; not found → 404. No audit, no member lookup; `sub` is
     the caller's verified sub only.
   - **Current**: take the org's latest row (`order by published_at desc, id desc limit 1`, no `withdrawn_at` filter),
     return `null` if it is withdrawn, else the member DTO with `closed = exists(dismissal for (org_id, id, sub))`.
   - **History**: keyset on `(published_at, id) < (cursor)`, `limit + 1`, `left join members m on m.org_id = a.org_id
     and m.sub = a.published_by` for the sender name (as `listAudit` line 59), `left join lateral (select count(*) from
     announcement_dismissals d where d.org_id = a.org_id and d.announcement_id = a.id)`, `current` from a scalar
     subquery of the org's latest id with `withdrawn_at is null`. Both joins carry the `org_id` match (orgQuery only
     checks the text; reviewer checks by eye).
   - No text from announcements in logs or audit meta (R3, spec line 1326).
7. **DB tests** using `@/test/db/fixtures` (`testPool`, `assertTestDb`, `newOrg`, `addMember`) as in
   `src/server/points/grants.db.test.ts` lines 1–37.
8. Run Checks plus `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` against the local compose DB.

Rules: R1 (lib has no server imports; server module only imports server and lib), R2 (one new forward-only,
expand-only file), R6 (org_id on both tables, org-leading keys, every query scoped, cross-org 404), R7 (refusals before
writes inside the service; wrapper 403 in SIM-179.1), R3 (no text in logs), R5 (tests above).

## Specialist input used
database-optimizer:
- Adopted: dismissals table keyed by `sub`, no `members` column (spec line 162; D86 has no member row; avoids writes
  to the hot `members` row). This settles the ticket's architect note; it follows the spec, so no new decision is needed.
- Adopted: column set, named constraints, composite FK, PK on `(org_id, announcement_id, sub)`, the
  `(org_id, published_at desc, id desc)` index, "latest then test, never filter withdrawn first", grouped/lateral
  counts with no count column, advisory lock, `on conflict do nothing` close, audit with no DDL, schema-check and
  README updates, test list.
- Adopted (Q1): the append-only trigger (spec "never edited or deleted", D38).
- Changed (Q3): no `normalize(…, NFC)` in DB checks; NFC is the validator's job (music.sql line 14 precedent). Removes
  the UTF8 / PG 13 dependency and the apply-time risk.
- Answered (Q4): `sub` as `uuid`, like `members.sub` and `audit_log.actor_sub` (init.sql lines 40, 212); `withAuth`
  already writes the D86 sub into `audit_log.actor_sub uuid`, so every sub is a UUID.
- Answered (Q5): scheduling is out of NTF-02 (line 1383); the service sets `published_at = clock_timestamp()` anyway,
  which also fixes the ordering risk.
- Renamed: check `announcements_version_check` → `announcements_version_label_check` (`<table>_<cols>_check`).

api-platform-engineer:
- Adopted: route names, tiers and the `/api/me` field (for SIM-179.1); exact-keys validator with per-field 422 codes;
  grants-style replay; withdraw check order (already withdrawn → 200 before `not_current`); history cursor reusing
  `@/lib/audit/cursor`; no `publishedBy` in the member DTO.
- Changed: the current read returns the current announcement with `closed: boolean` instead of `null` after a close,
  because the help-button entry must open it "also after it was closed" (spec lines 1358–1360). The banner hides when
  `closed` is true.
- Q1: `/api/me` only, no `/api/announcements/current` (R4; spec line 1350 names `GET /api/me`).
- Q2: close answers 204 (in use, e.g. `src/app/api/seats/[id]/route.ts`).
- Q3: sender is `{sub, displayName | null}` from `members`, the same as the audit actor (`audit.ts` lines 25–28, 59);
  a D86 sender with no row has `displayName: null` and the UI shows a fallback (SIM-181). Closers stay anonymous.
- Q4: a replay by another sub → 409 `not_allowed` (grants precedent `grants.ts` line 123).
- Q5: already withdrawn and replaced → 200 idempotent (spec line 1329 "withdrawing an already withdrawn announcement
  succeeds").
- Q6: own limits, default 20, max 50 (a history of release notes is short; audit's 100 is for a busy log).
- Q7: no decisions.md entry needed; the spec already keys closes by `sub`.
- Rejected: a fake-pool server unit test; the DB tests cover the same rules for real, as for points grants (which has
  only `.db.test.ts`).

## Assumptions
- **Spec vs ticket (flagged):** the ticket says the current read is "filtered by their close"; the spec's help-button
  entry (OQ-174, lines 1358–1360) needs it after a close. The plan returns it with `closed: true` (spec wins). The
  banner (SIM-180) hides it when `closed`.
- Version label: absent, `null` or whitespace-only → stored `null` (an empty optional form field), not a 422.
- Title and version label are single-line: a line break or other control character is refused (422). Body keeps `\n`
  and `\t` and refuses other control characters. Spec only says "plain text"; this is boundary validation.
- A replay with the same request id and different text returns the first row silently (D168 "returns the first
  result").
- Closed counts include accounts that later left the org (spec counts "accounts that closed"; no names).
- Dismissal rows are not covered by the append-only guard (spec says nothing; they are never deleted by the app).
- Hotspots: no ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. SIM-168 (missions schema, PLANNING) will also add a
  migration, a `scripts/schema-check.mjs` section and a README bullet. Whichever lands second rebases: re-number its
  schema-check section and keep its migration timestamp after the other.
- OQ-166 to OQ-176 stay at the spec defaults (D176). If OQ-169 or OQ-170 change later, a new expand-only migration adds
  columns.

## Blocking questions
None. Ming may override any default above at plan approval; the ones most worth a look:
1. Split into SIM-179 (this plan) and SIM-179.1 (routes + `/api/me`)? Default: yes.
2. Current read returns `closed: true` instead of hiding (spec OQ-174)? Default: yes.
3. Replay of a request id by another Admin → 409 `not_allowed`? Default: yes (as grants).

## Split proposal
Estimated size of the whole ticket: ~600 lines of product code plus ~1,000 lines of tests and checks, well above one
implement/review cycle. Same cut as missions (SIM-168 schema, SIM-169 API).
- **SIM-179 (this plan): schema and server.** Migration, README, schema-check, lib types, validator, server module,
  validator and DB tests. High path (migration): plan approval.
- **SIM-179.1 (follow-up ticket, to be created by the orchestrator): routes and `/api/me`.** Files:
  `src/app/api/announcements/route.ts` (POST publish, GET history), `src/app/api/announcements/[id]/withdraw/route.ts`,
  `src/app/api/announcements/[id]/close/route.ts`, `src/app/api/me/route.ts` (+ `announcement`, best-effort, both GET
  branches and PATCH) and tests (`src/app/api/announcements/announcements-routes.test.ts` modelled on
  `src/app/api/points/points-routes.test.ts`; `src/app/api/me/route.test.ts` full-body expectations at lines ~89–100
  and ~237–250 gain `announcement`). Covers ticket AC1 (Manager/User 403 from the wrapper before any write, D86
  passes) and the HTTP mapping of AC2–AC6. Depends on SIM-179; no High path (Gate `none`). SIM-180 and SIM-181 depend
  on SIM-179.1.
