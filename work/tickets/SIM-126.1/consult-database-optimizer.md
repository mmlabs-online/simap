# Consult: database-optimizer (2026-12-03)

**Findings**
- Migration naming `YYYYMMDDHHMMSS_snake_case.sql`; latest is `20261203200000_seat_set_art.sql`, so use `20261204…_notification_device_import.sql` or later. The runner wraps each file in its own transaction and refuses `begin`/`commit`. README entry at the end in house style: ticket id, file, rule IDs, "Forward-only, expand-only", rollback note (previous image never writes the kind). Only kind check: `notifications_kind_check` (`20261203150000_notifications.sql`, 11 kinds), untouched since. `entity_type 'device'` allowed; payload `{count}` fits 1024 bytes. Drop + add constraint takes ACCESS EXCLUSIVE on a small table — acceptable (or `not valid` + validate).
- Devices insert: `owner_id` nullable, `seat_id` null, `role` default `secondary`, `serial`, `manufacturer`, `brand`, `holding_note`, `holding_expires_on`. `devices_unowned_no_holding_check` → inventory rows need null note/expiry (validator does this). The deferred owner trigger fires only for primary devices. Unique indexes `devices_org_inventory_number_key`, `devices_org_mac_key`, `devices_org_serial_key` → map via `deviceConflict`. Cast unnest arrays explicitly (`uuid[]`, `text[]`, `date[]`). `orgQuery` needs the `org_id = $1` guard: use `from (select $1::uuid) o where o.org_id = $1` as `writeAudit` does.
- Audit ordering: `audit_log.created_at` defaults to `now()` (transaction start), so create and assign rows would tie and order by random uuid. `history.ts` keyset sorts `created_at desc, id desc` with `.US` formatting, so `+1µs` on assign survives the cursor. `holder_since` = `max(created_at)` over `device.assign` still works.

**Recommendations**
1. Create rows `created_at = now()`; assign rows `now() + interval '1 microsecond'`.
2. `withTx` only runs `begin`: `set local` timeouts right after, then advisory lock, then members `for share`, then inserts.
3. Pre-generate device ids with `crypto.randomUUID()` for audit and notification references.
4. `writeNotifications` last (already skips the importer).
5. Extra test:db cases: history order create-before-assign via `listDeviceHistory` with `limit 1` paging; migration rejects unknown kind, accepts old; rollback leaves no `notifications` rows; two concurrent imports with the same `inventory_no` — assert one outcome (422 `import_invalid` after the lock, or 409).

**Risks**
- 30s statement timeout ample; real risk is waiting on `members for share` behind `deactivateMember` → 55P03 must map to 409/503, not 500.
- Advisory lock shared per org; collisions harmless.

**Open questions**
- `55P03`/`57014` mapping: 409 `import_busy` or 503?
