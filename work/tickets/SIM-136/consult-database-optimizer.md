## Findings

Conventions (db/migrations/README.md and the closest precedent, `seat_set_art`):
- File name `YYYYMMDDHHMMSS_snake_case.sql` (README.md:6). The newest existing file is `20261206120000_map_items_more_floors.sql`, so use a later timestamp, e.g. `20261206150000_org_settings.sql`.
- The migration header comment and `set local lock_timeout = '5s';` come first, with no begin/commit (README.md:8-10; `db/migrations/20261203200000_seat_set_art.sql:1-4`).
- Each migration has a header comment with the ticket id and "expand-only / previous image ignores it", plus a README entry with a rollback note (README.md:141-148 is the model).
- R6 (README.md:15, 23-26): `org_id uuid not null`, no FK to an org (orgs live in Identity). Every unique key and index except the id PK must lead with `org_id`. An `org_id` primary key satisfies this.
- Constraint names are explicit: `<table>_<cols>_key|_fkey|_check|_idx` (README.md:27-28). Enums are text plus a named check.
- There is no `updated_by` precedent with an FK. `rooms.disabled_by` is the actor `sub`, a plain uuid with no FK (README.md:111-112). `audit_log.actor_sub` is `uuid not null` (init.sql:212). Use `updated_by uuid null`, no FK.

Proposed table (matches the ticket's consult proposal at ticket.md:26-27):
```sql
create table org_settings (
  org_id uuid not null,
  season text null,
  updated_at timestamptz not null default now(),
  updated_by uuid null,
  constraint org_settings_pkey primary key (org_id),
  constraint org_settings_season_check check (season is null or season ~ '^[a-z][a-z0-9_]{0,31}$')
);
```
Notes on this shape:
- A `*_pkey` on `org_id` alone is allowed. `schema:check` section 2 (`scripts/schema-check.mjs:248-268`) requires only `org_id not null`, FKs with `org_id` on both sides, and non-PK unique indexes leading with `org_id`. This table has no FK and no extra unique index, so it passes untouched.
- No `unique (org_id, id)` is needed, since there is no `id` and nothing references the table.
- Format check: make it lowercase and key-like, matching `builtin_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'` (wardrobe_items.sql:28-30). Pick one style and mirror it in `parseSeason` in `src/lib`. Keep the check format-only, so new seasons need no migration (ticket.md:53-54).
- Do not add an `updated_by` FK to `members`. Members are never deleted, but notifications deliberately avoid member FKs because of lock-order deadlocks (README.md:133-136).
- Do not seed rows and do not add a members trigger. "No row" means `null` (ticket.md:43-44), so the table needs no seed or backfill. This is the main difference from the catalog tables.
- Expand-only is satisfied: it is a single `create table`, and the previous image ignores the table (the same wording as seat_set_art.sql:1-3).

Upsert (hand-written SQL, `orgQuery` requires `org_id = $1` in the text, `src/server/http/org-scope.ts:15-22`):
- Use the select-from-subselect form that `edit.ts:117-118` and `audit/write.ts:19-25` use to satisfy that guard. The old value is needed for the audit row, so lock and read it first in the same transaction:
  1. `select season from org_settings where org_id = $1 for update`. This returns no row if the org has none, and two first writers can race.
  2. `insert into org_settings (org_id, season, updated_at, updated_by) select o.org_id, $2, now(), $3 from (select $1::uuid as org_id) o where o.org_id = $1::uuid on conflict (org_id) do update set season = excluded.season, updated_at = now(), updated_by = excluded.updated_by returning season`.
- Race on the first write: `for update` locks nothing when no row exists. Two concurrent first PUTs could both read old = null, and one audit row would record the wrong "old". The upsert itself is safe because of `on conflict`. Options: (a) accept this, since it is an admin-only low-frequency write; (b) take `pg_advisory_xact_lock(hashtext(org))`; or (c) do the upsert first with a CTE that reads the prior value, e.g. `with old as (select season from org_settings where org_id=$1 for update) insert ... returning (select season from old) as old_season`. Recommend (c) for a single statement, or document (a).
- Skip no-op writes? The AC says "one audit row" per PUT (ticket.md:39-40). Writing an audit row even when old equals new is simplest and consistent. Decide it explicitly and test it.

Audit in the same transaction:
- Use `withTx(db, async (c) => ...)` (as in `src/server/seat-sets/art.ts:156`) and call `writeAudit(c, scope, {...})` from `src/server/audit/write.ts:7-17` inside the callback, after the upsert.
- `audit_log` has no CHECK on `action` or `entity` (init.sql:209-218), so no migration is needed. Naming precedent is `seat_set.art_set` / `entity: "seat_set"` (art.ts:113-119). Use `action: "org_settings.season_set"` (or `org.season_set`) and `entity: "org_settings"`.
- `entityId` is a uuid or null. Use the org id, or null, since the org id is the row key. `meta: { from: old, to: new }` holds the season keys only (the audit rules say no secrets, codes only).
- `actor_sub` is `uuid not null`. For a D86 super-admin the token `sub` should still be a uuid. Confirm this when coding.

Org isolation (R6):
- Every query goes through `orgQuery(c, scope, ...)` with `org_id = $1` and the scope org from the verified token, never from the body. The PUT body is only `{ season }`.
- Reads for `/api/me` and GET must filter by the token's org. A stored key no longer in the registry returns `null` through `parseSeason`.

R7 and route notes (outside my focus, short):
- The 403 must come from the auth wrapper before any write. Do validation (422/400) before opening the transaction, and use 422 for an unknown key.
- The `/api/me` season read must be wrapped in try/catch, log the error, and return `null` (ticket.md:45-46).

schema:check expectations (`scripts/schema-check.mjs`):
- The generic catalogue checks (248-268) cover the new table automatically.
- Add a stage-1 line like the existing ones: `check("1 later run applies org_settings", later.some((l) => l.includes("org_settings")))`, next to lines 240-243. Without it the file is applied but not asserted.
- Optionally add `org_settings` to the `counts()` table list (270-291) only if `seedDev` writes it. It should not, so skip it, unless `seed:dev` gets a season for demo (out of scope).
- Add a few constraint checks following the existing pattern (for example the `device_types` check cases around lines 700-745): a bad format such as `'Christmas'`, `''` or a leading space is rejected, and `null` and `'christmas'` are accepted.
- `pnpm migrate:smoke` just applies all files, so no change is needed unless the smoke script enumerates files (check `scripts/` for a hard-coded list).

DB integration test (new `src/server/org-settings/org-settings.db.test.ts`, pattern of `src/server/seat-sets/seat-set-art.db.test.ts:1-28`):
- Imports `vi.mock("server-only", () => ({}))`, `assertTestDb`, `newOrg`, `testPool` and `addMember` from `@/test/db/fixtures` (see `src/test/db/fixtures.ts:10,24`). `SUB = randomUUID()`.
- Cases:
  1. No row returns `null`.
  2. Set `christmas` returns `christmas`, with one audit row of `{from: null, to: "christmas"}` where `org_id` is org A.
  3. Set again to `null` gives one more audit row `{from: "christmas", to: null}`, and there is still one `org_settings` row (upsert, not duplicate).
  4. Org isolation: org A set to `christmas`, org B read returns `null`. A write in B does not change A.
  5. Stored key not in the registry (insert raw `'easter'`) reads as `null`.
  6. Rollback: force a failure after the upsert, for example an audit insert failing on a bad actor, and assert that neither the row change nor an audit row persisted.
  7. A constraint rejection test for the bad format may go in schema-check or here.
  8. Optionally a concurrent first-write race test (see upsert section).

## Recommendations
1. Create `db/migrations/20261206150000_org_settings.sql` with the table above. Use a later timestamp than `20261206120000`.
2. Add an "Org settings (SIM-136, ...)" bullet to `db/migrations/README.md` after line 176, with the table, the null-means-off semantics, the "no seed, no trigger" note, the format-only check, and the rollback note (the previous image ignores the table).
3. Add the schema-check stage-1 assertion and a few constraint assertions (`scripts/schema-check.mjs:240-243`).
4. Server module `src/server/org-settings/` with `server-only`, `getSeason(db, scope)` (best-effort variant for `/api/me`) and `setSeason(db, scope, actorSub, season)` using `withTx`, the single-statement or locked read of the old value, the upsert and `writeAudit`.
5. Mirror the season key regex in `src/lib/season.ts` so the validator and the DB check agree. A key that passes the validator must pass the DB check, or a 500 results.

## Risks
- Race on the first write giving a wrong "old" in the audit meta (see upsert). Minor, admin-only.
- DB check and registry regex drift: a key valid in the registry but rejected by the check would give a 500 on PUT. Use one pattern and a test.
- The High path (migration) means the plan gate needs Ming's approval (ticket.md:52).
- `updated_by` as a plain uuid with no FK: acceptable and consistent with `rooms.disabled_by`, but nothing guarantees it references a real member.
- `/api/me` is on the auth critical path, so the extra read must never throw or add a notable delay (ticket.md:55).

## Open questions
- Should a PUT that sets the same value as the stored one still write an audit row and bump `updated_at`? (AC says "one audit row" per PUT, so the default would be yes.)
- Audit `entity_id`: the org id or null?
- Action name: `org_settings.season_set` versus `org.season_set`. No existing precedent for an org-level entity, so the planner should pick one.
- Season key style: lowercase letters, digits and underscore versus hyphen (the README mixes `builtin_key` with hyphens and `sprite_key` with dots). Pick one and write it into the check and the registry.
- Does `scripts/` contain a hard-coded migration list for `migrate:smoke` that also needs updating? I did not check it.
