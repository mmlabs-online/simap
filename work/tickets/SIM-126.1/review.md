Verdict: PASS
## Attempt 1 — 2026-12-03

Scope judged: the approved plan (Ming, 2026-12-03, M-139), diff `origin/main...HEAD` on `claude/tender-gates-v0w1zy`
(origin/main fetched; branch is not behind it).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1419 files)
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit)
- `pnpm check:layers` — exit 0, "check-layers: 1363 files, no violations"
- `pnpm test` — exit 0, "Test Files 530 passed | 1 skipped (531); Tests 5307 passed | 7 skipped (5314)"
- `pnpm build` — exit 0
- DB checks, run by the reviewer against a throwaway local Postgres 16 cluster (temp dir outside the repo, port 55439;
  stopped and deleted afterwards):
  - `pnpm migrate` — exit 0, "applied 20261204090000_notification_device_import (2 ms)" after all earlier files
  - `pnpm schema:check` — exit 0, "pass: 23 device_import_assigned accepted", "pass: 23 every previous kind still
    accepted", "pass: 23 unknown kind still refused (23514 notifications_kind_check)", "schema check ok"
  - `pnpm migrate:smoke` — exit 0, "migrate smoke ok"
  - `pnpm test:db` — exit 0, "Test Files 35 passed (35); Tests 566 passed (566)"; `import-confirm.db.test.ts` alone:
    13 passed (13)
- All of these match the impl-log numbers.

### Acceptance criteria
- [x] Only an Admin (incl. D86) confirms; Manager/User → 422 `not_allowed` before any write — evidence:
  `src/app/api/devices/import/route.ts:14` (gate is the first line, before the pool and `readBytes`);
  `import-routes.test.ts` › "confirm: User and Manager get 422 not_allowed with no database access and the body
  unread", › "confirm: Admin and the D86 grant pass the gate (503 without a database)", › "no Authorization -> 401 on
  every handler", › "handlers are wrapped (WITH_AUTH_MARK)" (l.239 covers CONFIRM) — pass.
- [x] One transaction or none; row error → 422 `import_invalid`, nothing written; unique race → 409 after rollback —
  evidence: `src/server/devices/import.ts` `confirmImport` (everything inside `inTx`, `throw abort(422,
  "import_invalid")` before any insert); DB tests "Admin confirm creates every row…", "any row error at confirm time ->
  422 import_invalid; devices, device audit rows and notifications unchanged", "a concurrent single create of the same
  inventory_no -> 409 inventory_number_taken; nothing from the file written" — pass.
- [x] Active-member owner assigns as DEV-07 (secondary, no seat, expiry and note); otherwise inventory; member
  deactivated since the dry run → inventory with warning in 201 — evidence: DB tests "Admin confirm creates every row…"
  (role `secondary`, `seat_id` null), "member deactivated after the dry run -> inventory, owner_not_found (+ no_owner)
  warnings in the 201 report"; `device-import.test.ts` "final rows: matched owner…", "final rows: D129 duplicate…";
  DB test "stored values: D129 duplicate mac/serial and no-owner expiry/note are null in devices" — pass.
- [x] One `device.create` per device and one `device.assign` per assigned device; DEV-11 shows create before assign —
  evidence: DB tests "audit: …meta as createDevice/assignDevice, actor_sub = importer" (meta matches
  `src/server/devices/devices.ts:422` and `:547-552`), "DEV-11 history pages assign then create (limit 1 cursor);
  holder_since = the assign row" — pass.
- [x] One notification per receiving member other than the importer, linking to My devices — evidence: DB test
  "notifications: one device_import_assigned per receiving member with count and first device; none for a
  self-assigning importer; a super-admin importer notifies every receiver"; `notifications-state.test.ts`
  "device_import_assigned links to the portal devices tab"; `notifications.test.ts` "deviceImportAssigned…",
  "toNotificationDto keeps a positive integer count only…" — pass.
- [x] Migration expand-only (old kinds pass, unknown rejected) with README rollback note — evidence: schema-check
  section 23 (above); `db/migrations/README.md:149-152` — pass.
- [x] Plan extras: concurrency/D-3 (DB tests "two confirms of the same file in parallel…", "import lock held… -> 409
  import_busy", "member row locked… -> 409 import_busy"; `pg-error.test.ts` "maps 55P03 to lock and 57014 to
  statement…"), R6 (DB test "another org's member email does not assign and its inventory_no does not conflict"),
  1,000-row size (DB test, 2,000 audit rows, 3 notifications) — pass.

Ming verification after merge: none (plan says the page is SIM-126.2).

### R2 / migration review (High path)
- `db/migrations/20261204090000_notification_device_import.sql` is new (`git diff --name-status`: `A`); no applied
  migration is edited (only `README.md` is modified under `db/migrations/`).
- It sorts after the latest file on main (`20261203200000_seat_set_art.sql`).
- The new check lists exactly the 11 kinds of `20261203150000_notifications.sql:18-21` plus `device_import_assigned`
  (no other migration touched that constraint). It is a strict superset, so it is expand-only, and the previous image
  never writes the new kind. Rollback note present.
- `set local lock_timeout = '5s'` bounds the ACCESS EXCLUSIVE wait on `notifications`; no `begin`/`commit` (runner
  wraps the file).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: only `src/app/api/devices/import/route.ts` imports `@/server/**`; `check:layers` clean; new server code keeps
  `import "server-only"`.
- R2: see above.
- R3: no new env; `IMPORT_TX_LIMITS` is a code constant (A7); no logging added.
- R4: every changed code file is in the plan's file list; work files are loop bookkeeping (board, ming-todo M-139,
  ticket/plan/consults/impl-log).
- R6: every new query goes through `orgQuery` with the `(select $1::uuid as org_id) o … where o.org_id = $1::uuid`
  guard; owners come from org-scoped `members` (FK `(org_id, owner_id)` also pins them); `members.tier` not read.
- R7: 401/403 only from `withAuth`; the gate returns 422; all domain refusals (409/422/503) come after rollback.
- R5: green checks; new logic has unit and DB tests.
- Security: the three insert SQL strings are module constants; every CSV value is a bound array element; the only
  interpolations remain slice 1's fixed `taken` column union and the constant lock clause.

### Blockers from review agents
To be filled by the orchestrator (security-review trigger: `src/server/`, `db/`, `**/*.sql`).

### Nits (do not block)
- `src/server/devices/import.ts` `confirmImport` return: `out.status as 409 | 422` casts away `404` from
  `Refusal["status"]`; correct today (no path inside the transaction refuses 404), but a narrowing check would keep it
  honest if one is added later.
- `if (rows.length === 0) return report;` in `confirmImport` is unreachable in practice (phase 1 refuses an empty file
  and any error aborts first); harmless.

### Follow-ups (out of scope)
- SIM-126.2: disable the confirm button while the request runs; re-run the dry run on `import_invalid`; render
  `import_busy` copy.
- `src/lib/csv/parse.ts` doc comment nit (plan A8) still open.
- SIM-127 edits the same notification files and will add another kind migration; it should start from this merged
  state and copy the full kind list again.
