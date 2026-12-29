import "server-only";
import { toSeatShape, type SeatShape } from "@/lib/seat-sets/shape";
import type { LayoutResponse, LayoutSaveValue } from "@/lib/sprites/layout";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { resolveLayout } from "@/lib/sprites/resolve-layout";
import { LAYOUT_LIMITS, checkLayoutRulesSpec, type LayoutRuleCode } from "@/lib/validate/layout";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { JUKEBOX_KEY } from "@/lib/sprites/jukebox";
import { OFFERED_XIDACH_TABLE, retiredXidachTable } from "@/lib/sprites/xidach";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { stopJukebox } from "@/server/music/playback";
import { SPEC_COLS, specRowOf, type SpecRow } from "@/server/map-items/map-items";
import { readLayoutRows } from "./layout";
import { kioskConflict } from "./pg-error";

export type SaveRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "layout_stale" | "layout_seats_changed" }
  | {
      ok: false;
      status: 422;
      code: LayoutRuleCode | "layout_too_many_seats" | "layout_item_hidden" | "lobby_no_seats";
    };
export type SaveResult = { ok: true; value: LayoutResponse } | SaveRefusal;

/** Thrown inside the transaction to roll it back and answer with a domain refusal. */
class Abort extends Error {
  constructor(readonly refusal: SaveRefusal) {
    super("abort");
  }
}

const refuse = <S extends SaveRefusal["status"]>(
  status: S,
  code: Extract<SaveRefusal, { status: S }>["code"],
) => new Abort({ ok: false, status, code } as SaveRefusal);

async function inTx(
  pool: TxPool,
  fn: (c: TxClient) => Promise<LayoutResponse>,
): Promise<SaveResult> {
  try {
    return { ok: true, value: await withTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    if (kioskConflict(err)) return { ok: false, status: 422, code: "kiosk_limit" };
    throw err;
  }
}

/**
 * LAY-01/03: replaces a room's grid, floors, seat placement and placed fixtures in one transaction.
 * Lock order: room, then seats ascending, then the seat sets in use or targeted `for share` in id order (one
 * statement), then the catalog rows it places `for key share` in key order.
 * LAY-07 *SiLoteri kiosk*: a second placed kiosk in the org fails the fixture insert with 23505 on the partial unique
 * index; the transaction is rolled back and the save answers 422 `kiosk_limit` (domain refusal, R7).
 * A seat may switch to another visible set (`seatSetId`); seats are never created or deleted here. Size rules run here, at the catalog sizes read under that lock.
 */
export async function saveRoomLayout(
  pool: TxPool,
  scope: OrgScope,
  sub: string,
  roomId: string,
  value: LayoutSaveValue,
  offered: string = OFFERED_XIDACH_TABLE,
): Promise<SaveResult> {
  const result = await inTx(pool, async (c) => {
    const { rows: rooms } = await orgQuery<{
      layout_version: number;
      code: string;
      lobby: boolean;
    }>(
      c,
      scope,
      "select layout_version, code, lobby from rooms where org_id = $1 and id = $2 for update",
      [roomId],
    );
    if (!rooms[0]) throw refuse(404, "not_found");
    if (rooms[0].layout_version !== value.baseVersion) throw refuse(409, "layout_stale");
    if (rooms[0].lobby && value.seats.length > 0) throw refuse(422, "lobby_no_seats");

    const { rows: locked } = await orgQuery<{ id: string }>(
      c,
      scope,
      `select id from seats where org_id = $1 and room_id = $2
       order by id limit ${LAYOUT_LIMITS.seats + 1} for update`,
      [roomId],
    );
    if (locked.length > LAYOUT_LIMITS.seats) throw refuse(422, "layout_too_many_seats");
    const submitted = new Set(value.seats.map((s) => s.id));
    if (locked.length !== submitted.size || !locked.every((r) => submitted.has(r.id))) {
      throw refuse(409, "layout_seats_changed");
    }

    // The seats' sets and the target sets of a switch, shared-locked in id order in one statement after the seats
    // and before the catalog rows (lock order: room, seats, sets, items). A set is never locked `for update` here.
    const targetIds = [
      ...new Set(value.seats.flatMap((s) => (s.seatSetId ? [s.seatSetId] : []))),
    ].sort();
    const { rows: setRows } = await orgQuery<{
      seat_id: string | null;
      code: string | null;
      set_id: string;
      unplaced: boolean | null;
      mode: string;
      desk_key: string | null;
      chair_key: string | null;
      hidden: boolean;
    }>(
      c,
      scope,
      `select s.id as seat_id, s.code, ss.id as set_id,
              (s.tile_x is null or s.tile_y is null or s.tile_rotation is null or s.sprite_key is null) as unplaced,
              ss.mode, ss.desk_key, ss.chair_key, ss.hidden
         from seat_sets ss
         left join seats s on s.org_id = ss.org_id and s.room_id = $2
          and ss.id = coalesce(s.seat_set_id,
                (select d.id from seat_sets d where d.org_id = $1 and d.is_default))
        where ss.org_id = $1 and (s.id is not null or ss.id = any($3::uuid[]))
        order by ss.id, s.id
          for share of ss`,
      [roomId, targetIds],
    );
    const shapes = new Map<string, SeatShape | null>();
    const currentSet = new Map<string, string>();
    const setById = new Map<string, (typeof setRows)[number]>();
    for (const r of setRows) {
      setById.set(r.set_id, r);
      if (r.seat_id === null) continue;
      shapes.set(r.seat_id, toSeatShape(r.mode, r.desk_key, r.chair_key));
      currentSet.set(r.seat_id, r.set_id);
    }
    const codes = new Map(
      setRows.flatMap((r) => (r.seat_id ? [[r.seat_id, r.code] as const] : [])),
    );

    // A switch to the set the seat already has is a no-op; an unknown, other-org or hidden target is one refusal.
    const switches: { id: string; code: string | null; from: string | null; to: string }[] = [];
    for (const s of value.seats) {
      if (!s.seatSetId || s.seatSetId === currentSet.get(s.id)) continue;
      const target = setById.get(s.seatSetId);
      const shape = target ? toSeatShape(target.mode, target.desk_key, target.chair_key) : null;
      if (!target || target.hidden || !shape) throw refuse(422, "layout_item_hidden");
      shapes.set(s.id, shape);
      switches.push({
        id: s.id,
        code: codes.get(s.id) ?? null,
        from: currentSet.get(s.id) ?? null,
        to: s.seatSetId,
      });
    }
    const switched = new Set(switches.map((w) => w.id));

    // FK safety net: an org whose catalog was never seeded must not fail the placements with 23503; a no-op otherwise
    await orgQuery(
      c,
      scope,
      "select map_items_seed(o.org_id) from (select $1::uuid as org_id) o where o.org_id = $1::uuid",
    );

    const keys = [
      ...new Set([
        ...value.seats.map((s) => s.sprite),
        ...value.fixtures.map((f) => f.sprite),
        ...value.floors.map((z) => z.sprite),
      ]),
    ].sort();
    const { rows: catalog } = await orgQuery<SpecRow & { hidden: boolean }>(
      c,
      scope,
      `select ${SPEC_COLS} from map_items
       where org_id = $1 and builtin_key = any($2::text[]) order by builtin_key for key share`,
      [keys],
    );
    // No registry fallback: a key without a catalog row is refused, never an FK error or an unchecked size.
    const rules = checkLayoutRulesSpec(
      { ...value, seats: value.seats.map((s) => ({ ...s, shape: shapes.get(s.id) ?? undefined })) },
      catalogSpecs(catalog.map(specRowOf)),
    );
    if (!rules.ok) {
      throw refuse(422, rules.code === "invalid_request" ? "layout_unknown_sprite" : rules.code);
    }
    // LAY-07: a seat stored unplaced whose set is hidden cannot be placed anew.
    if (setRows.some((r) => r.seat_id && !switched.has(r.seat_id) && r.unplaced && r.hidden)) {
      throw refuse(422, "layout_item_hidden");
    }
    await refuseNewHidden(c, scope, roomId, value, catalog, offered);

    if (value.seats.length > 0) {
      await orgQuery(
        c,
        scope,
        `update seats s set tile_x = v.x, tile_y = v.y, tile_rotation = v.r, sprite_key = v.k, updated_at = now()
         from unnest($3::uuid[], $4::int[], $5::int[], $6::smallint[], $7::text[]) as v(id, x, y, r, k)
         where s.org_id = $1 and s.room_id = $2 and s.id = v.id`,
        [
          roomId,
          value.seats.map((s) => s.id),
          value.seats.map((s) => s.x),
          value.seats.map((s) => s.y),
          value.seats.map((s) => s.rotation),
          value.seats.map((s) => s.sprite),
        ],
      );
    }

    if (switches.length > 0) {
      await orgQuery(
        c,
        scope,
        `update seats s set seat_set_id = v.sid, updated_at = now()
         from unnest($3::uuid[], $4::uuid[]) as v(id, sid)
         where s.org_id = $1 and s.room_id = $2 and s.id = v.id`,
        [roomId, switches.map((w) => w.id), switches.map((w) => w.to)],
      );
    }

    await orgQuery(
      c,
      scope,
      "delete from layout_fixtures where org_id = $1 and room_id = $2 and sprite_key is not null",
      [roomId],
    );
    if (value.fixtures.length > 0) {
      // The select-from-subselect form satisfies orgQuery's org_id = $1 guard (same as audit/write.ts).
      await orgQuery(
        c,
        scope,
        `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
         select o.org_id, $2::uuid, null::text, v.x, v.y, v.r, v.k
         from (select $1::uuid as org_id) o
           cross join unnest($3::int[], $4::int[], $5::smallint[], $6::text[]) as v(x, y, r, k)
         where o.org_id = $1::uuid`,
        [
          roomId,
          value.fixtures.map((f) => f.x),
          value.fixtures.map((f) => f.y),
          value.fixtures.map((f) => f.rotation),
          value.fixtures.map((f) => f.sprite),
        ],
      );
    }

    const { rows: updated } = await orgQuery<{ layout_version: number }>(
      c,
      scope,
      `update rooms set grid_w = $3, grid_h = $4, floor_zones = $5::jsonb,
         layout_version = layout_version + 1, updated_at = now()
       where org_id = $1 and id = $2 returning layout_version`,
      [roomId, value.w, value.h, JSON.stringify(value.floors)],
    );

    await writeAudit(c, scope, {
      actorSub: sub,
      action: "room.layout_save",
      entity: "room",
      entityId: roomId,
      meta: {
        seats: value.seats.length,
        fixtures: value.fixtures.length,
        floors: value.floors.length,
        baseVersion: value.baseVersion,
        version: updated[0]!.layout_version,
        ...(switches.length > 0 ? { setSwitched: switches.length } : {}),
      },
    });
    for (const w of switches) {
      await writeAudit(c, scope, {
        actorSub: sub,
        action: "seat.set_change",
        entity: "seat",
        entityId: w.id,
        meta: { code: w.code, room: rooms[0].code, from: w.from, to: w.to },
      });
    }

    const out = await readLayoutRows(c, scope, sub, roomId, "admin");
    if (!out) throw refuse(404, "not_found");
    return out;
  });
  // A save that leaves no jukebox stops its playback after the commit (PRE-14); moving it keeps it playing.
  if (result.ok && !value.fixtures.some((f) => f.sprite === JUKEBOX_KEY)) {
    await stopJukebox(scope.orgId, roomId);
  }
  return result;
}

/**
 * LAY-07: a hidden item may stay in a room but not be added; so may the xì dách table that is not offered. Fixtures: no more copies of a hidden key than
 * the room stores. Floors: a hidden floor must already be shown. Seats are checked by their set, not here.
 */
async function refuseNewHidden(
  c: TxClient,
  scope: OrgScope,
  roomId: string,
  value: LayoutSaveValue,
  catalog: readonly (SpecRow & { hidden: boolean })[],
  offered: string,
): Promise<void> {
  const hidden = new Set(catalog.filter((r) => r.hidden).map((r) => r.builtin_key));
  hidden.add(retiredXidachTable(offered));
  if (hidden.size === 0) return;

  const submitted = new Map<string, number>();
  for (const f of value.fixtures) {
    if (hidden.has(f.sprite)) submitted.set(f.sprite, (submitted.get(f.sprite) ?? 0) + 1);
  }
  if (submitted.size > 0) {
    const { rows } = await orgQuery<{ sprite_key: string; n: number }>(
      c,
      scope,
      `select sprite_key, count(*)::int as n from layout_fixtures
       where org_id = $1 and room_id = $2 and sprite_key = any($3::text[]) group by sprite_key`,
      [roomId, [...submitted.keys()]],
    );
    const stored = new Map(rows.map((r) => [r.sprite_key, r.n]));
    for (const [key, n] of submitted) {
      if (n > (stored.get(key) ?? 0)) throw refuse(422, "layout_item_hidden");
    }
  }

  const floors = new Set(value.floors.map((z) => z.sprite).filter((k) => hidden.has(k)));
  if (floors.size > 0) {
    const { rows } = await orgQuery<{
      grid_w: number | null;
      grid_h: number | null;
      floor_zones: unknown;
    }>(
      c,
      scope,
      `select grid_w, grid_h,
           case when jsonb_typeof(floor_zones) = 'array'
                  and jsonb_array_length(floor_zones) <= ${LAYOUT_LIMITS.floors}
                  and octet_length(floor_zones::text) <= ${LAYOUT_LIMITS.bodyBytes}
                then floor_zones end as floor_zones
         from rooms where org_id = $1 and id = $2`,
      [roomId],
    );
    const room = rows[0]!;
    // Custom floors in the stored zones need their catalog rows to resolve; read them (plain select, no lock).
    const storedKeys = Array.isArray(room.floor_zones)
      ? [
          ...new Set(
            room.floor_zones.flatMap((z: unknown) =>
              typeof (z as { sprite?: unknown } | null)?.sprite === "string"
                ? [(z as { sprite: string }).sprite]
                : [],
            ),
          ),
        ]
      : [];
    const { rows: storedRows } = await orgQuery<SpecRow & { hidden: boolean }>(
      c,
      scope,
      `select ${SPEC_COLS} from map_items where org_id = $1 and builtin_key = any($2::text[])`,
      [storedKeys],
    );
    const kept = new Set(
      resolveLayout(
        { gridW: room.grid_w, gridH: room.grid_h, floorZones: room.floor_zones },
        [],
        [],
        catalogSpecs([...storedRows, ...catalog].map(specRowOf), registrySpecs),
      ).layout.floors.map((z) => z.sprite),
    );
    for (const key of floors) if (!kept.has(key)) throw refuse(422, "layout_item_hidden");
  }
}
