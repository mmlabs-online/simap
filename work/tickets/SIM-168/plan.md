Status: READY

# Plan — SIM-168: Missions schema: missions and mission claims

## Scope summary
- `docs/spec-v1.md` §4 (line 163): "| Mission (PTS-06, D163, D165) | org, title, description, external link (optional,
  `https` only), reward points, max claimants (optional), due date (optional), status (open / closed), created by
  (member), created at, closed at | Created by a Manager+ within the Admin's limits. Never deleted; closed instead. |"
- `docs/spec-v1.md` §4 (line 164): "| MissionClaim (PTS-06) | org, mission, member, status (pending / approved /
  rejected / withdrawn), note, decided by, decided at, created at | Unique (org, mission, member) (OQ-150). An approval
  writes one `mission` ledger row with ref = claim id. |"
- PTS-06 (lines 2105–2118): "title (1–100), description (≤ 1,000), optional external link (`https` only …), reward
  points (within the creator's per-grant cap), optional max claimants and due date. The creator edits or closes it;
  missions are never deleted." / "one per member per mission; the creator cannot claim their own mission; a full or
  closed mission or one past its due date refuses with 409 `mission_closed`" / "The creator (or any Admin) sees pending
  claims per mission …" / "Claims stay decidable after the mission closes." / "The Missions list shows the creator a
  count of claims waiting for them".
- PTS-10 (line 2164): "Unit tests cover … the R6 points rule (another org's member, mission or ledger id answers 404)."
- OQ-150 (line 2769, answered by D167): "one claim per member per mission (no repeats), the creator cannot claim, a
  mission past its due date or at max claimants refuses new claims, pending claims stay decidable after close,
  rejection note optional."
- `work/decisions.md` D163 (Managers create missions within Admin limits), D165 (external link, **Done**, bulk
  approval), D167 (OQ-136…OQ-151 defaults). CLAUDE.md R2 (forward-only, expand then contract), R6 (`org_id`, scoped
  queries, composite org FKs).
- Ticket scope: migration with both tables, the listed DB checks, unique (org, mission, member), FKs including
  `org_id`, indexes for the open list / a member's own claims / pending claims per mission, `schema:check` updated,
  org-scoped server read helpers. Out of scope: routes, UI, ledger writes (SIM-169, SIM-170).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The migration applies forward-only on a copy of the current schema; the previous image keeps working (expand only). | Diff shows one new file `db/migrations/20261210090000_missions.sql` with only `create table` / `create index` (no `alter`/`drop` of existing objects). `pnpm schema:check` section 1 "later run applies missions" passes and "second run is up to date" stays green; `pnpm test:db` (CI) builds its throwaway DB through the migrator. |
| 2 | Every check and the unique (org, mission, member) key reject bad rows in `test:db`. | `pnpm test:db` › `src/server/points/missions.db.test.ts` › describe "missions constraints (db)" and "mission_claims constraints (db)": each case asserts SQLSTATE + constraint name (list under Tests). |
| 3 | Every table has `org_id`, and cross-org references are impossible by foreign key. | `pnpm schema:check` sections 2 ("every table has org_id not null", "every FK includes org_id on both sides", "every unique key/index … includes org_id") pass with the new tables; `missions.db.test.ts` › "cross-org references (db)" asserts 23503 with `missions_created_by_fkey`, `mission_claims_mission_fkey`, `mission_claims_member_fkey`, `mission_claims_decided_by_fkey`. |
| 4 | `pnpm schema:check` passes against the new schema. | Run `pnpm migrate && pnpm schema:check` against the local compose DB; new section 35 lines all `pass`. |

## Ming verification after merge
None (no route or UI; the migration runs at deploy like every other one).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261210090000_missions.sql` | Create: `missions`, `mission_claims`, their constraints and 4 indexes | Ticket scope (schema) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Add one bullet after the SIM-178 bullet (line 275) describing the migration, expand-only and rollback note | Repo convention (every migration has a README bullet, lines 246–275) | No (docs; under `db/` but not `*.sql`) |
| `scripts/schema-check.mjs` | (a) after line 259 add `"1 later run applies missions"`; (b) new section `// 35 missions (SIM-168)` between line 3649 and `// extras` (line 3651) | Ticket scope "`schema:check` updated" | No |
| `src/server/points/missions-sql.ts` | Create: org-scoped read helpers + shared SQL fragments for SIM-169 | Ticket scope "Server read helpers (org-scoped)" | No (`src/server/points/**` is not a High path) |
| `src/server/points/missions.db.test.ts` | Create: constraint, uniqueness, cross-org FK and helper tests (test:db) | AC 2, AC 3, R5 | No |

No other file. In particular: no change to `notifications_kind_check` (mission kinds, if any, belong to SIM-169; OQ-142
says no per-claim notification), no `src/lib/validate/missions.ts` (SIM-169), no seeder change.

## Data model / migration
File `db/migrations/20261210090000_missions.sql` (timestamp after the latest `20261209140000_map_items_decor.sql`).
Style copied from `20261209120000_points_ledger.sql` lines 1–42: header comment (ticket, spec ids PTS-06/PTS-10, D163,
D165, D167, OQ-150; "Expand-only: two new tables, the previous image never reads them"; UTC+7 note for `due_date`;
"Rollback: none (forward-only); if withdrawn, a later migration drops `mission_claims` then `missions`"), then
`set local lock_timeout = '5s';`, all constraints named and inline.

**missions**
| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | not null | `gen_random_uuid()` |
| org_id | uuid | not null | — |
| title | text | not null | — |
| description | text | not null | `''` |
| link | text | null | — |
| reward_points | integer | not null | — |
| max_claimants | integer | null | — (null = no limit) |
| due_date | date | null | — (UTC+7 calendar day, inclusive, D35) |
| status | text | not null | `'open'` |
| created_by | uuid | not null | — (members.id) |
| created_at | timestamptz | not null | `now()` |
| closed_at | timestamptz | null | — |

Constraints:
- `missions_pkey primary key (id)`
- `missions_org_id_key unique (org_id, id)` (target of the claims FK, init.sql rule)
- `missions_created_by_fkey foreign key (org_id, created_by) references members (org_id, id)` (no ON DELETE = restrict, as the ledger)
- `missions_title_check check (btrim(title) = title and char_length(title) between 1 and 100)`
- `missions_description_check check (char_length(description) <= 1000)`
- `missions_link_check check (link is null or (link ~ '^https://[^[:space:]]+$' and char_length(link) <= 2048))`
- `missions_reward_check check (reward_points between 1 and 1000)` (1000 = the `points_settings` cap maximum, ledger migration lines 101–104; the per-creator cap stays an API check)
- `missions_max_claimants_check check (max_claimants is null or max_claimants >= 1)`
- `missions_status_check check (status in ('open', 'closed'))`
- `missions_closed_check check ((status = 'closed') = (closed_at is not null))`

**mission_claims**
| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | not null | `gen_random_uuid()` (the ledger `ref` on approval) |
| org_id | uuid | not null | — |
| mission_id | uuid | not null | — |
| member_id | uuid | not null | — |
| status | text | not null | `'pending'` |
| note | text | null | — |
| decided_by | uuid | null | — (members.id; null for a memberless D86 super-admin decider, as `seat_requests.decided_by_id`) |
| decided_at | timestamptz | null | — |
| created_at | timestamptz | not null | `now()` |

Constraints:
- `mission_claims_pkey primary key (id)`
- `mission_claims_org_id_key unique (org_id, id)`
- `mission_claims_org_mission_member_key unique (org_id, mission_id, member_id)` (OQ-150; withdrawn rows keep the key)
- `mission_claims_mission_fkey foreign key (org_id, mission_id) references missions (org_id, id)`
- `mission_claims_member_fkey foreign key (org_id, member_id) references members (org_id, id)`
- `mission_claims_decided_by_fkey foreign key (org_id, decided_by) references members (org_id, id)` (MATCH SIMPLE: a null `decided_by` skips the check, as in init.sql line 161)
- `mission_claims_status_check check (status in ('pending', 'approved', 'rejected', 'withdrawn'))`
- `mission_claims_note_check check (note is null or (btrim(note) = note and char_length(note) between 1 and 200))`
- `mission_claims_decided_check check ((status in ('approved', 'rejected')) = (decided_at is not null) and (decided_by is null or decided_at is not null))` — a decided claim has a time; a pending or withdrawn claim has neither time nor decider.

Indexes (named like `20261209120000` lines 45–50):
- `missions_org_open_idx on missions (org_id, created_at desc, id desc) where status = 'open'` — open list, newest first, keyset.
- `missions_org_created_by_idx on missions (org_id, created_by)` — creator's waiting count joins claims to the creator's missions.
- `mission_claims_org_member_idx on mission_claims (org_id, member_id, created_at desc, id desc)` — a member's own claims (keyset) and the caller's claim per mission in the open list.
- `mission_claims_org_mission_pending_idx on mission_claims (org_id, mission_id, created_at, id) where status = 'pending'` — pending claims per mission and the waiting count.
- Comment in the SQL: the unique key's `(org_id, mission_id)` prefix serves the taken count (pending + approved) toward `max_claimants`; no index on `decided_by` (never queried from that side).

No trigger, no change to an existing table. Downgrade: none (forward-only, R2); rolling the app back needs nothing.

## API contract
None (no endpoint; SIM-169).

## Tests to write
All in `src/server/points/missions.db.test.ts` (test:db; harness as `points.db.test.ts` lines 1–78: `testPool`,
`assertTestDb`, `newOrg`, `addMember`, a local `expectRefused(p, code, constraint)`, small `insertMission` /
`insertClaim` helpers with valid defaults).

| Test (file › name) | Covers |
|---|---|
| missions.db.test.ts › missions constraints › title '' , 101 chars, ' padded' -> missions_title_check; 100 chars with Vietnamese diacritics ("Khảo sát …") accepted | title 1–100, code-point counting, diacritics (Domain focus) |
| › description 1,001 chars -> missions_description_check; 1,000 and '' accepted | description ≤ 1,000 |
| › link 'http://x', 'https://', 'https://a b', 'javascript:alert(1)', 2,049 chars -> missions_link_check; null and 'https://forms.example/x?y=1' accepted | https only |
| › reward 0 and 1001 -> missions_reward_check; 1 and 1000 accepted | reward ≥ 1 (sanity cap) |
| › max_claimants 0 -> missions_max_claimants_check; null and 1 accepted | max ≥ 1 when set |
| › status 'draft' -> missions_status_check | status values |
| › closed without closed_at, open with closed_at -> missions_closed_check | closed consistency |
| missions.db.test.ts › mission_claims constraints › status 'done' -> mission_claims_status_check | claim status values |
| › note '', ' x', 201 chars -> mission_claims_note_check; null and 200 chars accepted | note bounds |
| › approved without decided_at; pending with decided_at; withdrawn with decided_by -> mission_claims_decided_check; approved with decided_at and null decided_by accepted (memberless super-admin) | decided consistency |
| › same (org, mission, member) twice (second one after the first is withdrawn too) -> 23505 mission_claims_org_mission_member_key; same member on another mission accepted | OQ-150 unique key |
| missions.db.test.ts › cross-org references › mission.created_by = org B member -> 23503 missions_created_by_fkey; claim with org B mission -> mission_claims_mission_fkey; claim with org B member -> mission_claims_member_fkey; decided_by = org B member -> mission_claims_decided_by_fkey | AC 3, R6 |
| missions.db.test.ts › helpers › listOpenMissions: only open missions of the scope org, newest first, keyset `before` + `limit` (limit+1 probe, nextCursor null on the last page), `myClaim` of the given member, `takenCount` counts pending + approved only, `acceptsClaims` false when full, past due (due_date < UTC+7 today from the `now` argument; due today is still open; `2026-12-09T17:00Z` is already the next UTC+7 day) | read helper, UTC vs UTC+7, pagination bounds |
| › readMission: returns a closed mission too; another org's id -> null | R6 (PTS-10: other org's mission -> 404 in SIM-169) |
| › listMyClaims: only the member's claims in the scope org, newest first, with mission title and status, keyset paged | own claims |
| › listPendingClaims: only pending claims of that mission, oldest first, with member display name; another org's mission id -> [] | pending per mission |
| › countWaitingForCreator: counts pending claims on missions created by the member (open and closed), not other creators', not another org's | waiting count (OQ-142) |

`scripts/schema-check.mjs` section 35 (scripted, not Vitest): tables exist (`pg_class` relkind `r`), the 19
constraint names above exist (10 on `missions`, 9 on `mission_claims`) (`pg_constraint`), the 4 index names exist (`pg_indexes`), plus one refusal per table
proving the migration on a real schema (title '' -> `missions_title_check`, duplicate claim -> 23505
`mission_claims_org_mission_member_key`, org B member as `created_by` -> 23503 `missions_created_by_fkey`), using
`tx(…, false)` and `refused(…)` (lines 331–347) and `seedRows(B)` as section 33 does. The full refusal matrix lives in
test:db (AC 2) to avoid duplicating ~100 lines.

## Approach
1. Write the migration exactly as in *Data model* (R2: new objects only, so the previous image is unaffected; R6:
   `org_id` on both tables, every FK composite with `org_id` first, every unique key starts with `org_id`, which
   section 2 of schema-check already asserts).
2. `db/migrations/README.md`: one bullet in the style of lines 246–257 (tables, checks, unique key, indexes, "never
   deleted, closed instead" is API-enforced, creator-cannot-claim and max-claimants are API-enforced, expand-only,
   rollback note).
3. `src/server/points/missions-sql.ts`:
   - First line `import "server-only"`; imports `orgQuery, type OrgScope` from `@/server/http/org-scope`, `ISO` from
     `@/server/requests/requests` (as `history.ts` line 6), `workDateUtc7` from `@/lib/presence/work-date`;
     `type Db` as `history.ts` line 16; `PageQuery` / `PointsPage` imported from `@/server/points/history`
     (lines 24–25) so SIM-169 uses one paging shape. R1: server → server, lib only.
   - Exported SQL fragments for SIM-169 reuse (no `select *`): `MISSION_COLUMNS` (alias `m`, ISO timestamps,
     `to_char(m.due_date, 'YYYY-MM-DD')`, creator display name via join on `(org_id, id)`), `TAKEN_COUNT_SQL`
     (`(select count(*) from mission_claims t where t.org_id = m.org_id and t.mission_id = m.id and t.status in
     ('pending','approved'))`) and `acceptsClaimsSql(todayParam)` (`m.status = 'open' and (m.due_date is null or
     m.due_date >= $n::date) and (m.max_claimants is null or <taken> < m.max_claimants)`). SIM-169 reuses these
     under `select … for update` of the mission row when inserting a claim (race on max claimants, consult Risks).
   - Types: `MissionStatus`, `ClaimStatus` string unions; `Mission` (camelCase: id, title, description, link,
     rewardPoints, maxClaimants, dueDate, status, createdBy `{ id, displayName }`, createdAt, closedAt, takenCount,
     acceptsClaims); `MissionListItem = Mission & { myClaim: { id; status } | null }`; `MyClaim` (id, status, note,
     createdAt, decidedAt, mission `{ id, title, status, rewardPoints }`); `PendingClaim` (id, member
     `{ id, displayName }`, createdAt).
   - Functions (every query `where <alias>.org_id = $1 …` through `orgQuery`; joins on `org_id` too):
     `readMission(db, scope, id, now = new Date())`, `listOpenMissions(db, scope, memberId | null, q: PageQuery, now
     = new Date())` (keyset on `(created_at, id)` desc as `history.ts` lines 79–81; `memberId` null = memberless
     super-admin, `myClaim` null), `listMyClaims(db, scope, memberId, q)`, `listPendingClaims(db, scope,
     missionId)` (oldest first; bounded by the org's member count because of the unique key), and
     `countWaitingForCreator(db, scope, memberId)`. No writes, no points-off check (SIM-169 does both, as
     `history.ts` does for its reads).
4. `src/server/points/missions.db.test.ts` per *Tests*.
5. `scripts/schema-check.mjs`: line-259 migrator assertion and section 35.
6. Run Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`) and, against
   the local compose DB, `pnpm migrate`, `pnpm schema:check`, `pnpm test:db`; record results in impl-log.

Rules: R1 (helpers in `src/server/**` with `server-only`, no route), R2 (forward-only, expand-only), R3 (no config),
R5 (tests above), R6 (org_id + composite FKs + `orgQuery`), R7 (n/a, no route).

## Specialist input used
From `consult-database-optimizer.md`:
- Adopted: migration style and naming; `missions_org_id_key` as FK target; composite FKs; title btrim + 1–100;
  description not null default `''` (open question 1 default); link regex stricter than `push_subscriptions`
  (`[^[:space:]]` used instead of `\s`, same meaning, no escaping doubt) plus 2,048 bound; reward 1..1000 (OQ 4);
  `missions_closed_check` (OQ 6); `due_date date` UTC+7 inclusive (OQ 3); claims `id` uuid as ledger ref; note 1..200
  (OQ 4); unique key keeps withdrawn rows (OQ 2); `decided_by` as member id with composite FK (OQ 7);
  creator-cannot-claim, full/closed/past-due and max-claimant race API-only (OQ 5, Risks), flagged for SIM-169; no
  append-only or delete trigger (Risks); the 4 index shapes; helper list and file; `seedRows(B)` cross-org pattern;
  the migrator "later run applies" line.
- Changed: `mission_claims_decided_check` allows `decided_by` null on an approved/rejected claim, because a D86
  super-admin without a member row may decide as "any Admin" and existing code writes `decided_by_id = actor?.id ??
  null` (`src/server/requests/requests.ts` line 238). The consultant's `(decided_by is null) = (decided_at is null)`
  would refuse that.
- Changed: open-list index without `due_date nulls last` — the list is ordered newest first (`created_at desc, id
  desc`) so the keyset stays simple and matches `history.ts`; see Assumptions.
- Changed: the full refusal matrix goes into `missions.db.test.ts` (the AC says `test:db`); schema-check section 35
  keeps existence checks plus one refusal per constraint kind, instead of the whole matrix twice.
- Rejected: none otherwise.

## Assumptions
1. **Re-claim after withdraw is not allowed** (consultant OQ 2, OQ-150 "no repeats"): the withdrawn row keeps the
   unique key. The schema does not lock this in: if Ming prefers re-claim, SIM-169 flips the withdrawn row back to
   `pending` with no migration change. Ming may override in the batch round.
2. **Open-list order is newest first** (`created_at desc, id desc`). If SIM-169/SIM-170 want due-soonest first, it
   is an index-only change in a later migration.
3. **A memberless D86 super-admin cannot create a mission** (`created_by` is a member, spec §4 "created by
   (member)"); SIM-169 answers 422 `no_linked_member` as `requests.ts` line 125 does. Such an Admin can still decide
   claims (`decided_by` null; the ledger row's `actor` holds the sub).
4. Reward upper bound 1000 in the DB is a sanity limit equal to the highest allowed `points_settings` cap; the
   per-creator cap stays an API check (SIM-169).
5. Creator-cannot-claim, max claimants, closed and past-due refusals, claim status transitions (no change after
   approved/rejected) and "never deleted" are API-only (SIM-169). The max-claimants race needs `select … for update`
   on the mission row in SIM-169 (flag in its plan).
6. `due_date` is a UTC+7 calendar date and inclusive: a claim is refused once `workDateUtc7(now) > due_date`.
7. `description` is not trimmed by the DB (multi-line text); the API trims it. Title and note are trimmed by check.
8. Cancelling a removed member's pending claims (as `members/manage.ts` lines 484–499 do for requests) is not in this
   ticket; follow-up for SIM-169 or a later ticket.
9. Hotspots: `scripts/schema-check.mjs` and `db/migrations/README.md` were last changed by SIM-178 (board line 352: DONE;
   its migration and README bullet are already in this worktree's base). Expect a rebase if SIM-178's
   PR changes before merge. SIM-171 and SIM-175 (BACKLOG) will add sections 36+ to the same file later.
10. Size: ~70 SQL lines, ~170 helper lines, ~15 README lines, ~60 schema-check lines; the rest (~250) is tests. Over
    the ~400-line guide only because of tests; one implement/review cycle, so no split.

## Blocking questions
None. (All rule choices are answered by D167 / OQ-150 defaults; the non-blocking choices Ming may override in the
batch round are Assumptions 1–3.)

## Split proposal
None.
