import "server-only";
import {
  PET_BATTLE_SETTINGS_COLUMNS,
  petBattleSettingsFromRow,
  type PetBattleArena,
  type PetBattleSettings,
  type PetBattleView,
} from "@/lib/pet-battle/settings";
import { ARENA_KEY } from "@/lib/sprites/arena";
import type { Tier } from "@/lib/auth/tier";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readPointsSettings } from "@/server/points/settings";
import { visibleRoomSql } from "@/server/rooms/visibility";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

const KEYS = Object.keys(PET_BATTLE_SETTINGS_COLUMNS) as (keyof PetBattleSettings)[];
const COLUMNS = Object.values(PET_BATTLE_SETTINGS_COLUMNS).join(", ");

export async function readPetBattleSettings(db: Db, scope: OrgScope): Promise<PetBattleSettings> {
  const { rows } = await orgQuery(
    db,
    scope,
    `select ${COLUMNS} from pet_battle_settings where org_id = $1`,
  );
  return petBattleSettingsFromRow(rows[0]);
}

/** The rooms of the org that have a pet arena, ordered by code; disabled rooms are flagged and hidden from Users. */
export async function listArenas(db: Db, scope: OrgScope, tier: Tier): Promise<PetBattleArena[]> {
  const { rows } = await orgQuery<{ code: string; name: string; disabled: boolean }>(
    db,
    scope,
    `select distinct r.code, r.name, r.disabled_at is not null as disabled
     from layout_fixtures f
     join rooms r on r.org_id = f.org_id and r.id = f.room_id
     where f.org_id = $1 and f.sprite_key = $2 and ${visibleRoomSql("r", tier)}
     order by r.code`,
    [ARENA_KEY],
  );
  return rows.map((r) => ({ roomCode: r.code, roomName: r.name, roomDisabled: r.disabled }));
}

/** GAM-08: the settings, whether cookies are on and where the arenas are. */
export async function readPetBattleView(
  db: Db,
  scope: OrgScope,
  tier: Tier,
): Promise<PetBattleView> {
  return {
    settings: await readPetBattleSettings(db, scope),
    pointsOn: (await readPointsSettings(db, scope)).enabled,
    arenas: await listArenas(db, scope, tier),
  };
}

/**
 * Saves the three settings and writes one audit row with each changed field's old and new value (SYS-03), in one
 * transaction. An advisory lock serialises saves, the first one included (there is no row to lock yet). Turning
 * battles on while cookies are off is refused before any write. No change = no update and no audit row.
 */
export async function savePetBattleSettings(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  put: PetBattleSettings,
): Promise<{ ok: true } | { ok: false; code: "points_off" }> {
  return withTx(pool, async (c) => {
    await orgQuery(
      c,
      scope,
      `select pg_advisory_xact_lock(hashtextextended('simap.pet_battle_settings:' || o.org_id::text, 0))
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    );
    const pointsOn = (await readPointsSettings(c, scope)).enabled;
    const old = await readPetBattleSettings(c, scope);
    if (put.enabled && !old.enabled && !pointsOn)
      return { ok: false as const, code: "points_off" as const };
    const changed: Record<string, { old: unknown; new: unknown }> = {};
    for (const k of KEYS) if (old[k] !== put[k]) changed[k] = { old: old[k], new: put[k] };
    if (Object.keys(changed).length === 0) return { ok: true as const };
    await orgQuery(
      c,
      scope,
      `insert into pet_battle_settings (org_id, enabled, max_stake, daily_stake_cap, updated_by, updated_at)
       select o.org_id, $2, $3, $4, $5::uuid, now()
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set enabled = excluded.enabled, max_stake = excluded.max_stake,
         daily_stake_cap = excluded.daily_stake_cap,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [put.enabled, put.maxStake, put.dailyStakeCap, actorSub],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "pet_battle.settings_update",
      entity: "pet_battle_settings",
      entityId: null,
      meta: { changed },
    });
    return { ok: true as const };
  });
}
