import "server-only";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { opponentByNo, type TugPlayStatus, type TugStartAnswer } from "@/lib/tug/play";
import type { TugOpponentId } from "@/lib/tug/rules";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { Kiosk } from "@/server/lottery/kiosk";
import { readPointsSettings } from "@/server/points/settings";
import { readTugEnabled } from "./settings";

/* Tug-of-war rows. No query uses `select *`: `seed` is read for the start's own answer and for the replay. */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type PlayRow = {
  id: string;
  room_id: string;
  opponent: number;
  status: TugPlayStatus;
  rules_version: number;
  /** uint32; pg returns a bigint as a string. */
  seed: string;
  fee: number;
  reward: number;
  reward_paid: boolean;
  started_at: Date;
  match_ends_at: Date;
  result_until: Date;
};

export const PLAY_COLUMNS = `id, room_id, opponent, status, rules_version, seed, fee, reward, reward_paid, started_at,
  match_ends_at, result_until`;

export async function readPlayByRequest(
  c: Db,
  scope: OrgScope,
  memberId: string,
  requestId: string,
): Promise<PlayRow | null> {
  const { rows } = await orgQuery<PlayRow>(
    c,
    scope,
    `select ${PLAY_COLUMNS} from tug_plays where org_id = $1 and member_id = $2 and request_id = $3`,
    [memberId, requestId],
  );
  return rows[0] ?? null;
}

/** The member's own play; another member's is not found. */
export async function readOwnPlay(
  c: Db,
  scope: OrgScope,
  memberId: string,
  id: string,
): Promise<PlayRow | null> {
  const { rows } = await orgQuery<PlayRow>(
    c,
    scope,
    `select ${PLAY_COLUMNS} from tug_plays where org_id = $1 and member_id = $2 and id = $3`,
    [memberId, id],
  );
  return rows[0] ?? null;
}

export type TugGateRefusal = {
  ok: false;
  status: 409;
  code: "points_off" | "tug_off" | "event_running";
};

/** May a play start: cookies on, the game available and on, no event ranking. */
export async function readTugGate(
  c: Db,
  scope: OrgScope,
  available: boolean,
): Promise<{ ok: true } | TugGateRefusal> {
  const points = await readPointsSettings(c, scope);
  if (!points.enabled) return { ok: false, status: 409, code: "points_off" };
  if (!available || !(await readTugEnabled(c, scope)))
    return { ok: false, status: 409, code: "tug_off" };
  if (points.eventRankingOn) return { ok: false, status: 409, code: "event_running" };
  return { ok: true };
}

/** Every tug-of-war machine placed in this room of the org. */
export async function listRoomMachines(c: Db, scope: OrgScope, roomId: string): Promise<Kiosk[]> {
  const { rows } = await orgQuery<{
    room_id: string;
    code: string;
    name: string;
    tile_x: number;
    tile_y: number;
    w: number;
    h: number;
    disabled: boolean;
  }>(
    c,
    scope,
    `select r.id as room_id, r.code, r.name, f.tile_x, f.tile_y, m.w, m.h,
            r.disabled_at is not null as disabled
     from layout_fixtures f
     join rooms r on r.org_id = f.org_id and r.id = f.room_id
     join map_items m on m.org_id = f.org_id and m.builtin_key = f.sprite_key
     where f.org_id = $1 and f.sprite_key = $2 and f.room_id = $3
     order by f.tile_y, f.tile_x`,
    [TUG_MACHINE_KEY, roomId],
  );
  return rows.map((r) => ({
    roomId: r.room_id,
    roomCode: r.code,
    roomName: r.name,
    tileX: r.tile_x,
    tileY: r.tile_y,
    w: r.w,
    h: r.h,
    roomDisabled: r.disabled,
  }));
}

/** The member's paid wins of the UTC+7 week of `now`, for `tugLadder`; the first win of a week is the paid one. */
export async function readPaidWins(
  c: Db,
  scope: OrgScope,
  memberId: string,
  now: Date,
): Promise<{ opponent: TugOpponentId; startedAt: Date }[]> {
  const { rows } = await orgQuery<{ opponent: number; started_at: Date }>(
    c,
    scope,
    `select opponent, started_at from tug_plays
     where org_id = $1 and member_id = $2 and reward_paid
       and week = date_trunc('week', $3::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date`,
    [memberId, now],
  );
  return rows.map((r) => ({ opponent: opponentByNo(r.opponent)!.id, startedAt: r.started_at }));
}

export function startAnswer(p: PlayRow, now: Date): TugStartAnswer {
  return {
    serverNow: now.toISOString(),
    play: {
      id: p.id,
      opponent: opponentByNo(p.opponent)!.id,
      status: p.status,
      rulesVersion: p.rules_version,
      seed: Number(p.seed),
      startedAt: p.started_at.toISOString(),
      matchEndsAt: p.match_ends_at.toISOString(),
      resultUntil: p.result_until.toISOString(),
      fee: p.fee,
      reward: p.reward,
    },
  };
}
