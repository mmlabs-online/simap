import "server-only";
import { randomUUID } from "node:crypto";
import { decodeCsv, parseCsv } from "@/lib/csv/parse";
import {
  ROOM_IMPORT_LIMITS,
  type RoomImportRefusalCode,
  type RoomImportReport,
} from "@/lib/rooms/import";
import { formatSeatCode } from "@/lib/rooms/seat-code";
import {
  finalizeRoomImportRows,
  mapRoomImportHeader,
  normalizeRoomImportRows,
  type RoomImportFacts,
  type NormalizedRoomImport,
} from "@/lib/validate/room-import";
import { txTimeout } from "@/server/devices/pg-error";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { roomConflict } from "./pg-error";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type Db = TxPool & Query;

export type RoomImportResult =
  | { ok: true; value: RoomImportReport }
  | { ok: false; status: 422; code: RoomImportRefusalCode };

const refuse = (code: RoomImportRefusalCode): RoomImportResult => ({
  ok: false,
  status: 422,
  code,
});

/** The org's room codes among the file's codes (ROO-04). Scoped by `org_id = $1` (R6); disabled rooms keep their code. */
export async function loadRoomImportFacts(
  c: Query,
  scope: OrgScope,
  keys: string[],
): Promise<RoomImportFacts> {
  const { rows } = await orgQuery(
    c,
    scope,
    "select code from rooms where org_id = $1 and code = any($2::text[])",
    [keys],
  );
  return { taken: new Set<string>(rows.map((r) => r.code as string)) };
}

type Prepared =
  | { ok: true; phase1: NormalizedRoomImport }
  | { ok: false; code: RoomImportRefusalCode };

/** The whole-file steps both endpoints share: decode, parse, header, phase 1, seat total. */
function prepareImport(bytes: Uint8Array): Prepared {
  const decoded = decodeCsv(bytes);
  if (!decoded.ok) return { ok: false, code: "import_not_csv" };
  const parsed = parseCsv(decoded.text, { maxRows: ROOM_IMPORT_LIMITS.maxRows });
  if (!parsed.ok) return { ok: false, code: `import_${parsed.code}` };
  const header = mapRoomImportHeader(parsed.header);
  if (!header) return { ok: false, code: "import_bad_header" };
  const phase1 = normalizeRoomImportRows(parsed.records, header);
  if (phase1.seatTotal > ROOM_IMPORT_LIMITS.maxSeats) {
    return { ok: false, code: "import_too_many_seats" };
  }
  return { ok: true, phase1 };
}

/** ROO-04 dry run: parses and checks the whole file, reads inside a read-only transaction, writes nothing. */
export async function dryRunRoomImport(
  pool: Db,
  scope: OrgScope,
  bytes: Uint8Array,
): Promise<RoomImportResult> {
  const prep = prepareImport(bytes);
  if (!prep.ok) return refuse(prep.code);
  const { phase1 } = prep;
  const facts = await withTx(pool, async (c) => {
    await c.query("set transaction read only");
    return loadRoomImportFacts(c, scope, phase1.keys);
  });
  return { ok: true, value: finalizeRoomImportRows(phase1, facts).report };
}

export type RoomImportConfirmResult =
  | { ok: true; value: RoomImportReport }
  | {
      ok: false;
      status: 409 | 422 | 503;
      code:
        | RoomImportRefusalCode
        | "import_invalid"
        | "room_code_taken"
        | "import_busy"
        | "unavailable";
    };

/** Timeouts of the confirm transaction (code constants, not env). */
export const ROOM_IMPORT_TX_LIMITS = { statementTimeoutMs: 30_000, lockTimeoutMs: 5_000 };

/** Thrown inside the transaction to roll it back and answer 422 import_invalid. */
class Abort extends Error {}

// seat_counter = the number of seats created here: the same end state as n allocations of the counter (D30)
const INSERT_ROOMS = `insert into rooms (id, org_id, code, name, floor, seat_counter)
select r.id, o.org_id, r.code, r.name, r.floor, r.seats
from (select $1::uuid as org_id) o
cross join unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::int[]) as r(id, code, name, floor, seats)
where o.org_id = $1::uuid`;

// geometry (x, y, rotation) keeps the column defaults; the layout editor places the seats later (LAY-02)
const INSERT_SEATS = `insert into seats (id, org_id, room_id, seq, code)
select s.id, o.org_id, s.room_id, s.seq, s.code
from (select $1::uuid as org_id) o
cross join unnest($2::uuid[], $3::uuid[], $4::int[], $5::text[]) as s(id, room_id, seq, code)
where o.org_id = $1::uuid`;

// room.create at now(), seat.create 1 microsecond later: ordering by created_at reads the room before its seats
const INSERT_AUDIT = `insert into audit_log (org_id, actor_sub, action, entity, entity_id, meta, created_at)
select o.org_id, $2::uuid, a.action, a.entity, a.entity_id, a.meta,
       now() + case when a.action = 'seat.create' then interval '1 microsecond' else interval '0' end
from (select $1::uuid as org_id) o
cross join unnest($3::text[], $4::text[], $5::uuid[], $6::jsonb[]) as a(action, entity, entity_id, meta)
where o.org_id = $1::uuid`;

const ADVISORY_LOCK = `select pg_advisory_xact_lock(hashtextextended('simap.room_import:' || o.org_id::text, 0))
from (select $1::uuid as org_id) o where o.org_id = $1::uuid`;

/**
 * ROO-04 confirm: re-checks the whole file inside one transaction and writes every room, its seats and the audit
 * rows, or nothing (SYS-02). Order: timeouts, per-org advisory lock, facts, validate, rooms, seats, audit. Every value
 * travels as a bound array element; no CSV text reaches SQL.
 */
export async function confirmRoomImport(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  bytes: Uint8Array,
  limits = ROOM_IMPORT_TX_LIMITS,
): Promise<RoomImportConfirmResult> {
  const prep = prepareImport(bytes);
  if (!prep.ok) return refuse(prep.code);
  const { phase1 } = prep;
  try {
    const report = await withTx(pool, async (c) => {
      await c.query(
        "select set_config('statement_timeout', $1, true), set_config('lock_timeout', $2, true)",
        [String(limits.statementTimeoutMs), String(limits.lockTimeoutMs)],
      );
      await orgQuery(c, scope, ADVISORY_LOCK, []);
      const facts = await loadRoomImportFacts(c, scope, phase1.keys);
      const { report, rows } = finalizeRoomImportRows(phase1, facts);
      if (report.errors.length > 0) throw new Abort();
      if (rows.length === 0) return report;
      const ids = rows.map(() => randomUUID());
      await orgQuery(c, scope, INSERT_ROOMS, [
        ids,
        rows.map((r) => r.code),
        rows.map((r) => r.name),
        rows.map((r) => r.floor),
        rows.map((r) => r.seats),
      ]);
      const seats = rows.flatMap((r, i) =>
        Array.from({ length: r.seats }, (_, k) => ({
          id: randomUUID(),
          roomId: ids[i]!,
          roomCode: r.code,
          seq: k + 1,
          code: formatSeatCode(r.code, k + 1),
        })),
      );
      if (seats.length > 0) {
        await orgQuery(c, scope, INSERT_SEATS, [
          seats.map((s) => s.id),
          seats.map((s) => s.roomId),
          seats.map((s) => s.seq),
          seats.map((s) => s.code),
        ]);
      }
      const audit = [
        ...rows.map((r, i) => ({
          action: "room.create",
          entity: "room",
          id: ids[i]!,
          meta: { code: r.code },
        })),
        ...seats.map((s) => ({
          action: "seat.create",
          entity: "seat",
          id: s.id,
          meta: { code: s.code, room: s.roomCode, seatSetId: null },
        })),
      ];
      await orgQuery(c, scope, INSERT_AUDIT, [
        actorSub,
        audit.map((a) => a.action),
        audit.map((a) => a.entity),
        audit.map((a) => a.id),
        audit.map((a) => JSON.stringify(a.meta)),
      ]);
      return report;
    });
    return { ok: true, value: report };
  } catch (err) {
    if (err instanceof Abort) return { ok: false, status: 422, code: "import_invalid" };
    if (roomConflict(err)) return { ok: false, status: 409, code: "room_code_taken" };
    const kind = txTimeout(err);
    if (kind === "lock") return { ok: false, status: 409, code: "import_busy" };
    if (kind === "statement") return { ok: false, status: 503, code: "unavailable" };
    throw err;
  }
}
