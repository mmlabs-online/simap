# Consult — database-optimizer — SIM-191

## Findings
- The source check is the only thing to swap. `points_ledger_source_check` is at db/migrations/20261209120000_points_ledger.sql:30-31 and lists 8 sources. No later migration touches it (grep of db/migrations). The newest migration is 20261211100000_wardrobe_shop.sql, so the new file must sort after it. Use a timestamp later than 20261211100000, for example 20261211110000_points_checkin_rule.sql.
- The settings table follows a fixed pattern (:82-110). Each auto rule has `<rule>_on boolean not null default true` and `<rule>_points integer not null default 5` (:85-90). The points range is checked in the shared `points_settings_points_check` (:101-104), which covers 1..1000. `enabled` defaults to false (:84).
- Uniqueness: `points_ledger_org_member_source_ref_key unique (org_id, member_id, source, ref)` is at :26. `source` is part of the key. A first check-in with source `checkin` and ref = work date, plus an early check-in with source `checkin_early` and the same ref, are two different keys. Both rows fit on one work date, and no unique change is needed. A re-check-in or reopen the same day hits 23505 on the same key. That gives idempotent "pays once per day per rule", and the service can use `on conflict do nothing`.
- Reversal: nothing in the DDL changes.
  - The BEFORE INSERT trigger (:52-69) only refuses reversing `purchase` or `reversal` rows. `checkin` is a normal positive row, so it can be reversed on its own.
  - `points_ledger_org_reverses_key` (:45) allows one reversal per row, so the two rows reverse independently (OQ-191).
  - A reversal is source `reversal`, ref = its own request id, amount = -r.amount, and it copies `earn_month`.
  - `points_ledger_sign_check` (:33-34) already allows `checkin` as positive, because it is not in the negative list.
  - `points_ledger_reason_check` (:36-38) needs no change, since a reason is required only for grant and reversal.

## Recommendations
1. Swapping the source check. Use drop + add in one migration, as in the SIM-146 and SIM-188 notification migrations (README:258-264, :307-311). The new list is a strict superset, so the previous image, which never writes `checkin`, keeps working.
   - Preferred form, which gives a short lock and a safe validation:
     ```
     alter table points_ledger drop constraint points_ledger_source_check;
     alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early', ...existing 8 + 'checkin')) not valid;
     alter table points_ledger validate constraint points_ledger_source_check;
     ```
   - Locks:
     - Drop and add take ACCESS EXCLUSIVE on `points_ledger` briefly. The 5s `lock_timeout` at :10 should be repeated in the new file.
     - A plain ADD CHECK scans the table while holding ACCESS EXCLUSIVE. NOT VALID skips the scan.
     - VALIDATE takes only SHARE UPDATE EXCLUSIVE, which allows concurrent reads and writes.
     - Inside one transaction (each migration file is one), the ACCESS EXCLUSIVE lock from the drop is held until commit. So validate still runs under it, and NOT VALID + VALIDATE gives no lock benefit in a single file.
   - Since the table is small and append-only, plain drop + add is acceptable. If you want the pattern anyway, it is harmless. The README says no `begin`/`commit`, so you cannot split it.
   - A superset check cannot fail on existing rows.
   - Keep the constraint name identical, because schema-check and the services map errors by name.
2. Settings columns. Add them with `alter table points_settings add column ...`. A constant default with NOT NULL is metadata-only on PG 11+, so there is no rewrite. The previous image ignores them.
   - `checkin_on boolean not null default false`. This is OQ-190/D181 (off for every org, existing and new). It differs from the sibling rules, which default to true.
   - `checkin_points integer not null default 2`. This is OQ-190 (2 points).
   - Range check as a new named constraint: `points_settings_checkin_points_check check (checkin_points between 1 and 1000)`.
   - Do not edit `points_settings_points_check`. That would mean drop + re-add of an existing check, which is unnecessary. A separate constraint is simpler and follows the SIM-140.3 per-column named-check pattern.
   - Existing rows get `checkin_on = false` and `checkin_points = 2` automatically. No backfill is needed, and existing orgs pay nothing until an Admin turns the rule on.
3. `scripts/schema-check.mjs` (section 33, :3402+):
   - Add `points_settings_checkin_points_check` to `wantConstraints` (:3457-3475).
   - Extend the defaults test (:3684-3695) with `r.checkin_on === false` and `r.checkin_points === 2`.
   - Add refusals to the loop at :3700-3712: `["checkin points 0", "checkin_points", "0", "points_settings_checkin_points_check"]` and `["checkin points 1001", ..., "1001", ...]`. A 1000 boundary accept case is optional.
   - Add a positive test that `pl({source:'checkin', ref:'2026-12-10'})` inserts.
   - Add a test that `checkin` and `checkin_early` with the same ref both insert for one member (:3540-3550 is the duplicate-key neighbour). A second `checkin` with the same ref must raise 23505 `points_ledger_org_member_source_ref_key`.
   - Add a test that a reversal of a `checkin` row inserts, and that a second reversal of it is refused (23505 `points_ledger_org_reverses_key`).
   - The existing `source: "bonus"` refusal at :3506 still works.
   - The `neg` helper at :3408 already treats `checkin` as positive.
4. Migration file header, in the SIM-145 style:
   - State "expand-only" and the rollback note: forward-only; the previous image never writes `checkin` or reads the columns; if withdrawn, a later migration narrows the check only after the `checkin` rows are handled. Ledger rows cannot be deleted one by one, because the append-only trigger blocks it.
   - Add a bullet to db/migrations/README.md after the Kudos entry (:312-324) and include the SIM-191 reference. Note that any later migration that widens `points_ledger_source_check` must keep `checkin`.
5. App-side (outside the migration) must mirror it: `src/lib/points/sources.ts` and `src/lib/points/settings.ts` (the validators and the source list). The mention of `checkin_early` appears in 18 src files, so the new source needs a deliberate pass through all of them. Check `src/lib/points/history.ts` and `src/ui/copy/points.ts` for exhaustive switches.

## Risks
- Deploy order: the migrator runs before the new image. The new image can write `checkin` only after the migration, which is the expand order. A rollback to the previous image is safe, but `checkin` rows already written would be shown by the old image through its history code. The unknown source may fall through or fail in `history.ts` and `sources.ts` in the old image. Please confirm that the old image handles an unknown source gracefully, or accept it as the same limit as the earlier feature rollbacks.
- Rolling back past this release would leave `checkin` rows. A later narrowing of the check is impossible without deleting them (the append-only trigger blocks it), so the check would stay wide. Note this in the rollback text.
- Lock: the ACCESS EXCLUSIVE lock on `points_ledger` is held for the rest of the transaction. The table is small, but the `lock_timeout = '5s'` at :10 must be set, so the deploy fails fast instead of queueing writers.
- Attendance and privacy (OQ-193, spec:3170): every paid `checkin` row shows a day the member checked in. The ref is the work date only. Make sure the schema stays free of check-in time, and that no `created_at`-derived arrival time is exposed (`created_at` is the server insert time). The API must not return `created_at` for auto rows. This is already the early rule's constraint.
- Two rows written in one transaction share `created_at = now()`. The history keyset (:47, `created_at desc, id desc`) breaks the tie by uuid, so two same-day rows order arbitrarily but stably. Acceptable.

## Open questions
- Ticket-level: should the `checkin_on` default be false even for new `points_settings` rows created by the Admin's first save? The spec says "off for every org (existing and new)" (spec:3158). If the settings upsert in `src/lib/points/settings.ts` supplies explicit values, make sure it does not default to true by copying a sibling.
- Does Ming want `points_settings_checkin_points_check` separate (recommended) or folded into `points_settings_points_check`? The separate one avoids a drop + re-add of an existing constraint.
- Is the previous image's handling of an unknown ledger source verified (see Risks)?
