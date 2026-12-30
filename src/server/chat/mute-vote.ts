import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { MUTE_LIMITS, type ChatMuteState } from "@/lib/chat/mute";
import { writeAudit } from "@/server/audit/write";
import { withBattleTx } from "@/server/pet-battle/tx";
import type { TxClient } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { notifyRoom, notifyRooms } from "@/server/realtime/notify";
import { Abort, refusal, type Db, type Result } from "./chat";
import { isMuted, readMuteState } from "./mute-state";
import { windowWhere } from "./sql";

type Caller = { scope: OrgScope; sub: string; tier: Tier; roomId: string; now: Date };

/**
 * `inTx` that runs `fn` again when Postgres aborts it as a deadlock victim: a vote locks two member rows by id, and the
 * member sync locks them in no order. `fn` reads everything again, under its new locks, with the request's `now`.
 */
async function inVoteTx<T>(pool: Db, fn: (c: TxClient) => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await withBattleTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}

/**
 * D275 lock order (rooms.ts): caller's and target's member rows by id `for no key update` -> room `for share` -> vote
 * rows -> mute row. Every writer of a target's votes and mute holds the target's row. Returns the caller's member id.
 */
async function lockVoter(
  c: TxClient,
  { scope, sub, roomId }: Caller,
  access: "member" | "super_admin",
  targetId: string,
): Promise<string> {
  const { rows: members } = await orgQuery<{ id: string; active: boolean; caller: boolean }>(
    c,
    scope,
    `select id, status = 'active' as active, sub = $2 as caller from members
     where org_id = $1 and (sub = $2 or id = $3::uuid) order by id for no key update`,
    [sub, targetId],
  );
  const { rows: room } = await orgQuery<{ disabled: boolean }>(
    c,
    scope,
    "select disabled_at is not null as disabled from rooms where org_id = $1 and id = $2 for share",
    [roomId],
  );
  if (!room[0]) throw new Abort(refusal(404, "not_found"));
  if (room[0].disabled) throw new Abort(refusal(422, "room_disabled"));
  const me = access === "super_admin" ? undefined : members.find((m) => m.caller);
  const target = members.find((m) => m.id === targetId);
  // The caller too: they can be deactivated between the request's auth check and this lock.
  if (!me?.active || me.id === targetId || !target?.active)
    throw new Abort(refusal(422, "not_allowed"));
  return me.id;
}

type Side = "agree" | "decline";

/**
 * Puts the caller on one side of a vote of this room; the first choice stays (D277). The third agreement mutes, the
 * third decline ends the vote without a mute. Call after `lockVoter`: its lock on the target's row is what gives one
 * side per member and one winner, since the two sides are two tables.
 */
async function cast(
  c: TxClient,
  { scope, sub, tier, roomId, now }: Caller,
  memberId: string,
  voteId: string,
  side: Side,
): Promise<ChatMuteState> {
  const nowIso = now.toISOString();
  const { rows: found } = await orgQuery<{
    target_id: string;
    started_by: string;
    open: boolean;
    voted: boolean;
    declined: boolean;
    target_muted: boolean;
  }>(
    c,
    scope,
    `select v.target_id, v.started_by, v.outcome is null and v.ends_at > $3::timestamptz as open,
            exists (select 1 from chat_mute_agree a
                    where a.org_id = v.org_id and a.vote_id = v.id and a.member_id = $4::uuid) as voted,
            exists (select 1 from chat_mute_decline d
                    where d.org_id = v.org_id and d.vote_id = v.id and d.member_id = $4::uuid) as declined,
            exists (select 1 from chat_mute u
                    where u.org_id = v.org_id and u.member_id = v.target_id and u.ends_at > $3::timestamptz)
              as target_muted
     from chat_mute_vote v where v.org_id = $1 and v.id = $2::uuid`,
    [voteId, nowIso, memberId],
  );
  const vote = found[0];
  if (!vote) throw new Abort(refusal(404, "not_found"));
  const state = () => readMuteState(c, scope, memberId, tier, roomId, now);
  if (vote.voted || vote.declined) return state();
  if (await isMuted(c, scope, sub, now)) throw new Abort(refusal(422, "chat_muted"));
  if (!vote.open || vote.target_muted) throw new Abort(refusal(409, "mute_vote_closed"));
  await insertChoice(c, scope, side, voteId, vote.target_id, memberId, now);
  const { rows: chosen } = await orgQuery<{ member_id: string }>(
    c,
    scope,
    `select member_id from ${CHOICE_TABLE[side]} where org_id = $1 and vote_id = $2::uuid
     order by created_at, member_id`,
    [voteId],
  );
  if (chosen.length < MUTE_LIMITS.needed) {
    await notifyRoom(c, scope, roomId, "chat");
    return state();
  }
  if (side === "decline") {
    // `lapsed`: failed, so those who agreed wait as after a vote that ran out.
    await orgQuery(
      c,
      scope,
      "update chat_mute_vote set outcome = 'lapsed' where org_id = $1 and id = $2::uuid",
      [voteId],
    );
    await writeAudit(c, scope, {
      actorSub: sub,
      action: "chat.mute_vote.declined",
      entity: "member",
      entityId: vote.target_id,
      meta: {
        voteId,
        roomId,
        startedBy: vote.started_by,
        decliners: chosen.map((a) => a.member_id),
      },
    });
    // Only this room: nothing changes in the others.
    await notifyRoom(c, scope, roomId, "chat");
    return state();
  }
  await orgQuery(
    c,
    scope,
    "update chat_mute_vote set outcome = 'muted' where org_id = $1 and id = $2::uuid",
    [voteId],
  );
  // Open votes about the same person in other rooms; a lapsed, unmarked one keeps its pause.
  await orgQuery(
    c,
    scope,
    `update chat_mute_vote set outcome = 'cancelled'
     where org_id = $1 and target_id = $2::uuid and outcome is null and ends_at > $3::timestamptz`,
    [vote.target_id, nowIso],
  );
  const endsAt = new Date(now.getTime() + MUTE_LIMITS.muteMin * 60_000).toISOString();
  await orgQuery(
    c,
    scope,
    `insert into chat_mute (org_id, member_id, room_id, vote_id, started_at, ends_at)
     select o.org_id, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid
     on conflict (org_id, member_id) do update
       set room_id = excluded.room_id, vote_id = excluded.vote_id, started_at = excluded.started_at,
           ends_at = excluded.ends_at
       where chat_mute.ends_at <= excluded.started_at`,
    [vote.target_id, roomId, voteId, nowIso, endsAt],
  );
  await writeAudit(c, scope, {
    actorSub: sub,
    action: "chat.mute",
    entity: "member",
    entityId: vote.target_id,
    meta: {
      voteId,
      roomId,
      startedBy: vote.started_by,
      voters: chosen.map((a) => a.member_id),
      endsAt,
    },
  });
  await notifyEveryRoom(c, scope);
  return state();
}

/** A mute starts or ends in every room. */
async function notifyEveryRoom(c: TxClient, scope: OrgScope): Promise<void> {
  const { rows: rooms } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from rooms where org_id = $1 and disabled_at is null",
  );
  await notifyRooms(
    c,
    scope,
    rooms.map((r) => r.id),
    "chat",
  );
}

const CHOICE_TABLE = { agree: "chat_mute_agree", decline: "chat_mute_decline" } as const;

async function insertChoice(
  c: TxClient,
  scope: OrgScope,
  side: Side,
  voteId: string,
  targetId: string,
  memberId: string,
  now: Date,
): Promise<void> {
  await orgQuery(
    c,
    scope,
    `insert into ${CHOICE_TABLE[side]} (org_id, vote_id, target_id, member_id, created_at)
     select o.org_id, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [voteId, targetId, memberId, now.toISOString()],
  );
}

/** Deletes the org's old votes (agreements and declines by cascade) and ended mutes, a bounded batch of each. */
async function sweepMutes(c: TxClient, scope: OrgScope, now: Date): Promise<void> {
  const nowIso = now.toISOString();
  // `materialized`: a subquery in `in (…)` can be rescanned and delete past the limit (BUG-042).
  await orgQuery(
    c,
    scope,
    `with doomed as materialized (
       select id from chat_mute_vote
       where org_id = $1 and created_at <= $2::timestamptz - interval '${MUTE_LIMITS.voteKeepDays} days'
       limit ${MUTE_LIMITS.sweepBatch} for update skip locked)
     delete from chat_mute_vote where org_id = $1 and id in (select id from doomed)`,
    [nowIso],
  );
  await orgQuery(
    c,
    scope,
    `with doomed as materialized (
       select member_id from chat_mute
       where org_id = $1 and ends_at <= $2::timestamptz - interval '${MUTE_LIMITS.muteKeepDays} days'
       limit ${MUTE_LIMITS.sweepBatch} for update skip locked)
     delete from chat_mute where org_id = $1 and member_id in (select member_id from doomed)`,
    [nowIso],
  );
}

/**
 * PRE-08 *Vote to mute*: start a vote about the author of a message of this room. The starter is the first agreement;
 * with a vote about that person already open here, this is an agreement to it.
 */
export function startMuteVote(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  messageId: string,
  now: Date = new Date(),
): Promise<Result<ChatMuteState>> {
  return inVoteTx(db, async (c) => {
    const caller = { scope, sub, tier, roomId, now };
    const nowIso = now.toISOString();
    const { rows: msg } = await orgQuery<{ author_id: string }>(
      c,
      scope,
      `select m.author_id from chat_message m
       where m.org_id = $1 and m.room_id = $2 and m.id = $3::bigint and ${windowWhere("$4")}`,
      [roomId, messageId, nowIso],
    );
    if (!msg[0]) throw new Abort(refusal(404, "not_found"));
    const targetId = msg[0].author_id;
    const memberId = await lockVoter(c, caller, access, targetId);
    if (await isMuted(c, scope, sub, now)) throw new Abort(refusal(422, "chat_muted"));
    const { rows: muted } = await orgQuery(
      c,
      scope,
      "select 1 from chat_mute where org_id = $1 and member_id = $2::uuid and ends_at > $3::timestamptz",
      [targetId, nowIso],
    );
    if (muted.length > 0) throw new Abort(refusal(409, "already_muted"));
    const { rows: open } = await orgQuery<{ id: string }>(
      c,
      scope,
      `select id from chat_mute_vote
       where org_id = $1 and room_id = $2 and target_id = $3::uuid and outcome is null
         and ends_at > $4::timestamptz`,
      [roomId, targetId, nowIso],
    );
    if (open[0]) return cast(c, caller, memberId, open[0].id, "agree");
    await orgQuery(
      c,
      scope,
      `update chat_mute_vote set outcome = 'lapsed'
       where org_id = $1 and room_id = $2 and target_id = $3::uuid and outcome is null
         and ends_at <= $4::timestamptz`,
      [roomId, targetId, nowIso],
    );
    // Only those who agreed to the failed vote wait, so a friend cannot shield someone with a vote that fails.
    const { rows: recent } = await orgQuery(
      c,
      scope,
      `select 1 from chat_mute_vote v
       where org_id = $1 and room_id = $2 and target_id = $3::uuid and outcome = 'lapsed'
         and ends_at > $4::timestamptz - interval '${MUTE_LIMITS.pauseMin} minutes'
         and exists (select 1 from chat_mute_agree a
                     where a.org_id = v.org_id and a.vote_id = v.id and a.member_id = $5::uuid) limit 1`,
      [roomId, targetId, nowIso, memberId],
    );
    if (recent.length > 0) throw new Abort(refusal(409, "mute_vote_recent"));
    const { rows: ins } = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into chat_mute_vote (org_id, room_id, target_id, started_by, created_at, ends_at)
       select o.org_id, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid returning id`,
      [
        roomId,
        targetId,
        memberId,
        nowIso,
        new Date(now.getTime() + MUTE_LIMITS.voteS * 1000).toISOString(),
      ],
    );
    const voteId = ins[0]!.id;
    await insertChoice(c, scope, "agree", voteId, targetId, memberId, now);
    await writeAudit(c, scope, {
      actorSub: sub,
      action: "chat.mute_vote.start",
      entity: "member",
      entityId: targetId,
      meta: { voteId, roomId },
    });
    await notifyRoom(c, scope, roomId, "chat");
    await sweepMutes(c, scope, now);
    return readMuteState(c, scope, memberId, tier, roomId, now);
  });
}

type Answer = (
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  voteId: string,
  now?: Date,
) => Promise<Result<ChatMuteState>>;

/** A member's choice on a vote of this room. A repeat, or the other side, answers the current state and writes nothing. */
function answerVote(side: Side): Answer {
  return (db, scope, sub, access, tier, roomId, voteId, now = new Date()) =>
    inVoteTx(db, async (c) => {
      const caller = { scope, sub, tier, roomId, now };
      const { rows } = await orgQuery<{ target_id: string }>(
        c,
        scope,
        "select target_id from chat_mute_vote where org_id = $1 and room_id = $2 and id = $3::uuid",
        [roomId, voteId],
      );
      if (!rows[0]) throw new Abort(refusal(404, "not_found"));
      const memberId = await lockVoter(c, caller, access, rows[0].target_id);
      return cast(c, caller, memberId, voteId, side);
    });
}

/** PRE-08 *Vote to mute*: agree to a vote of this room. */
export const agreeMuteVote = answerVote("agree");

/** PRE-08 *Vote to mute* (D277): decline a vote of this room. */
export const declineMuteVote = answerVote("decline");

/**
 * SIM-309.2: an Admin ends a running mute of anyone in the org, also their own; the route checks the tier. The row is
 * deleted (its check allows no shorter mute) and the audit log keeps what happened. Votes stay as they are, so there is
 * no pause. Lock order: the target's member row, which posts and votes about them hold too -> mute row.
 */
export function endMute(
  db: Db,
  scope: OrgScope,
  sub: string,
  memberId: string,
  now: Date = new Date(),
): Promise<Result<{ ended: boolean }>> {
  return inVoteTx(db, async (c) => {
    const { rows: member } = await orgQuery(
      c,
      scope,
      "select id from members where org_id = $1 and id = $2::uuid for no key update",
      [memberId],
    );
    if (!member[0]) throw new Abort(refusal(404, "not_found"));
    const { rows: gone } = await orgQuery<{ room_id: string; vote_id: string; ends_at: Date }>(
      c,
      scope,
      `delete from chat_mute where org_id = $1 and member_id = $2::uuid and ends_at > $3::timestamptz
       returning room_id, vote_id, ends_at`,
      [memberId, now.toISOString()],
    );
    if (!gone[0]) return { ended: false };
    await writeAudit(c, scope, {
      actorSub: sub,
      action: "chat.mute.end",
      entity: "member",
      entityId: memberId,
      meta: {
        voteId: gone[0].vote_id,
        roomId: gone[0].room_id,
        endsAt: gone[0].ends_at.toISOString(),
      },
    });
    await notifyEveryRoom(c, scope);
    return { ended: true };
  });
}
