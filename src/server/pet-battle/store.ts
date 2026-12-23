import "server-only";
import { endOfWorkDate, workDateUtc7 } from "@/lib/presence/work-date";
import { parseStoredLookV2 } from "@/lib/character-look/refs";
import { payoutRows } from "@/lib/pet-battle/gates";
import type { MatchResult, Round } from "@/lib/pet-battle/match";
import type { PetMove, Side } from "@/lib/pet-battle/rules";
import {
  battleViewFor,
  type BattleAnswer,
  type BattlePet,
  type BattleRecord,
  type BattleStatus,
  type BattleView,
  type FighterBattle,
} from "@/lib/pet-battle/view";
import { itemKeyPrefix, uploadedItemKey } from "@/lib/sprites/wardrobe";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { insertLedgerRow } from "@/server/points/ledger";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type MatchRow = {
  id: string;
  room_id: string;
  challenger_id: string;
  opponent_id: string | null;
  stake: number;
  status: BattleStatus;
  opened_at: Date;
  started_at: Date | null;
};

const MATCH_COLUMNS =
  "id, room_id, challenger_id, opponent_id, stake, status, opened_at, started_at";

/** The DB clock at millisecond precision: the one clock of deadlines, expiry and the daily cap. */
export async function dbNow(c: Db, scope: OrgScope): Promise<Date> {
  const { rows } = await orgQuery<{ t: Date }>(
    c,
    scope,
    `select date_trunc('milliseconds', clock_timestamp()) as t
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
  );
  return rows[0]!.t;
}

export async function readMatch(c: Db, scope: OrgScope, id: string): Promise<MatchRow | null> {
  const { rows } = await orgQuery<MatchRow>(
    c,
    scope,
    `select ${MATCH_COLUMNS} from pet_battles where org_id = $1 and id = $2`,
    [id],
  );
  return rows[0] ?? null;
}

/** The match row locked to the end of the transaction; "skip" returns null when another transaction holds it. */
export async function lockMatch(
  c: Db,
  scope: OrgScope,
  id: string,
  mode: "wait" | "skip" = "wait",
): Promise<MatchRow | null> {
  const { rows } = await orgQuery<MatchRow>(
    c,
    scope,
    `select ${MATCH_COLUMNS} from pet_battles where org_id = $1 and id = $2
     for update${mode === "skip" ? " skip locked" : ""}`,
    [id],
  );
  return rows[0] ?? null;
}

export function sideOf(
  m: Pick<MatchRow, "challenger_id" | "opponent_id">,
  memberId: string | null,
): Side | null {
  if (memberId === null) return null;
  if (memberId === m.challenger_id) return "challenger";
  return memberId === m.opponent_id ? "opponent" : null;
}

/** The rounds of one match, pending moves included: for `match.ts` and `battleViewFor` only. */
export async function readRounds(c: Db, scope: OrgScope, matchId: string): Promise<Round[]> {
  const { rows } = await orgQuery<{
    round_no: number;
    deadline_at: Date;
    challenger_move: PetMove | null;
    opponent_move: PetMove | null;
    challenger_damage: number | null;
    opponent_damage: number | null;
    resolved_at: Date | null;
  }>(
    c,
    scope,
    `select round_no, deadline_at, challenger_move, opponent_move, challenger_damage, opponent_damage, resolved_at
     from pet_battle_rounds where org_id = $1 and match_id = $2 order by round_no`,
    [matchId],
  );
  return rows.map((r) => ({
    no: r.round_no,
    deadlineAt: r.deadline_at.getTime(),
    moves: { challenger: r.challenger_move, opponent: r.opponent_move },
    resolvedAt: r.resolved_at?.getTime() ?? null,
    damage:
      r.resolved_at === null
        ? null
        : { challenger: r.challenger_damage!, opponent: r.opponent_damage! },
  }));
}

/** Upserts rounds by number. The caller holds the match lock. */
export async function saveRounds(
  c: Db,
  scope: OrgScope,
  matchId: string,
  rounds: readonly Round[],
): Promise<void> {
  for (const r of rounds) {
    await orgQuery(
      c,
      scope,
      `insert into pet_battle_rounds (org_id, match_id, round_no, deadline_at, challenger_move, opponent_move,
         challenger_damage, opponent_damage, resolved_at)
       select o.org_id, $2::uuid, $3::smallint, $4::timestamptz, $5::text, $6::text, $7::smallint, $8::smallint,
         $9::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id, match_id, round_no) do update set
         challenger_move = excluded.challenger_move, opponent_move = excluded.opponent_move,
         challenger_damage = excluded.challenger_damage, opponent_damage = excluded.opponent_damage,
         resolved_at = excluded.resolved_at`,
      [
        matchId,
        r.no,
        new Date(r.deadlineAt),
        r.moves.challenger,
        r.moves.opponent,
        r.damage?.challenger ?? null,
        r.damage?.opponent ?? null,
        r.resolvedAt === null ? null : new Date(r.resolvedAt),
      ],
    );
  }
}

/**
 * The one writer of results (GAM-10 *Pot*): the payout or refund rows and `finished`, in the caller's transaction. The
 * caller holds the match lock and read `m.status = 'running'` under it; the amounts come from that locked row. The
 * members are locked `for key share`, in id order, which is compatible with the lock every spend holds.
 */
export async function finishMatch(
  c: Db,
  scope: OrgScope,
  m: MatchRow,
  result: MatchResult,
): Promise<void> {
  const ids = { challenger: m.challenger_id, opponent: m.opponent_id! };
  await orgQuery(
    c,
    scope,
    "select id from members where org_id = $1 and id = any($2::uuid[]) order by id for key share",
    [[ids.challenger, ids.opponent]],
  );
  for (const p of payoutRows(m.stake, result.outcome, result.winner)) {
    const row = await insertLedgerRow(c, scope, {
      memberId: ids[p.side],
      amount: p.amount,
      source: p.source,
      ref: m.id,
      reason: null,
      actor: "system",
    });
    if (!row.inserted) throw new Error("pet battle: ledger insert conflict");
  }
  const done = await orgQuery(
    c,
    scope,
    `update pet_battles set status = 'finished', outcome = $3, winner_id = $4, ended_at = $5
     where org_id = $1 and id = $2 and status = 'running' returning id`,
    [m.id, result.outcome, result.winner ? ids[result.winner] : null, new Date(result.endedAt)],
  );
  if (done.rows.length === 0) throw new Error("pet battle: match is not running");
}

type PetRow = { id: string; name: string; builtin_key: string | null; image_version: number };

const petOf = (r: PetRow): BattlePet => ({
  key: itemKeyPrefix({
    id: r.builtin_key ?? uploadedItemKey(r.id, r.image_version),
    slot: "pet",
  }),
  name: r.name,
});

/** The pet of a member's saved look, if it names a pet row of this org; never taken from a request. */
export async function readPet(
  c: Db,
  scope: OrgScope,
  look: unknown,
): Promise<{ id: string; pet: BattlePet } | null> {
  const id = parseStoredLookV2(look)?.pet;
  if (!id) return null;
  const { rows } = await orgQuery<PetRow>(
    c,
    scope,
    `select id, name, builtin_key, image_version from wardrobe_items
     where org_id = $1 and id = $2 and slot = 'pet'`,
    [id],
  );
  return rows[0] ? { id: rows[0].id, pet: petOf(rows[0]) } : null;
}

/**
 * Stakes counted against the daily cap (GAM-09): matches on either side that started on the UTC+7 day of `now`, except
 * finished draw and void ones.
 */
export async function stakedToday(
  c: Db,
  scope: OrgScope,
  memberId: string,
  now: Date,
): Promise<number> {
  const end = endOfWorkDate(workDateUtc7(now));
  const { rows } = await orgQuery<{ used: number }>(
    c,
    scope,
    `select coalesce(sum(stake), 0)::int as used from pet_battles
     where org_id = $1 and (challenger_id = $2 or opponent_id = $2)
       and started_at >= $3 and started_at < $4
       and not (status = 'finished' and outcome in ('draw', 'void'))`,
    [memberId, new Date(end - 24 * 3600_000), new Date(end)],
  );
  return rows[0]!.used;
}

/** The match with names and pets, ready for `battleViewFor`; null when it is not in the org. */
async function readRecord(c: Db, scope: OrgScope, id: string): Promise<BattleRecord | null> {
  const { rows } = await orgQuery<{
    id: string;
    room_id: string;
    status: BattleStatus;
    stake: number;
    opened_at: Date;
    ended_at: Date | null;
    outcome: BattleRecord["outcome"];
    winner_id: string | null;
    challenger_id: string;
    opponent_id: string | null;
    challenger_name: string | null;
    opponent_name: string | null;
    challenger_pet: PetRow;
    opponent_pet: PetRow | null;
  }>(
    c,
    scope,
    `select b.id, b.room_id, b.status, b.stake, b.opened_at, b.ended_at, b.outcome, b.winner_id,
       b.challenger_id, b.opponent_id, cm.display_name as challenger_name, om.display_name as opponent_name,
       json_build_object('id', cp.id, 'name', cp.name, 'builtin_key', cp.builtin_key,
         'image_version', cp.image_version) as challenger_pet,
       case when op.id is not null then json_build_object('id', op.id, 'name', op.name,
         'builtin_key', op.builtin_key, 'image_version', op.image_version) end as opponent_pet
     from pet_battles b
       join members cm on cm.org_id = b.org_id and cm.id = b.challenger_id
       join wardrobe_items cp on cp.org_id = b.org_id and cp.id = b.challenger_pet_id
       left join members om on om.org_id = b.org_id and om.id = b.opponent_id
       left join wardrobe_items op on op.org_id = b.org_id and op.id = b.opponent_pet_id
     where b.org_id = $1 and b.id = $2`,
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    roomId: r.room_id,
    status: r.status,
    stake: r.stake,
    challenger: {
      memberId: r.challenger_id,
      name: r.challenger_name ?? "",
      pet: petOf(r.challenger_pet),
    },
    opponent:
      r.opponent_id && r.opponent_pet
        ? { memberId: r.opponent_id, name: r.opponent_name ?? "", pet: petOf(r.opponent_pet) }
        : null,
    openedAt: r.opened_at.getTime(),
    endedAt: r.ended_at?.getTime() ?? null,
    outcome: r.outcome,
    winnerId: r.winner_id,
  };
}

/** One match as `viewerId` may see it. Call in a transaction that locks the match or reads one snapshot. */
export async function readMatchForView(
  c: Db,
  scope: OrgScope,
  id: string,
  viewerId: string | null,
): Promise<BattleView | null> {
  const record = await readRecord(c, scope, id);
  return record ? battleViewFor(viewerId, record, await readRounds(c, scope, id)) : null;
}

/** The answer of a write or of `/[id]`; `fighterId` must be a fighter of the match. */
export async function fighterAnswer(
  c: Db,
  scope: OrgScope,
  id: string,
  fighterId: string,
  now: Date,
): Promise<BattleAnswer> {
  const battle = (await readMatchForView(c, scope, id, fighterId)) as FighterBattle;
  return { serverNow: now.toISOString(), battle };
}

export type MemberRow = {
  id: string;
  sub: string;
  status: string;
  left_org_at: unknown;
  removal_requested_at: unknown;
  pixel_look_v2: unknown;
};

export const MEMBER_COLUMNS = "id, sub, status, left_org_at, removal_requested_at, pixel_look_v2";

export const notActive = (m: MemberRow): boolean =>
  m.status !== "active" || m.left_org_at !== null || m.removal_requested_at !== null;

/** The caller's member id from the verified sub; null for a D86 account or an unknown sub. */
export async function ownMemberId(
  c: Db,
  scope: OrgScope,
  caller: { sub: string; access: "member" | "super_admin" },
): Promise<string | null> {
  if (caller.access === "super_admin") return null;
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from members where org_id = $1 and sub = $2",
    [caller.sub],
  );
  return rows[0]?.id ?? null;
}
