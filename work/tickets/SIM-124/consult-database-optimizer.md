# Consult: database-optimizer (2026-12-03)

**Findings**
- `notifications_kind_check` (db/migrations/20261203150000_notifications.sql) lists 11 kinds; the previous image never writes the new kind, so drop/re-add of the check is rollback-safe.
- Device constraints: `devices_org_inventory_number_key` (unique), `devices_org_mac_key`, `devices_org_serial_key` (partial unique indexes), `devices_name_check`, `devices_type_check`, `devices_inventory_number_check`, `devices_mac_check`, `devices_serial_check`, `devices_manufacturer_check`, `devices_brand_check`, `devices_holding_note_check`, `devices_unowned_not_placed_check`, `devices_unowned_no_holding_check`, `devices_owner_fkey`. `deviceConflict` maps inventory/mac/serial to 409. Holding fields are columns on `devices` (`holding_note`, `holding_expires_on`). The deferred trigger `devices_primary_owner_is_occupant` only concerns placed devices; imports never place.

**Recommendations**
1. Migration `2026120xxxxxxx_notification_device_import.sql`: drop and re-add `notifications_kind_check` with the 11 old kinds + `device_import_assigned` (superset, expand-only). Mirror in `src/lib/notifications/types.ts`; README entry with rollback note; check the old reader tolerates unknown kinds. entity_type `device` already allowed; entity_id = first device id or an import uuid, count in payload (≤1024 bytes).
2. Bulk insert: one `insert … select from unnest(...)` with pre-generated uuids for devices (owner and holding fields inline), one for audit rows (`device.create`, `device.assign`), one for notifications. No chunking. Map 23505/23514 via `deviceConflict` to 409 and roll back.
3. Locking: `pg_advisory_xact_lock(hashtextextended('simap.device_import:'||org_id,0))` first; then `select id from members where org_id=$1 and active and lower(btrim(email)) = any($2) order by id for share`. Re-validate against locked rows; a deactivated member → inventory with a warning. Never `members FOR UPDATE`.
4. `set local statement_timeout = '30s'` (pool default 5000 ms in `src/server/db/pool.ts`) and `set local lock_timeout = '5s'` so a waiting second import returns 409 instead of hanging.
5. In-file inventory dupes caught by the validator; DB inventory and MAC/serial dupes pre-checked inside the lock (D129: MAC/serial → null + warning); unique constraints stay the race backstop.

**pnpm test:db cases**
- Migration applies on the old schema and accepts the new kind; old kinds pass; unknown kind rejected.
- All-or-nothing: Nth row duplicate inventory_no → nothing persisted (devices, audit, notifications).
- Concurrent single create vs import with the same inventory_no → 409 + rollback; two imports serialize.
- Owner match (case/trim) assigns; unmatched/deactivated → inventory; holding fields cleared without owner.
- Duplicate MAC/serial vs existing device → null + warning, row still created.
- Audit: one create per device + one assign per owned device; one notification per receiving member, none for the importer's own devices.
- 1,000-row import within the timeout; org scoping (same email in another org not matched).

**Risks**
- Old UI/readers may choke on an unknown notification kind. Route 1 MB body limit needs an explicit check.
- Advisory-lock hash collision is harmless (only serializes).

**Open questions**
- Notification kind name and entity_id semantics (first device vs per-import uuid); deep link to My devices.
