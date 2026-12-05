import "server-only";
import { randomUUID } from "node:crypto";
import { decodeCsv, parseCsv } from "@/lib/csv/parse";
import {
  DEVICE_IMPORT_LIMITS,
  type ImportCreateRow,
  type ImportRefusalCode,
  type ImportReport,
} from "@/lib/devices/import";
import { todayUtc7 } from "@/lib/devices/holding";
import {
  finalizeImportRows,
  mapImportHeader,
  normalizeImportRows,
  type ImportFacts,
  type ImportKeys,
  type NormalizedImport,
} from "@/lib/validate/device-import";
import { deviceImportAssigned } from "@/lib/notifications/build";
import type { NotificationEvent } from "@/lib/notifications/types";
import { withTx } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { txTimeout } from "./pg-error";
import { inTx, refuse as abort, type Db, type Query, type Refusal } from "./tx";

export type ImportResult =
  | { ok: true; value: ImportReport }
  | { ok: false; status: 422; code: ImportRefusalCode };

const refuse = (code: ImportRefusalCode): ImportResult => ({ ok: false, status: 422, code });

/**
 * The org's facts the row checks need (DEV-13). Every query is scoped by `org_id = $1` (R6). `lock` makes the member
 * match `for share` (confirm only, SIM-126.1); a dry run reads without locks.
 */
export async function loadImportFacts(
  c: Query,
  scope: OrgScope,
  keys: ImportKeys,
  opts: { lock: boolean },
): Promise<ImportFacts> {
  const taken = async (column: "inventory_number" | "mac" | "serial", values: string[]) =>
    new Set<string>(
      (
        await orgQuery(
          c,
          scope,
          `select ${column} as v from devices where org_id = $1 and ${column} = any($2::text[])`,
          [values],
        )
      ).rows.map((r) => r.v as string),
    );
  const types = await orgQuery(
    c,
    scope,
    `select t from unnest($2::text[]) t
      where exists (select 1 from device_types d
                    where d.org_id = $1 and device_type_key(d.name) = device_type_key(t))`,
    [keys.types],
  );
  const members = await orgQuery(
    c,
    scope,
    `select e.raw, m.id from unnest($2::text[]) e(raw)
       join members m on m.org_id = $1 and m.status = 'active'
        and lower(btrim(m.email)) = lower(btrim(e.raw))
      ${opts.lock ? "order by m.id for share of m" : ""}`,
    [keys.emails],
  );
  const owners = new Map<string, string[]>();
  for (const r of members.rows) {
    owners.set(r.raw, [...(owners.get(r.raw) ?? []), r.id as string]);
  }
  return {
    takenInventory: await taken("inventory_number", keys.inventory),
    takenMac: await taken("mac", keys.mac),
    takenSerial: await taken("serial", keys.serial),
    catalogTypes: new Set<string>(types.rows.map((r) => r.t as string)),
    owners,
  };
}

type Prepared = { ok: true; phase1: NormalizedImport } | { ok: false; code: ImportRefusalCode };

/** The whole-file steps both endpoints share: decode, parse, header, phase 1. */
function prepareImport(bytes: Uint8Array, now: Date): Prepared {
  const decoded = decodeCsv(bytes);
  if (!decoded.ok) return { ok: false, code: "import_not_csv" };
  const parsed = parseCsv(decoded.text, { maxRows: DEVICE_IMPORT_LIMITS.maxRows });
  if (!parsed.ok) return { ok: false, code: `import_${parsed.code}` };
  const header = mapImportHeader(parsed.header);
  if (!header) return { ok: false, code: "import_bad_header" };
  return { ok: true, phase1: normalizeImportRows(parsed.records, header, todayUtc7(now)) };
}

/** DEV-13 dry run: parses and checks the whole file, reads inside a read-only transaction, writes nothing. */
export async function dryRunImport(
  pool: Db,
  scope: OrgScope,
  bytes: Uint8Array,
  now: Date,
): Promise<ImportResult> {
  const prep = prepareImport(bytes, now);
  if (!prep.ok) return refuse(prep.code);
  const { phase1 } = prep;
  const facts = await withTx(pool, async (c) => {
    await c.query("set transaction read only");
    return loadImportFacts(c, scope, phase1.keys, { lock: false });
  });
  return { ok: true, value: finalizeImportRows(phase1, facts).report };
}

export type ConfirmResult =
  | { ok: true; value: ImportReport }
  | {
      ok: false;
      status: 409 | 422 | 503;
      code: ImportRefusalCode | Refusal["code"] | "import_busy" | "unavailable";
    };

/** Timeouts of the confirm transaction (A7: code constants, not env). */
export const IMPORT_TX_LIMITS = { statementTimeoutMs: 30_000, lockTimeoutMs: 5_000 };

const INSERT_DEVICES = `insert into devices (id, org_id, name, type, inventory_number, mac, serial, manufacturer, brand,
                     owner_id, holding_note, holding_expires_on)
select r.id, o.org_id, r.name, r.type, r.inv, r.mac, r.serial, r.manufacturer, r.brand,
       r.owner_id, r.note, r.expires_on
from (select $1::uuid as org_id) o
cross join unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[],
                  $9::text[], $10::uuid[], $11::text[], $12::date[])
  as r(id, name, type, inv, mac, serial, manufacturer, brand, owner_id, note, expires_on)
where o.org_id = $1::uuid`;

// create at now(), assign 1 microsecond later: DEV-11 orders by created_at, so history reads create before assign
const INSERT_AUDIT = `insert into audit_log (org_id, actor_sub, action, entity, entity_id, meta, created_at)
select o.org_id, $2::uuid, a.action, 'device', a.entity_id, a.meta,
       now() + case when a.action = 'device.assign' then interval '1 microsecond' else interval '0' end
from (select $1::uuid as org_id) o
cross join unnest($3::text[], $4::uuid[], $5::jsonb[]) as a(action, entity_id, meta)
where o.org_id = $1::uuid`;

const ADVISORY_LOCK = `select pg_advisory_xact_lock(hashtextextended('simap.device_import:' || o.org_id::text, 0))
from (select $1::uuid as org_id) o where o.org_id = $1::uuid`;

/**
 * DEV-13 confirm: re-checks the whole file inside one transaction and writes every device, its audit rows and the
 * receivers' notifications, or nothing (SYS-02). Order: timeouts, per-org advisory lock, facts (members `for share`),
 * validate, devices, audit, notifications. Every value travels as a bound array element; no CSV text reaches SQL.
 */
export async function confirmImport(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  bytes: Uint8Array,
  now: Date,
  limits = IMPORT_TX_LIMITS,
): Promise<ConfirmResult> {
  const prep = prepareImport(bytes, now);
  if (!prep.ok) return refuse(prep.code);
  const { phase1 } = prep;
  let out: Awaited<ReturnType<typeof inTx<ImportReport>>>;
  try {
    out = await inTx(pool, async (c) => {
      await c.query(
        "select set_config('statement_timeout', $1, true), set_config('lock_timeout', $2, true)",
        [String(limits.statementTimeoutMs), String(limits.lockTimeoutMs)],
      );
      await orgQuery(c, scope, ADVISORY_LOCK, []);
      const facts = await loadImportFacts(c, scope, phase1.keys, { lock: true });
      const { report, rows } = finalizeImportRows(phase1, facts);
      if (report.errors.length > 0) throw abort(422, "import_invalid");
      if (rows.length === 0) return report;
      const ids = rows.map(() => randomUUID());
      await orgQuery(c, scope, INSERT_DEVICES, [
        ids,
        rows.map((r) => r.name),
        rows.map((r) => r.type),
        rows.map((r) => r.inventoryNumber),
        rows.map((r) => r.mac),
        rows.map((r) => r.serial),
        rows.map((r) => r.manufacturer),
        rows.map((r) => r.brand),
        rows.map((r) => r.ownerId),
        rows.map((r) => r.note),
        rows.map((r) => r.expiresOn),
      ]);
      const audit = auditEntries(rows, ids);
      await orgQuery(c, scope, INSERT_AUDIT, [
        actorSub,
        audit.map((a) => a.action),
        audit.map((a) => a.id),
        audit.map((a) => JSON.stringify(a.meta)),
      ]);
      await writeNotifications(c, scope, actorSub, receiverEvents(rows, ids), now);
      return report;
    });
  } catch (err) {
    const kind = txTimeout(err);
    if (kind === "lock") return { ok: false, status: 409, code: "import_busy" };
    if (kind === "statement") return { ok: false, status: 503, code: "unavailable" };
    throw err;
  }
  return out.ok
    ? { ok: true, value: out.value }
    : { ok: false, status: out.status as 409 | 422, code: out.code };
}

/** One `device.create` per row (meta as createDevice), then one `device.assign` per owned row (meta as assignDevice). */
function auditEntries(rows: ImportCreateRow[], ids: string[]) {
  const creates = rows.map((r, i) => ({
    action: "device.create",
    id: ids[i]!,
    meta: { inventoryNumber: r.inventoryNumber, ownerId: null },
  }));
  const assigns = rows.flatMap((r, i) =>
    r.ownerId === null
      ? []
      : [
          {
            action: "device.assign",
            id: ids[i]!,
            meta: {
              memberId: r.ownerId,
              note: r.note,
              expiresOn: r.expiresOn,
              inventoryNumber: r.inventoryNumber,
            },
          },
        ],
  );
  return [...creates, ...assigns];
}

/** One notification per receiving member: their device count and their first device in file order. */
function receiverEvents(rows: ImportCreateRow[], ids: string[]): NotificationEvent[] {
  const byMember = new Map<string, { first: string; count: number }>();
  rows.forEach((r, i) => {
    if (r.ownerId === null) return;
    const cur = byMember.get(r.ownerId);
    if (cur) cur.count += 1;
    else byMember.set(r.ownerId, { first: ids[i]!, count: 1 });
  });
  return [...byMember].map(([memberId, v]) => deviceImportAssigned(memberId, v.first, v.count));
}
