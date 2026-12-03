import "server-only";
import { emptySetArt } from "@/lib/seat-sets/art";
import {
  SEAT_SET_LIMITS,
  type SeatSetCreateValue,
  type SeatSetDto,
  type SeatSetPatchValue,
  type SeatSetState,
} from "@/lib/seat-sets/types";
import { mayBreakSeats, nextSeatSet } from "@/lib/validate/seat-sets";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { seatSetConflict } from "./pg-error";
import { COLS, loadSetArt, toDto, withArt, type Row } from "./seat-sets";

export type Db = TxPool;

export type EditRefusal = {
  ok: false;
  status: 404 | 409 | 422;
  code:
    | "not_found"
    | "item_in_use"
    | "seat_set_name_taken"
    | "seat_set_limit"
    | "seat_set_item_required"
    | "seat_set_item_invalid"
    | "not_allowed";
  /** Distinct rooms with a seat of the set (only with `item_in_use`). */
  rooms?: number;
};
export type EditResult<T> = { ok: true; value: T } | EditRefusal;

const refuse = (
  status: EditRefusal["status"],
  code: EditRefusal["code"],
  rooms?: number,
): EditRefusal =>
  rooms === undefined ? { ok: false, status, code } : { ok: false, status, code, rooms };

/** Thrown inside a transaction to roll it back and answer with a domain refusal. */
class Abort extends Error {
  constructor(readonly refusal: EditRefusal) {
    super("abort");
  }
}

async function inTx<T>(pool: Db, fn: (c: TxClient) => Promise<T>): Promise<EditResult<T>> {
  try {
    return { ok: true, value: await withTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    const conflict = seatSetConflict(err);
    if (conflict) return refuse(conflict.status, conflict.code);
    throw err;
  }
}

const stateOf = (r: Row): SeatSetState => {
  const { id: _id, ...state } = toDto(r);
  return state;
};

/** Every key must have a row in the org's catalog (an Admin cannot reference another org's item). */
async function checkOrgItems(c: TxClient, scope: OrgScope, keys: (string | null)[]): Promise<void> {
  const wanted = [...new Set(keys.filter((k): k is string => k !== null))];
  if (wanted.length === 0) return;
  const { rows } = await orgQuery<{ builtin_key: string }>(
    c,
    scope,
    "select builtin_key from map_items where org_id = $1 and builtin_key = any($2::text[])",
    [wanted],
  );
  if (rows.length !== wanted.length) throw new Abort(refuse(422, "seat_set_item_invalid"));
}

/** Pre-check (the unique index is the race backstop). */
async function checkNameFree(
  c: TxClient,
  scope: OrgScope,
  name: string,
  exceptId: string | null,
): Promise<void> {
  const { rows } = await orgQuery(
    c,
    scope,
    `select 1 from seat_sets where org_id = $1 and device_type_key(name) = device_type_key($2)
     and ($3::uuid is null or id <> $3::uuid)`,
    [name, exceptId],
  );
  if (rows.length > 0) throw new Abort(refuse(409, "seat_set_name_taken"));
}

export function createSeatSet(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  value: SeatSetCreateValue,
): Promise<EditResult<SeatSetDto>> {
  const next = nextSeatSet(null, value);
  if (!next.ok) return Promise.resolve(refuse(422, next.code));
  const n = next.value;
  return inTx(db, async (c) => {
    const { rows: count } = await orgQuery<{ n: number }>(
      c,
      scope,
      "select count(*)::int as n from seat_sets where org_id = $1",
      [],
    );
    if (count[0]!.n >= SEAT_SET_LIMITS.list) throw new Abort(refuse(409, "seat_set_limit"));
    await checkOrgItems(c, scope, [n.deskKey, n.chairKey]);
    await checkNameFree(c, scope, n.name, null);
    const { rows } = await orgQuery<Row>(
      c,
      scope,
      `insert into seat_sets (org_id, name, mode, desk_key, chair_key, hidden)
       select o.org_id, $2, $3, $4, $5, $6 from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning ${COLS}`,
      [n.name, n.mode, n.deskKey, n.chairKey, n.hidden],
    );
    const dto = { ...toDto(rows[0]!), art: emptySetArt() };
    await writeAudit(c, scope, {
      actorSub,
      action: "seat_set.create",
      entity: "seat_set",
      entityId: dto.id,
      meta: {
        name: n.name,
        mode: n.mode,
        deskKey: n.deskKey,
        chairKey: n.chairKey,
        hidden: n.hidden,
      },
    });
    return dto;
  });
}

/**
 * Rename, mode, desk, chair, hide/show. Lock order (SIM-105 layout save: room, seats, seat_sets `for share`, map_items):
 * only the seat_sets row is locked here (`for update`: concurrent seat inserts and the layout save's `for share` wait),
 * seats are read without row locks; seat_set_art is only read (the art writer takes the set `for share` first, then its
 * art row, so the order is seat_sets → seat_set_art). A request that changes nothing writes and audits nothing.
 */
export function updateSeatSet(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  patch: SeatSetPatchValue,
): Promise<EditResult<SeatSetDto>> {
  return inTx(db, async (c) => {
    const { rows: found } = await orgQuery<Row>(
      c,
      scope,
      `select ${COLS} from seat_sets where org_id = $1 and id = $2 for update`,
      [id],
    );
    if (!found[0]) throw new Abort(refuse(404, "not_found"));
    const cur = stateOf(found[0]);
    const r = nextSeatSet(cur, patch);
    if (!r.ok) throw new Abort(refuse(422, r.code));
    const next = r.value;
    const changed = (["name", "mode", "deskKey", "chairKey", "hidden"] as const).filter(
      (k) => cur[k] !== next[k],
    );
    if (changed.length === 0) return withArt(toDto(found[0]), await loadSetArt(c, scope, [id]));
    await checkOrgItems(c, scope, [
      next.deskKey !== cur.deskKey ? next.deskKey : null,
      next.chairKey !== cur.chairKey ? next.chairKey : null,
    ]);
    if (mayBreakSeats(cur, next)) {
      // Every seat of the set counts, placed or not; a seat with no set uses the default (SIM-105).
      const { rows } = await orgQuery<{ n: number }>(
        c,
        scope,
        `select count(distinct room_id)::int as n from seats
         where org_id = $1 and (seat_set_id = $2 or ($3::boolean and seat_set_id is null))`,
        [id, cur.isDefault],
      );
      if (rows[0]!.n > 0) throw new Abort(refuse(409, "item_in_use", rows[0]!.n));
    }
    if (cur.name !== next.name) await checkNameFree(c, scope, next.name, id);
    const { rows } = await orgQuery<Row>(
      c,
      scope,
      `update seat_sets set name = $3, mode = $4, desk_key = $5, chair_key = $6, hidden = $7, updated_at = now()
       where org_id = $1 and id = $2 returning ${COLS}`,
      [id, next.name, next.mode, next.deskKey, next.chairKey, next.hidden],
    );
    const dto = withArt(toDto(rows[0]!), await loadSetArt(c, scope, [id]));
    await writeAudit(c, scope, {
      actorSub,
      action: "seat_set.update",
      entity: "seat_set",
      entityId: id,
      meta: {
        fields: changed,
        ...Object.fromEntries(
          changed.map((k) => [k, k === "hidden" ? next.hidden : { from: cur[k], to: next[k] }]),
        ),
      },
    });
    return dto;
  });
}
