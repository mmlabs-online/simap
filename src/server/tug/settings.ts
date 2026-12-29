import "server-only";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { TUG_AVAILABLE, type TugRoom, type TugSettingsView } from "@/lib/tug/settings";
import type { Tier } from "@/lib/auth/tier";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readPointsSettings } from "@/server/points/settings";
import { visibleRoomSql } from "@/server/rooms/visibility";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** No row = off. */
export async function readTugEnabled(db: Db, scope: OrgScope): Promise<boolean> {
  const { rows } = await orgQuery<{ enabled: boolean }>(
    db,
    scope,
    "select enabled from tug_settings where org_id = $1",
  );
  return rows[0]?.enabled ?? false;
}

/**
 * The rooms of the org that have tug-of-war machines, with how many, ordered by code; disabled rooms are flagged and
 * hidden from Users.
 */
export async function listTugRooms(db: Db, scope: OrgScope, tier: Tier): Promise<TugRoom[]> {
  const { rows } = await orgQuery<{
    code: string;
    name: string;
    disabled: boolean;
    machines: number;
  }>(
    db,
    scope,
    `select r.code, r.name, r.disabled_at is not null as disabled, count(*)::int as machines
     from layout_fixtures f
     join rooms r on r.org_id = f.org_id and r.id = f.room_id
     where f.org_id = $1 and f.sprite_key = $2 and ${visibleRoomSql("r", tier)}
     group by r.id
     order by r.code`,
    [TUG_MACHINE_KEY],
  );
  return rows.map((r) => ({
    roomCode: r.code,
    roomName: r.name,
    roomDisabled: r.disabled,
    machines: r.machines,
  }));
}

/** GAM-18: the switch, whether cookies and the event ranking are on, and where the machines are. */
export async function readTugSettingsView(
  db: Db,
  scope: OrgScope,
  tier: Tier,
): Promise<TugSettingsView> {
  const enabled = await readTugEnabled(db, scope);
  const points = await readPointsSettings(db, scope);
  return {
    enabled,
    pointsOn: points.enabled,
    eventRunning: points.eventRankingOn,
    rooms: await listTugRooms(db, scope, tier),
  };
}

/**
 * Saves the switch and writes one audit row with the old and new value (SYS-03), in one transaction. An advisory
 * lock serialises saves, the first one included (there is no row to lock yet). Turning the game on is refused while
 * it is not available or cookies are off. No change = no update and no audit row. `available` is for tests only;
 * routes never pass it.
 */
export async function saveTugSettings(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  enabled: boolean,
  available: boolean = TUG_AVAILABLE,
): Promise<{ ok: true } | { ok: false; code: "not_allowed" | "points_off" }> {
  return withTx(pool, async (c) => {
    await orgQuery(
      c,
      scope,
      `select pg_advisory_xact_lock(hashtextextended('simap.tug_settings:' || o.org_id::text, 0))
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    );
    const old = await readTugEnabled(c, scope);
    if (old === enabled) return { ok: true as const };
    if (enabled) {
      if (!available) return { ok: false as const, code: "not_allowed" as const };
      if (!(await readPointsSettings(c, scope)).enabled)
        return { ok: false as const, code: "points_off" as const };
    }
    await orgQuery(
      c,
      scope,
      `insert into tug_settings (org_id, enabled, updated_by, updated_at)
       select o.org_id, $2, $3::uuid, now()
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set enabled = excluded.enabled,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [enabled, actorSub],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "tug.settings_update",
      entity: "tug_settings",
      entityId: null,
      meta: { changed: { enabled: { old, new: enabled } } },
    });
    return { ok: true as const };
  });
}
