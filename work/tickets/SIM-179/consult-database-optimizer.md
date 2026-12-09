# Consult — database-optimizer (SIM-179, 2026-12-09)

## Findings

Method: I read the ticket, the spec §4 rows (`docs/spec-v1.md` line 161 Announcement, line 162 AnnouncementDismissal), `db/migrations/README.md`, `20261209120000_points_ledger.sql`, `20261209130000_points_notifications.sql`, `20261203150000_notifications.sql` and `scripts/schema-check.mjs`. I could not run anything (read-only, no shell).

1. **Dismissals table, not a `members` column.** The spec keys closes by `sub` (line 162). The D86 super-admin grant has no member row, so `members.dismissed_announcement_id` cannot store its close. It would also make history counts a scan of `members`, and it would write to a hot `members` row. `notifications` (SIM-093 header) already records that `members` rows are locked `FOR UPDATE` by `deactivateMember`. A separate table with no FK to `members` avoids that lock interplay.
2. **Repo conventions the migration must follow** (README lines 6-16 and 23-31, checked by `schema-check` section 2 at lines 263-284):
   - Every table has `org_id uuid not null`.
   - Every FK is `foreign key (org_id, x) references t (org_id, id)`.
   - Every unique key and index except the `id` primary key leads with `org_id`.
   - Constraint names follow `<table>_<cols>_key|_fkey|_check`.
   - No `begin`/`commit`, no `concurrently`, and no `grant`.
   - Files start with `set local lock_timeout = '5s';`.
   - Section 2 runs on the real catalogue, so the new tables are covered automatically.
3. **Idempotency pattern.** `points_ledger` uses a unique `(org_id, member_id, source, ref)` key for D168. For announcements the spec says "request id (UUID, unique in the org)", so a plain `request_id uuid` column and `unique (org_id, request_id)` fit.
4. **Audit needs no DDL.** `audit_log` has `action` and `entity` as plain `text` with no check, `entity_id uuid` and `meta jsonb`. Use `action` = `announcement.publish` or `announcement.withdraw`, `entity` = `announcement`, `entity_id` = the announcement id, `meta` = `{id}`. `actor_sub` is a uuid, so `published_by` and `withdrawn_by` should also be `uuid` (no FK; orgs and some actors live outside `members`, as in `org_settings.updated_by`).

## Recommendations

**Migration file:** `db/migrations/20261209150000_announcements.sql`. It sorts after the latest, `20261209140000_map_items_decor.sql`. Expand-only: two new tables, no change to existing ones.

```sql
set local lock_timeout = '5s';
create table announcements (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  request_id uuid not null,
  title text not null,
  version_label text null,
  body text not null,
  published_by uuid not null,
  published_at timestamptz not null default now(),
  withdrawn_by uuid null,
  withdrawn_at timestamptz null,
  constraint announcements_pkey primary key (id),
  constraint announcements_org_id_key unique (org_id, id),
  constraint announcements_org_request_key unique (org_id, request_id),
  constraint announcements_title_check check (btrim(title) = title and normalize(title, NFC) = title
    and char_length(title) between 1 and 80),
  constraint announcements_version_check check (version_label is null or (btrim(version_label) = version_label
    and normalize(version_label, NFC) = version_label and char_length(version_label) between 1 and 20)),
  constraint announcements_body_check check (btrim(body) = body and normalize(body, NFC) = body
    and char_length(body) between 1 and 2000),
  constraint announcements_withdrawn_check check ((withdrawn_by is null) = (withdrawn_at is null))
);
create index announcements_org_published_idx on announcements (org_id, published_at desc, id desc);

create table announcement_dismissals (
  org_id uuid not null,
  announcement_id uuid not null,
  sub uuid not null,
  dismissed_at timestamptz not null default now(),
  constraint announcement_dismissals_pkey primary key (org_id, announcement_id, sub),
  constraint announcement_dismissals_announcement_fkey foreign key (org_id, announcement_id)
    references announcements (org_id, id)
);
```

- **Length checks use `char_length`.** That counts code points, which is what the spec says. The checks `btrim(x) = x` and `normalize(x, NFC) = x` mirror the `points_ledger_ref_check` style, and they enforce "stored text is trimmed NFC" even if the app is bypassed.
  - `normalize()` needs PG 13+ and a UTF8 database. Confirm that in the local `compose.dev.yml` and on the shared server.
  - `btrim` trims spaces only, while the validator trims all Unicode whitespace. The DB check is therefore a floor, not a replacement for `src/lib/validate/announcement.ts`.
  - Decide whether a body may contain newlines. The spec says lines starting "- " become a list, so it can. `btrim` leaves inner newlines alone, which is fine.
- **Primary key on dismissals.** Using `(org_id, announcement_id, sub)` as the primary key gives the "unique org + announcement + `sub`" rule and the close idempotency target (`insert ... on conflict do nothing`). No separate `id` column is needed. The schema-check section 2 rules do not require one.
- **Why no FK on `sub`.** `sub` has no FK to `members` because of D86. The announcement FK is composite and on `org_id`, so a dismissal can never cross orgs. A "foreign org id" close then gets a 404 from the service (missing announcement), not a 500.
- **Delete rules.** Leave the FK as NO ACTION, because announcements are never deleted. A close takes `KEY SHARE` on the announcement row. Withdraw updates only non-key columns, so the two lock modes are compatible and there is no new lock-order problem (the same reasoning as `seat_set_art` in the README).
- **Indexes.**
  - `announcements_org_published_idx` serves "current per org" (`order by published_at desc, id desc limit 1`) and history keyset pagination.
  - The current query must NOT filter `withdrawn_at is null`. Take the latest row, then test it. Otherwise an older announcement comes back after the latest is withdrawn (the acceptance criterion says it must not). A partial index is therefore not useful here.
  - History closed counts come from the dismissals primary key. Fetch the page of announcements first (limit N+1), then run `select announcement_id, count(*) from announcement_dismissals where org_id = $1 and announcement_id = any($2) group by 1`, or a lateral count. Both are index-only on the primary key. No count column and no extra index.
  - The caller's "closed?" check is a primary-key point lookup `(org_id, current_id, sub)`.
- **Append-only guard.** The spec says "never edited or deleted". Add a small trigger like `music_tracks_never_deleted_trg` (55000, named constraint). It would:
  - refuse delete and truncate on `announcements`;
  - refuse an update that changes anything except setting `withdrawn_by`/`withdrawn_at` once, from null to set.
  - Per the README, say in the header that a future org purge must drop or disable it. Keep it optional if the plan wants a smaller diff; the app-level rule is enough for acceptance. I recommend including it because D38 and the spec both say never deleted.
- **Concurrency (service, not DDL).** `published_at` is `now()`, which is the transaction start. Two concurrent publishes in one org could therefore order differently from commit order. Publish and withdraw should both take `pg_advisory_xact_lock(hashtext('announcements'), hashtext(org_id::text))` first, as `seat_sets_seed` does (SIM-150). That makes "latest" and the `not_current` check (409) race-free.
- **Publish idempotency.** Use `insert ... on conflict (org_id, request_id) do nothing returning *`, and select the existing row when nothing is returned. That returns the first result and writes no second audit row. Withdraw idempotency: `update ... where withdrawn_at is null`; write the audit row only when a row changed.
- **Header comment and README.** The migration header should state expand-only, "previous image ignores both tables", and the rollback note: forward-only, a later migration drops the tables. Add a README bullet after the SIM-178 bullet (README lines 265-275), in the existing style, and name the append-only trigger and the lock key.
- **`scripts/schema-check.mjs` updates.**
  - Add `1 later run applies announcements` next to the other "later run applies" checks (lines 236-259).
  - Add a new numbered section after 33 (points). Next free number is probably 34. Verify it. The section should:
    - assert both tables exist, using the `names`/`rows` helpers at lines 3326-3370;
    - assert the named constraints exist (pkey, `org_id_key`, `org_request_key`, the title/version/body/withdrawn checks, the dismissals pkey and fkey) and the index `announcements_org_published_idx` exists;
    - check the trigger names if you add the guard;
    - run the check inserts through the existing refusal helpers (`tx`/`refused`).
  - Section 2 (lines 263-284) already covers `org_id` NOT NULL, org-leading FKs and org-leading unique keys for the new tables.
  - Check `scripts/schema-check.test.ts` for any hard-coded table or migration list that needs the new names.
- **test:db** (new `src/server/announcements/announcements.db.test.ts`, patterned on `src/server/points/ledger.db.test.ts` and `src/server/notifications/notifications.db.test.ts`):
  - the migration applies, and the checks refuse an empty title, an 81-code-point title, an over-long version label (21), an empty body, a body over 2000, and a non-NFC value (23514, named constraint);
  - emoji or combining marks are counted as code points, not UTF-16 units;
  - a duplicate `(org_id, request_id)` is refused (23505), while the same request id in another org is allowed;
  - a duplicate dismissal is refused (23505), and `on conflict do nothing` makes a close idempotent;
  - a dismissal for an announcement in another org is refused (23503);
  - a dismissal with a `sub` that has no member row works (D86 case);
  - publish A, publish B, withdraw B leaves no current one and A does not return;
  - withdraw of a replaced one gives 409 `not_current`; a second withdraw writes no second audit row;
  - closing a non-current announcement succeeds and changes nothing visible;
  - after a new publish the caller sees the new one;
  - history is newest first, counts are per announcement, never leak across orgs, and keyset pagination is stable with equal `published_at`;
  - R6: an id from another org answers 404 for withdraw and close;
  - the append-only trigger (if added) refuses delete, truncate and edits to title/body;
  - concurrent publishes with the same request id give one row, and two publishes at once give a deterministic current one;
  - R7 and R6 route tests (Admin only, D86 grant, 403 before any write) belong in the server and route tests, not the DB tests.

## Risks

- High path (migration), so plan approval is needed.
- `normalize(..., NFC)` requires PG 13+ on a UTF8 database. A check that fails at apply time on the shared server would abort the deploy.
- If the DB `btrim` check and the validator's trim differ (whitespace classes), valid-looking input could reach the DB and fail with 23514 instead of 422. The service must validate first and map any residual 23514 to 422, as the music code does.
- Without the advisory lock, concurrent publishes can give an unexpected "current" or a wrong `not_current` answer.
- OQ-166 to OQ-176 defaults may still change (OQ-169 edit or expiry and OQ-170 content would change the schema shape). Check the decision log before approving the plan. A `severity` or `expires_at` column can be added later as an expand-only migration.
- Closed counts include accounts that later leave the org. This is acceptable ("no names") but should be stated in the UI copy.
- Dismissals are never read for authorization, and `sub` is taken from the verified token only.

## Open questions

1. Add the append-only trigger now, or rely on app code (smaller diff)? I recommend the trigger.
2. Should a repeated publish with the same request id but different content return the first row silently, or give 409/422? The spec only requires "returns the first result". D168 usage elsewhere returns the first row.
3. Does the shared Postgres use a UTF8 database (and PG 13+)? This is needed for `normalize()`.
4. Should the dismissals primary key include `sub` as `uuid`? Confirm that Identity `sub` is a UUID for all accounts, including the D86 super-admin grant. If not, use `text` with a format check, as `points_ledger.actor` does.
5. Is "latest by published at" also to be used for a future ticket that adds scheduled publish? If so, `published_at` would need to be set by the service and not default to `now()`.
