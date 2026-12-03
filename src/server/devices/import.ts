import "server-only";
import { decodeCsv, parseCsv } from "@/lib/csv/parse";
import {
  DEVICE_IMPORT_LIMITS,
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
} from "@/lib/validate/device-import";
import { withTx } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { Db, Query } from "./tx";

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

/** DEV-13 dry run: parses and checks the whole file, reads inside a read-only transaction, writes nothing. */
export async function dryRunImport(
  pool: Db,
  scope: OrgScope,
  bytes: Uint8Array,
  now: Date,
): Promise<ImportResult> {
  const decoded = decodeCsv(bytes);
  if (!decoded.ok) return refuse("import_not_csv");
  const parsed = parseCsv(decoded.text, { maxRows: DEVICE_IMPORT_LIMITS.maxRows });
  if (!parsed.ok) return refuse(`import_${parsed.code}`);
  const header = mapImportHeader(parsed.header);
  if (!header) return refuse("import_bad_header");
  const phase1 = normalizeImportRows(parsed.records, header, todayUtc7(now));
  const facts = await withTx(pool, async (c) => {
    await c.query("set transaction read only");
    return loadImportFacts(c, scope, phase1.keys, { lock: false });
  });
  return { ok: true, value: finalizeImportRows(phase1, facts) };
}
