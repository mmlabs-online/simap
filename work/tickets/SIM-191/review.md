## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
Throwaway Postgres 16 (`initdb -E UTF8 --locale=C.UTF-8`, data dir `/var/lib/postgresql/sim191-review`, port 55531),
`pnpm migrate` applied every migration through `20261211110000_points_checkin_rule` (1 ms). Server stopped and data dir
deleted afterwards.
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0 (route types generated)
- `pnpm check:layers` — "check-layers: 2079 files, no violations"
- `pnpm test` — Test Files 813 passed | 1 skipped (814); Tests 8299 passed | 7 skipped (8306)
- `pnpm build` — exit 0
- `pnpm test:db` — Test Files 66 passed (66); Tests 1058 passed (1058)
- `pnpm schema:check` — "schema check ok"; new lines pass: checkin insert + pair, second checkin 23505
  (`points_ledger_org_member_source_ref_key`), reverse once / second 23505, defaults, checkin points 0 / 1001 refused
- `pnpm migrate:smoke` — "migrate smoke ok"
- Previous image on the widened schema (R2): `origin/main` tree + this migration, its `test:db` against the same DB —
  1046 passed, 1 failed: `points.db.test.ts` "insert (org_id) returning *: columns equal POINTS_DEFAULTS and the column
  map" (the old test asserts the exact column list; the two new columns are the expected difference). Old settings
  read/write, history, presence check-in and auto-grant tests all pass on the new schema.
- impl-log numbers match the reviewer's runs.

### Acceptance criteria
- [x] Rule on: first check-in writes one `checkin` row (ref = work date); early writes `checkin` + `checkin_early`;
  second check-in that day writes nothing — evidence: `auto.db.test.ts` › first check-in rule (a), (b), (c), (d), (h);
  `presence.ts:226` (self, inside `decision === "insert"`), `presence.ts:317-322` (provider, `workDateUtc7(at) === today`).
- [x] Rule off (default) unchanged — evidence: existing early-rule cases green; (e) "first off (default) -> checkin_early
  only"; defaults `checkin_on = false` in schema:check and `settings.test.ts`.
- [x] Settings API reads/writes `checkinOn`/`checkinPoints` in range; R6; R7 — evidence: `validate/points.test.ts`
  (14 keys ok, one-of-two 400, ranges 0/1001/1.5 → points); `admin-points-routes.test.ts` (14 → 200, 15 → 400,
  `checkinPoints: 0` → 422 `invalid_points`); `settings-write.db.test.ts` (14-key save keeps 7, 16-key save writes and
  audits the diff, other org unchanged); route file not changed; schema:check range refusals.
- [x] No API, list or report exposes check-in times or who checked in; date only — evidence: `history.db.test.ts`
  "a checkin row has the work date only" (createdAt null, no `ref`, no "17:00" in body); `auto.db.test.ts` (a)/(b)
  `created_at` = `2026-12-08T17:00:00.000Z` (work-date start); `server/points/history.ts:28-34` uses
  `WORK_DATE_SOURCES` for both `work_date` and the null `created_at`; ordering `created_at desc, id desc` with uuid ids
  puts both check-in rows at the day start, so order reveals no time; ledger ids are `gen_random_uuid()`; no
  `checked_in_at` in the diff of `src/app/api/points/**` / `src/server/points/**`; `points_auto_failed` log has no ids or
  times; ranking/balance only sum amounts.
- [x] Previous image keeps working (expand only) — evidence: migration is a superset check (same name) + two
  `add column ... not null default <constant>` + a new check; old-image `test:db` run above; old UI `readSettings`
  reads only its 14 keys and ignores extras; old settings update writes only its 14 columns.

Ming verification after merge (from plan): on a dev/staging org, turn the rule on via `PUT /api/admin/points/settings`,
check in before and after the cutoff on two days, confirm history rows show dates only; optionally roll back once and
confirm the old history renders.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `server/points/settings-write.ts` imports the `PointsSettingsPut` type from `@/lib/validate`
(server → lib, allowed). R2: expand-only, new file, no applied migration edited, timestamp sorts last on `origin/main`.
R4: out-of-plan `src/app/api/points/points-routes.test.ts` justified in impl-log (mock needs the two new keys);
`work/ming-todo.md` / `ticket.md` are workflow bookkeeping. R6: grants run in the scoped check-in transaction via
`orgQuery`. R7: no new 401/403; `grantAuto` returns no HTTP code.

### Blockers from review agents
None.

### Nits (do not block)
- During a rolling deploy a new browser tab against an old server sends 16 keys and gets 400 until the old instance is
  gone; transient and the reverse direction (old tab → new server) is handled. No action needed.
- `auto.db.test.ts` (f) covers the deactivated member through the provider refusal (`inactive_member`), not through
  `grantCore`'s member check; the latter is already covered by the early-rule tests.
- The previous image shows an empty source label for a `checkin` row after a rollback (accepted in the plan).

### Follow-ups (out of scope)
- SIM-192: toggle UI and final copy for the rule; keep `sources.checkin` and `history.otherSource` (also for SIM-190).
