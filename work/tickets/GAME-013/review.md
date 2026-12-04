# Review — GAME-013

## Attempt 1 — 2026-12-04
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track). High tier (migration); plan approved by Ming with A1–A9.

### Checks (run by reviewer)
Host Postgres 16 cluster started with `pg_ctlcluster 16 main start` and stopped afterwards. The implementer's `simap`
password is not recorded anywhere, so I used a temporary local role and database (`simap_review`, random password held
only in the scratchpad). I dropped both after the run. No `.env*` value was read (`.env.local` does not exist).
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1349 files, no violations".
- `pnpm test`: exit 0, "Test Files 536 passed | 1 skipped (537), Tests 5358 passed | 7 skipped (5365)". The new
  `seed.test.ts`, `character-options-seed.test.ts` and `check-tokens` tests also ran on their own: 3 files, 22 tests passed.
- `pnpm build`: exit 0, "Compiled successfully".
- `pnpm migrate` (fresh DB, every migration): exit 0, "... applied 20261203150000_notifications, applied
  20261204180000_character_options (18 ms)".
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok".
- `pnpm schema:check`: exit 0, "schema check ok". All 12 stage-21 lines pass, and every earlier stage, including the
  `members_pixel_look_check` cases, still passes.
- `pnpm test:db`: exit 0 on two full runs, "Tests 521 passed (521)". `character-options.db.test.ts`: 8/8 passed. An
  earlier run with a non-superuser role failed `rooms/disable.db.test.ts` ("permission denied to set parameter
  session_replication_role"). That failure came from my test environment, not the ticket: the test needs superuser, as
  the implementer's `simap` role is.

### Acceptance criteria
- [x] 1 Forward-only; the previous image keeps working. Evidence: the migration only creates 3 tables, 2 unique indexes,
  2 functions and 1 trigger, adds the nullable `pixel_look_v2` with no default and one check, and runs the backfill
  (`20261204180000_character_options.sql:7-126`). It has no drop, rename, retype or default change, and
  `pixel_look` and `members_pixel_look_check` are untouched. `lock_timeout` is at line 4. The schema-check
  "previous-image member insert (old columns only) succeeds and seeds the org" passes, as does the db test "a member
  insert with only the old columns succeeds and seeds". No server code uses `select *` on members.
- [x] 2 Every existing and new org gets the seed. Evidence: stage 21 "every pre-existing org (union of org tables) and
  oldRoomOrg / stage2Org have a marker and the full seed" passes. `oldRoomOrg` has only rooms and seats and exists
  before the migration, so this covers the backfill path. The db test "seeds a new org on its first member" passes.
  The backfill union (lines 117-126) is the `map_items` union plus `map_item_catalogs`.
- [x] 3 Index looks map 1:1 to seeded rows. Evidence: `seed.test.ts` covers all 4×6×3×7 looks: keys exist and 504 are
  distinct, and pants is `pants.0`. The drift test checks the SQL tuples against `SEED_COLOURS` (built from
  `SKIN_RAMP`/`HAIR_RAMP`/`SHIRT_RAMP` + `PANTS_STARTER`) and the styles against `HAIR_STYLE_IDS`. I compared the hex
  values by hand with `avatar.ts:6-23` and they match. The db test "every index look resolves to exactly one seeded
  row" passes.
- [x] 4 `schema:check` and `test:db` cover seed, hide and org scope. Evidence: stage 21 tests idempotence, a hidden
  row surviving a re-seed, every constraint refusal with its SQLSTATE and constraint name, and the catalogue. The db
  test covers re-seed after hide/rename/resort, hide, org scope and refusals. Both commands exit 0.
- [x] 5 Manual migrate of a dev DB with existing looks. Evidence: recorded in impl-log ("Looks checksum identical
  before/after (3 looks); both seeded orgs have 23 colours and 7 styles"). The automated `oldRoomOrg` and `stage2Org`
  checks back this up.

Ming verification after merge: none (per plan; the track branch is not deployed). A8 (timestamp re-check at track merge)
stays a track-merge task.

### Focus points
- Expand-only: confirmed (see AC 1). Constraints and indexes match plan.md:92-121 name for name:
  `character_colours_org_id_key`, `_kind_check`, `_name_check`, `_hex_check`, `_builtin_key_check`,
  `character_colours_org_kind_name_key` (`device_type_key(name)`), partial `character_colours_org_builtin_key`,
  `character_hair_styles_org_id_key`, `_org_style_key`, `_style_key_check (>= 1)`, `_name_check`.
- The trigger cannot fail a member insert. Every insert is `on conflict do nothing` with no target, so the partial and
  expression unique indexes are covered (lines 65, 91, 100). All 30 literal rows satisfy every check (proven by the
  seed runs). Nothing raises, and the function does no lookup. It is an AFTER trigger returning null. The three
  member seed triggers fire in name order in every transaction, so their marker locks are always taken in the same
  order and cannot deadlock.
- Idempotent: `if found` on the marker (line 66). A second call is a no-op, which both test layers prove.
- `pixel_look_v2` has the object check (lines 57-59). `pixel_look` and its check are unchanged, and the stage-21 and
  db tests show that style 4 is still refused.
- Migration ordering: newest on `origin/main` is `20261204120000_notification_chat_mention.sql` and newest on
  `origin/feature/change-game-ui` is `20261203150000_notifications.sql`, so `20261204180000` sorts last on both
  (re-checked after `git fetch`).
- Out-of-plan `scripts/check-tokens.mjs`: justified. `pnpm test` (SIM-071 guard) would reject the new hex literals in
  `PANTS_STARTER` (`seed.ts:9-16`). The entry is narrow (one exact file path, not a glob), has a reason, and follows
  the precedent of `src/ui/groups/group-form.ts`. The impl-log records it under Out-of-plan files.
- Flaky `manage.db.test.ts`: it did not reproduce in 2 full `test:db` runs plus 6 runs of the file alone (27/27 each
  time). The ticket does not touch that file or any members query, and the new trigger writes only to the new tables,
  so it cannot change `listMembers`/`getMember` results. I treat it as unrelated. See Follow-ups.
- impl-log claims match my runs: the same unit test counts, the same `test:db` count, stage 21 passes, and the files
  listed match the diff. The workflow files (`ticket.md`, `ming-todo.md` M-G2) are loop bookkeeping.

### Issues
None.

### Rules (CLAUDE.md)
- R2: no violations. The migration is forward-only and expand-only, has a rollback note in the header and the README,
  and edits no applied migration.
- R6: no violations. All three tables have `org_id not null`, and every unique key starts with `org_id` (stage 2's
  generic check and stage 21's catalogue check pass). This ticket has no queries other than tests, which are org-scoped.
- R3: no violations. There is no config or env, and no secret appears in code or logs. The impl-log names no password.
- R1: `seed.ts` imports only `@/lib/**` (check:layers passes). The drift test lives in `scripts/`, so lib never imports
  scripts.
- R4: in scope apart from the justified `check-tokens.mjs` entry. R5: checks are green and the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/schema-check.mjs` stage 21 `seedOk` checks only the format of each seeded hex (`/^#[0-9a-f]{6}$/`), not
  the exact value as plan.md:44 says. The drift test plus the unit test cover the exact values, so this is only a gap
  in where the check lives.
- The db test "every index look resolves to exactly one seeded row" checks one look (the maximum indices), not every
  `indexLookKeys` value as plan.md:221 says. Together, the unit test (all 504 looks hit keys in `SEED_COLOURS`), the
  drift test (SQL equals `SEED_COLOURS`) and stage 21 (every org has exactly those keys) prove it.
- `members_pixel_look_v2_check` is added validated under the brief ACCESS EXCLUSIVE lock. Every row is null, so the
  scan is trivial (as plan.md:127 says). `not valid` + `validate` would be the textbook form on a large table.

### Follow-ups (out of scope)
- `src/server/members/manage.db.test.ts:487` ("getMember as user ... paging") failed once for the implementer and
  could not be reproduced. Investigate if it recurs in CI.
- The backfill union, like the `map_items` precedent, does not include orgs that have only `projects`, `invitations`
  or `audit_log` rows and no member. Such an org gets the seed on its first member insert, or through
  `character_options_seed` as a safety net (GAME-014 could call it on first read, as the layout save calls
  `map_items_seed`).
