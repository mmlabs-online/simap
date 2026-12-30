import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deleteMessage, listMessages, markRead, postMessage } from "./chat";
import { postImageMessage } from "./images";
import { agreeMuteVote, startMuteVote } from "./mute-vote";

let pool: pg.Pool;
/** Holds locks and watches them, so it never takes a connection the service needs. */
let other: pg.Pool;
const NOW = new Date("2026-12-30T05:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);
const S = 1000;
const MIN = 60_000;
const DAY = 86_400_000;

beforeAll(async () => {
  pool = testPool();
  other = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
  await other.end();
});

const rows = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows;
const count = async (from: string, values: unknown[]) =>
  (await rows(`select count(*)::int as n from ${from}`, values))[0].n as number;
const votes = (orgId: string) => count("chat_mute_vote where org_id = $1", [orgId]);
const agrees = (orgId: string) => count("chat_mute_agree where org_id = $1", [orgId]);
const mutes = (orgId: string) => count("chat_mute where org_id = $1", [orgId]);
const audits = (orgId: string, action: string) =>
  count("audit_log where org_id = $1 and action = $2", [orgId, action]);

type Person = { id: string; sub: string };

/** Org with rooms R1 and R2 and `n` members. */
async function world(n = 6) {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1");
  const r2 = await addRoom(pool, o.orgId, "R2");
  const people: Person[] = [];
  for (let i = 0; i < n; i++) {
    const id = await addMember(pool, o.orgId);
    people.push({ id, sub: (await rows("select sub from members where id = $1", [id]))[0].sub });
  }
  return { ...o, r1, r2, people };
}
type World = Awaited<ReturnType<typeof world>>;

/** A stored message (no rate limit, no lock). */
const say = async (w: World, author: Person, room = w.r1, createdAt = NOW) =>
  (
    await rows(
      `insert into chat_message (org_id, room_id, author_id, body, created_at) values ($1, $2, $3, 'm', $4)
       returning id::text as id`,
      [w.orgId, room, author.id, createdAt.toISOString()],
    )
  )[0].id as string;

const start = (w: World, who: Person, messageId: string, now = NOW, room = w.r1) =>
  startMuteVote(pool, w.scope, who.sub, "member", "user", room, messageId, now);
const agree = (w: World, who: Person, voteId: string, now = NOW, room = w.r1) =>
  agreeMuteVote(pool, w.scope, who.sub, "member", "user", room, voteId, now);
const post = (w: World, who: Person, now = NOW, room = w.r1) =>
  postMessage(pool, w.scope, who.sub, "member", room, "hi", now);
const image = (w: World, who: Person, requestId: string, now = NOW, room = w.r1) =>
  postImageMessage(
    pool,
    w.scope,
    who.sub,
    "member",
    room,
    { mime: "image/png", width: 1, height: 1, bytes: Buffer.from([1]) },
    requestId,
    now,
  );
const list = (w: World, who: Person, now = NOW, room = w.r1, tier: "user" | "admin" = "user") =>
  listMessages(pool, w.scope, who.sub, "member", tier, room, { limit: 50 }, now);
const stateOf = async (...a: Parameters<typeof list>) => {
  const r = await list(...a);
  if (!r.ok) throw new Error(r.code);
  return r.value.mute!;
};

/** Starts a vote about `target` in `room` and returns its id. */
async function open(w: World, starter: Person, target: Person, now = NOW, room = w.r1) {
  const r = await start(w, starter, await say(w, target, room, now), now, room);
  if (!r.ok) throw new Error(r.code);
  return r.value.votes.find((v) => v.target.memberId === target.id)!.id;
}

/** Mutes `target` at `now` with the votes of `a`, `b`, `c`. */
async function mute(w: World, target: Person, [a, b, c]: Person[], now = NOW, room = w.r1) {
  const id = await open(w, a!, target, now, room);
  expect(await agree(w, b!, id, now, room)).toMatchObject({ ok: true });
  expect(await agree(w, c!, id, now, room)).toMatchObject({ ok: true });
  return id;
}

/**
 * Real overlap: takes `lock` in a transaction, starts the calls one by one once the earlier ones wait (on the lock or
 * on each other), then releases.
 */
async function held<T>(
  lock: { sql: string; values?: unknown[] },
  calls: (() => Promise<T>)[],
): Promise<T[]> {
  const c = await other.connect();
  try {
    await c.query("begin");
    await c.query(lock.sql, lock.values ?? []);
    const started: Promise<T>[] = [];
    for (const call of calls) {
      const p = call();
      p.catch(() => {});
      started.push(p);
      await waiting(started.length);
    }
    await c.query("commit");
    return await Promise.all(started);
  } finally {
    await c.query("rollback").catch(() => {});
    c.release();
  }
}
/** Until `n` backends of this database wait on a lock, at most 1 s (a call that needs no lock never waits). */
async function waiting(n: number) {
  for (let i = 0; i < 50; i++) {
    const { rows: r } = await other.query(
      `select count(*)::int as n from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if (r[0].n >= n) return;
    await new Promise((res) => setTimeout(res, 20));
  }
}
const tableLock = (table: string) => ({ sql: `lock table ${table} in exclusive mode` });

const refusedWith = (status: number, code: string) => ({ ok: false, status, code });

describe("mute vote (db)", () => {
  it("start: count 1, voted only for the starter, one audit row; works on an unsent message", async () => {
    const w = await world();
    const [a, b, t] = w.people as [Person, Person, Person];
    const msg = await say(w, t);
    expect(
      await deleteMessage(pool, w.scope, t.sub, "member", "user", w.r1, msg, NOW),
    ).toMatchObject({ ok: true });
    const r = await start(w, a, msg);
    expect(r).toEqual({
      ok: true,
      value: {
        votes: [
          {
            id: expect.any(String),
            target: { memberId: t.id, displayName: "Test Member" },
            count: 1,
            voted: true,
            declines: 0,
            declined: false,
            endsInS: 60,
          },
        ],
        muted: [],
        mine: null,
      },
    });
    expect((await stateOf(w, b)).votes).toMatchObject([{ count: 1, voted: false }]);
    expect(
      await rows(
        "select entity, entity_id, actor_sub, meta from audit_log where org_id = $1 and action = $2",
        [w.orgId, "chat.mute_vote.start"],
      ),
    ).toEqual([
      {
        entity: "member",
        entity_id: t.id,
        actor_sub: a.sub,
        meta: { voteId: r.ok && r.value.votes[0]!.id, roomId: w.r1 },
      },
    ]);
  });

  it("self: no start on an own message, no agreement about oneself, nothing written", async () => {
    const w = await world();
    const [a, t] = w.people as [Person, Person];
    const notAllowed = refusedWith(422, "not_allowed");
    expect(await start(w, t, await say(w, t))).toEqual(notAllowed);
    expect(await votes(w.orgId)).toBe(0);
    const id = await open(w, a, t);
    expect(await agree(w, t, id)).toEqual(notAllowed);
    expect(await start(w, t, await say(w, t))).toEqual(notAllowed);
    expect(await agrees(w.orgId)).toBe(1);
    expect(
      await agreeMuteVote(pool, w.scope, a.sub, "super_admin", "admin", w.r1, id, NOW),
    ).toEqual(notAllowed);
  });

  it("each person counts once, also 5 times in parallel", async () => {
    const w = await world();
    const [a, b, t] = w.people as [Person, Person, Person];
    const id = await open(w, a, t);
    expect(await agree(w, a, id)).toMatchObject({ ok: true, value: { votes: [{ count: 1 }] } });
    const all = await held(
      tableLock("chat_mute_agree"),
      Array.from({ length: 5 }, () => () => agree(w, b, id)),
    );
    for (const r of all) expect(r).toMatchObject({ ok: true, value: { votes: [{ count: 2 }] } });
    expect(await agrees(w.orgId)).toBe(2);
  });

  it("parallel starts: one vote, count 2", async () => {
    const w = await world();
    const [a, b, t] = w.people as [Person, Person, Person];
    const msg = await say(w, t);
    const all = await held(tableLock("chat_mute_vote"), [
      () => start(w, a, msg),
      () => start(w, b, msg),
    ]);
    for (const r of all) expect(r.ok).toBe(true);
    expect(await votes(w.orgId)).toBe(1);
    expect((await stateOf(w, a)).votes).toMatchObject([{ count: 2 }]);
    expect(await audits(w.orgId, "chat.mute_vote.start")).toBe(1);
  });

  it("parallel agreements: one mute of exactly 15 minutes and one audit row", async () => {
    const w = await world();
    const [a, b, t, ...rest] = w.people as Person[];
    const voters = [b!, ...rest];
    const id = await open(w, a!, t!);
    const all = await held(
      tableLock("chat_mute_agree"),
      voters.map((v) => () => agree(w, v, id, at(5 * S))),
    );
    expect(all.filter((r) => r.ok)).toHaveLength(2);
    for (const r of all.filter((r) => !r.ok)) {
      expect(r).toEqual(refusedWith(409, "mute_vote_closed"));
    }
    expect(await agrees(w.orgId)).toBe(3);
    expect(await audits(w.orgId, "chat.mute")).toBe(1);
    const [m] = await rows("select * from chat_mute where org_id = $1", [w.orgId]);
    expect(m).toMatchObject({ member_id: t!.id, room_id: w.r1, vote_id: id });
    expect(m.started_at).toEqual(at(5 * S));
    expect(m.ends_at).toEqual(at(5 * S + 15 * MIN));
    const [log] = await rows(
      "select entity_id, meta from audit_log where org_id = $1 and action = 'chat.mute'",
      [w.orgId],
    );
    expect(log.entity_id).toBe(t!.id);
    expect(log.meta).toMatchObject({ voteId: id, roomId: w.r1, startedBy: a!.id });
    expect(log.meta.voters).toHaveLength(3);
  });

  it("opposite votes in parallel: no deadlock", async () => {
    const w = await world(2);
    const [a, b] = w.people as [Person, Person];
    const ma = await say(w, a);
    const mb = await say(w, b);
    for (let i = 0; i < 20; i++) {
      const now = at(i * 11 * MIN);
      const all = await Promise.all([start(w, a, mb, now), start(w, b, ma, now)]);
      expect(all.map((r) => r.ok)).toEqual([true, true]);
    }
  });

  it("a post racing the third agreement is refused once the mute commits", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    await agree(w, b!, id);
    // The agreement stalls at the mute row while it holds the target's row; the post waits behind it.
    const [agreed, posted] = await held<{ ok: boolean }>(tableLock("chat_mute"), [
      () => agree(w, c!, id),
      () => post(w, t!, at(2 * S)),
    ]);
    expect(agreed!.ok).toBe(true);
    expect(posted).toEqual(refusedWith(422, "chat_muted"));
  });

  it("posts while muted: text, image and replay refused in every room; reading and unsend work", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const sent = randomUUID();
    expect(await image(w, t!, sent, at(-10 * S))).toMatchObject({ ok: true });
    const own = await say(w, t!);
    await mute(w, t!, [a!, b!, c!]);
    const before = await count("chat_message where org_id = $1", [w.orgId]);
    const muted = refusedWith(422, "chat_muted");
    for (const room of [w.r1, w.r2]) {
      expect(await post(w, t!, at(5 * S), room)).toEqual(muted);
      expect(await image(w, t!, randomUUID(), at(5 * S), room)).toEqual(muted);
    }
    expect(await image(w, t!, sent, at(5 * S))).toEqual(muted);
    expect(await count("chat_message where org_id = $1", [w.orgId])).toBe(before);
    expect(await list(w, t!, at(5 * S))).toMatchObject({ ok: true, value: { canPost: true } });
    expect(
      await markRead(pool, w.scope, t!.sub, "member", "user", w.r1, own, at(5 * S)),
    ).toMatchObject({ ok: true });
    expect(
      await deleteMessage(pool, w.scope, t!.sub, "member", "user", w.r1, own, at(5 * S)),
    ).toMatchObject({ ok: true });
    // The stored image replays normally once the mute has ended.
    expect(await image(w, t!, sent, at(15 * MIN))).toMatchObject({
      ok: true,
      value: { replay: true },
    });
  });

  it("boundaries: the last ms of a mute and of a vote", async () => {
    const w = await world();
    const [a, b, c, t, u] = w.people as Person[];
    await mute(w, t!, [a!, b!, c!]);
    expect(await post(w, t!, at(15 * MIN - 1))).toEqual(refusedWith(422, "chat_muted"));
    expect(await post(w, t!, at(15 * MIN))).toMatchObject({ ok: true });
    const id = await open(w, a!, u!);
    expect(await agree(w, b!, id, at(60 * S - 1))).toMatchObject({ ok: true });
    expect(await agree(w, c!, id, at(60 * S))).toEqual(refusedWith(409, "mute_vote_closed"));
    // Someone who had already agreed just gets the state.
    expect(await agree(w, b!, id, at(60 * S))).toMatchObject({ ok: true });
  });

  it("lapse: the vote leaves the list and the next allowed start marks it", async () => {
    const w = await world();
    const [a, b, t] = w.people as [Person, Person, Person];
    const id = await open(w, a, t);
    expect((await stateOf(w, b, at(59 * S))).votes).toHaveLength(1);
    expect((await stateOf(w, b, at(60 * S))).votes).toEqual([]);
    await open(w, b, t, at(11 * MIN));
    expect(await rows("select outcome from chat_mute_vote where id = $1", [id])).toEqual([
      { outcome: "lapsed" },
    ]);
  });

  it("pause: 10 minutes after a failed vote, only for those who agreed to it, that person and room", async () => {
    const w = await world();
    const [a, b, c, t, u] = w.people as Person[];
    const id = await open(w, a!, t!);
    expect(await agree(w, b!, id)).toMatchObject({ ok: true });
    const msg = await say(w, t!);
    const end = 60 * S;
    const recent = refusedWith(409, "mute_vote_recent");
    for (const who of [a!, b!]) {
      expect(await start(w, who, msg, at(end))).toEqual(recent);
      expect(await start(w, who, msg, at(end + 10 * MIN - 1))).toEqual(recent);
    }
    expect(await votes(w.orgId)).toBe(1);
    expect(await start(w, b!, await say(w, u!), at(end))).toMatchObject({ ok: true });
    expect(await start(w, b!, await say(w, t!, w.r2), at(end), w.r2)).toMatchObject({ ok: true });
    expect(await start(w, b!, msg, at(end + 10 * MIN))).toMatchObject({ ok: true });
  });

  it("pause: anyone else starts again at once, and those who wait can still agree", async () => {
    const w = await world();
    const [a, , c, t] = w.people as Person[];
    await open(w, a!, t!);
    const msg = await say(w, t!);
    const again = at(60 * S);
    expect(await start(w, c!, msg, again)).toMatchObject({ ok: true });
    // With a vote open, a start is an agreement to it, also for someone who waits.
    expect(await start(w, a!, msg, again)).toMatchObject({
      ok: true,
      value: { votes: [{ count: 2, voted: true }] },
    });
  });

  it("no pause after a mute ends or for a cancelled vote", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const cancelled = await open(w, a!, t!, NOW, w.r2);
    await mute(w, t!, [a!, b!, c!]);
    expect(await rows("select outcome from chat_mute_vote where id = $1", [cancelled])).toEqual([
      { outcome: "cancelled" },
    ]);
    const later = at(15 * MIN);
    for (const room of [w.r1, w.r2]) {
      expect(await start(w, a!, await say(w, t!, room), later, room)).toMatchObject({ ok: true });
    }
  });

  it("no maximum: one member starts 5 votes about 5 authors in a row", async () => {
    const w = await world();
    const [a, ...authors] = w.people as Person[];
    for (const t of authors) await open(w, a!, t);
    expect(await votes(w.orgId)).toBe(5);
  });

  it("a muted member cannot start or agree; a muted target is already_muted", async () => {
    const w = await world();
    const [a, b, c, t, u] = w.people as Person[];
    const id = await open(w, a!, u!, at(MIN));
    await mute(w, t!, [a!, b!, c!]);
    expect(await start(w, t!, await say(w, u!), at(MIN))).toEqual(refusedWith(422, "chat_muted"));
    expect(await agree(w, t!, id, at(MIN))).toEqual(refusedWith(422, "chat_muted"));
    expect(await start(w, a!, await say(w, t!), at(MIN))).toEqual(
      refusedWith(409, "already_muted"),
    );
  });

  it("org scope: another org's room, message and vote are 404, no row", async () => {
    const w = await world();
    const o = await world();
    const [a] = w.people as [Person];
    const [oa, ot] = o.people as [Person, Person];
    const msg = await say(o, ot);
    const id = await open(o, oa, ot);
    const notFound = refusedWith(404, "not_found");
    expect(await start(w, a, msg, NOW, o.r1)).toEqual(notFound);
    expect(await start(w, a, msg)).toEqual(notFound);
    expect(await agree(w, a, id, NOW, o.r1)).toEqual(notFound);
    expect(await agree(w, a, id)).toEqual(notFound);
    expect(await votes(w.orgId)).toBe(0);
    expect(await agrees(o.orgId)).toBe(1);
  });

  it("inactive target, disabled room, deleted room", async () => {
    const w = await world();
    const [a, b, c, t, u, x] = w.people as Person[];
    await mute(w, t!, [a!, b!, c!]);
    const msg = await say(w, u!);
    const id = await open(w, a!, u!);
    await pool.query("update members set status = 'deactivated' where id = $1", [u!.id]);
    expect((await stateOf(w, a!)).votes).toEqual([]);
    expect(await agree(w, b!, id)).toEqual(refusedWith(422, "not_allowed"));
    expect(await start(w, b!, msg)).toEqual(refusedWith(422, "not_allowed"));

    const msg2 = await say(w, x!, w.r2);
    const id2 = await open(w, a!, x!, NOW, w.r2);
    expect(await disableRoom(pool, w.scope, a!.sub, w.r2)).toMatchObject({ ok: true });
    expect(await agree(w, b!, id2, NOW, w.r2)).toEqual(refusedWith(422, "room_disabled"));
    // Disabling a room deletes its messages.
    expect(await start(w, b!, msg2, NOW, w.r2)).toEqual(refusedWith(404, "not_found"));

    expect(await deleteRoom(pool, w.scope, a!.sub, w.r1, true)).toMatchObject({ ok: true });
    expect(await count("chat_mute_vote where room_id = $1", [w.r1])).toBe(0);
    expect(await mutes(w.orgId)).toBe(1);
  });

  it("list state: this room, another room, an Admin; no voter ids", async () => {
    const w = await world();
    const [a, b, c, t, d] = w.people as Person[];
    await mute(w, t!, [a!, b!, c!]);
    const entry = {
      memberId: t!.id,
      displayName: "Test Member",
      endsAt: at(15 * MIN).toISOString(),
      endsInS: 900,
    };
    const mine = { endsAt: entry.endsAt, endsInS: 900 };
    expect(await stateOf(w, d!)).toEqual({ votes: [], muted: [entry], mine: null });
    expect(await stateOf(w, d!, NOW, w.r2)).toEqual({ votes: [], muted: [], mine: null });
    expect(await stateOf(w, d!, NOW, w.r2, "admin")).toMatchObject({ muted: [entry] });
    expect(await stateOf(w, t!, NOW, w.r2)).toEqual({ votes: [], muted: [], mine });
    const id = await open(w, a!, d!);
    await agree(w, b!, id);
    const json = JSON.stringify(await stateOf(w, c!, NOW, w.r1, "admin"));
    for (const p of [a!, b!, c!]) {
      expect(json).not.toContain(p.id);
      expect(json).not.toContain(p.sub);
    }
    expect((await stateOf(w, d!, at(15 * MIN))).muted).toEqual([]);
    const older = await listMessages(
      pool,
      w.scope,
      d!.sub,
      "member",
      "user",
      w.r1,
      { limit: 50, before: "999999999" },
      NOW,
    );
    expect(older.ok && "mute" in older.value).toBe(false);
  });

  it("signals: a start signals its room; a mute signals each enabled room once", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const r3 = await addRoom(pool, w.orgId, "R3");
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      r3,
      a!.sub,
    ]);
    const listener = await other.connect();
    const got: string[] = [];
    listener.on("notification", (n) => {
      const p = JSON.parse(n.payload!);
      if (p.org === w.orgId) got.push(`${p.room}:${p.kind}`);
    });
    try {
      await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
      const signals = async (fn: () => Promise<unknown>) => {
        got.length = 0;
        await fn();
        await new Promise((res) => setTimeout(res, 200));
        return [...got].sort();
      };
      let id = "";
      expect(await signals(async () => (id = await open(w, a!, t!)))).toEqual([`${w.r1}:chat`]);
      expect(await signals(() => agree(w, b!, id))).toEqual([`${w.r1}:chat`]);
      expect(await signals(() => agree(w, c!, id))).toEqual(
        [`${w.r1}:chat`, `${w.r2}:chat`].sort(),
      );
      expect(await signals(() => agree(w, c!, id))).toEqual([]);
    } finally {
      await listener.query(`unlisten ${ROOM_EVENTS_CHANNEL}`);
      listener.release();
    }
  });

  it("sweep: votes after 7 days and ended mutes after 1 day, 100 each, this org only", async () => {
    const w = await world();
    const o = await world();
    const [a, b, t] = w.people as [Person, Person, Person];
    const seedOld = async (x: World, votesN: number) => {
      const [s, target] = x.people as [Person, Person];
      await pool.query(
        `insert into chat_mute_vote (org_id, room_id, target_id, started_by, created_at, ends_at, outcome)
         select $1, $2, $3, $4, c, c + interval '60 seconds', 'lapsed'
         from (select $5::timestamptz as c from generate_series(1, $6)) g`,
        [x.orgId, x.r1, target.id, s.id, at(-7 * DAY).toISOString(), votesN],
      );
    };
    await seedOld(w, 101);
    await seedOld(o, 1);
    const ended = async (x: World, who: Person, endsAt: Date) =>
      pool.query(
        `insert into chat_mute (org_id, member_id, room_id, vote_id, started_at, ends_at)
         values ($1, $2, $3, gen_random_uuid(), $4::timestamptz - interval '15 minutes', $4)`,
        [x.orgId, who.id, x.r1, endsAt.toISOString()],
      );
    await ended(w, a, at(-DAY));
    await ended(w, b, at(-DAY + S));
    await ended(o, o.people[0]!, at(-DAY));
    await open(w, a, t);
    expect(await votes(w.orgId)).toBe(2);
    expect(await votes(o.orgId)).toBe(1);
    expect(await rows("select member_id from chat_mute where org_id = $1", [w.orgId])).toEqual([
      { member_id: b.id },
    ]);
    expect(await mutes(o.orgId)).toBe(1);
  });

  it("deadlock with a lock in no order (member sync): the retry still mutes, once", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    expect(await agree(w, b!, id)).toMatchObject({ ok: true });
    const [low, high] = [c!, t!].sort((x, y) => (x.id < y.id ? -1 : 1));
    const sync = await other.connect();
    const lock = (p: Person) =>
      sync.query("select 1 from members where id = $1 for update", [p.id]);
    try {
      await sync.query("begin");
      await lock(high!);
      const third = agree(w, c!, id);
      third.catch(() => {});
      await waiting(1);
      // The agreement holds `low` and waits for `high`; this closes the cycle and it, waiting longer, is the victim.
      await lock(low!);
      await sync.query("commit");
      expect(await third).toMatchObject({ ok: true });
    } finally {
      await sync.query("rollback").catch(() => {});
      sync.release();
    }
    expect(await mutes(w.orgId)).toBe(1);
    expect(await audits(w.orgId, "chat.mute")).toBe(1);
    expect(await agrees(w.orgId)).toBe(3);
  });

  it("an inactive caller cannot start or agree, nothing written", async () => {
    const w = await world();
    const [a, b, t, u] = w.people as Person[];
    const id = await open(w, a!, t!);
    const msg = await say(w, u!);
    await pool.query("update members set status = 'deactivated' where id = $1", [b!.id]);
    expect(await agree(w, b!, id)).toEqual(refusedWith(422, "not_allowed"));
    expect(await start(w, b!, msg)).toEqual(refusedWith(422, "not_allowed"));
    expect(await votes(w.orgId)).toBe(1);
    expect(await agrees(w.orgId)).toBe(1);
  });

  it("the list leaves out the vote of a disabled room", async () => {
    const w = await world();
    const [a, b, t] = w.people as Person[];
    await open(w, a!, t!);
    expect(await disableRoom(pool, w.scope, a!.sub, w.r1)).toMatchObject({ ok: true });
    expect((await stateOf(w, b!, NOW, w.r1, "admin")).votes).toEqual([]);
    expect(await votes(w.orgId)).toBe(1);
  });

  it("an agreement timed before a mute that another room's lapsed vote missed is closed", async () => {
    const w = await world();
    const [a, b, c, t, d] = w.people as Person[];
    const stale = await open(w, a!, t!, NOW, w.r2);
    // The mute lands after that vote's end, so it is not cancelled; this request's clock was read before the end.
    await mute(w, t!, [a!, b!, c!], at(61 * S));
    expect(await agree(w, d!, stale, at(59 * S), w.r2)).toEqual(
      refusedWith(409, "mute_vote_closed"),
    );
    expect(await count("chat_mute_agree where vote_id = $1", [stale])).toBe(1);
  });
});
