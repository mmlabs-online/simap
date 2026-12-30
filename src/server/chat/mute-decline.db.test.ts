import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { listMessages, postMessage } from "./chat";
import { agreeMuteVote, declineMuteVote, startMuteVote } from "./mute-vote";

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
const declines = (orgId: string) => count("chat_mute_decline where org_id = $1", [orgId]);
const agrees = (orgId: string) => count("chat_mute_agree where org_id = $1", [orgId]);
const mutes = (orgId: string) => count("chat_mute where org_id = $1", [orgId]);
const audits = (orgId: string, action: string) =>
  count("audit_log where org_id = $1 and action = $2", [orgId, action]);

type Person = { id: string; sub: string };

/** Org with rooms R1 and R2 and `n` members. */
async function world(n = 7) {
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
const decline = (w: World, who: Person, voteId: string, now = NOW, room = w.r1) =>
  declineMuteVote(pool, w.scope, who.sub, "member", "user", room, voteId, now);
const post = (w: World, who: Person, now = NOW, room = w.r1) =>
  postMessage(pool, w.scope, who.sub, "member", room, "hi", now);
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
/** Stalls every insert of either side; reads still run. */
const bothSides = { sql: "lock table chat_mute_agree, chat_mute_decline in exclusive mode" };

const refusedWith = (status: number, code: string) => ({ ok: false, status, code });

const outcomeOf = async (voteId: string) =>
  (await rows("select outcome from chat_mute_vote where id = $1", [voteId]))[0].outcome;

describe("mute vote, declining (db)", () => {
  it("a decline counts apart from agreements, only for that member; a repeat writes nothing", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    const side = { count: 1, declines: 1 };
    expect(await decline(w, b!, id)).toMatchObject({
      ok: true,
      value: { votes: [{ ...side, voted: false, declined: true }] },
    });
    expect((await stateOf(w, c!)).votes).toMatchObject([
      { ...side, voted: false, declined: false },
    ]);
    expect((await stateOf(w, a!)).votes).toMatchObject([{ ...side, voted: true, declined: false }]);
    expect(await decline(w, b!, id)).toMatchObject({ ok: true, value: { votes: [side] } });
    expect(await declines(w.orgId)).toBe(1);
    expect(await agrees(w.orgId)).toBe(1);
    expect(await audits(w.orgId, "chat.mute_vote.declined")).toBe(0);
  });

  it("the first choice stays; the starter cannot decline; a decliner's start writes nothing", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    const msg = await say(w, t!);
    expect(await agree(w, b!, id)).toMatchObject({ ok: true });
    expect(await decline(w, b!, id)).toMatchObject({
      ok: true,
      value: { votes: [{ count: 2, declines: 0, voted: true, declined: false }] },
    });
    expect(await decline(w, a!, id)).toMatchObject({ ok: true });
    expect(await decline(w, c!, id)).toMatchObject({ ok: true });
    for (const again of [() => agree(w, c!, id), () => start(w, c!, msg)]) {
      expect(await again()).toMatchObject({
        ok: true,
        value: { votes: [{ count: 2, declines: 1, voted: false, declined: true }] },
      });
    }
    expect(await agrees(w.orgId)).toBe(2);
    expect(await declines(w.orgId)).toBe(1);
    expect(await mutes(w.orgId)).toBe(0);
  });

  it("one person agreeing and declining 5 times in parallel ends on one side, once", async () => {
    const w = await world();
    const [a, b, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    const all = await held(
      bothSides,
      Array.from({ length: 5 }, (_, i) => () => (i % 2 ? decline : agree)(w, b!, id)),
    );
    for (const r of all) expect(r.ok).toBe(true);
    expect((await agrees(w.orgId)) - 1 + (await declines(w.orgId))).toBe(1);
  });

  it("the third decline ends the vote: no mute, outcome lapsed, one audit row, the person can post", async () => {
    const w = await world();
    const [a, b, c, d, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    await agree(w, b!, id);
    await decline(w, c!, id);
    await decline(w, d!, id);
    const e = w.people[5]!;
    const third = await decline(w, e, id, at(5 * S));
    expect(third).toMatchObject({ ok: true, value: { votes: [], muted: [] } });
    expect(await outcomeOf(id)).toBe("lapsed");
    expect(await mutes(w.orgId)).toBe(0);
    expect(await post(w, t!, at(6 * S))).toMatchObject({ ok: true });
    expect(
      await rows(
        "select entity, entity_id, actor_sub, meta from audit_log where org_id = $1 and action = $2",
        [w.orgId, "chat.mute_vote.declined"],
      ),
    ).toEqual([
      {
        entity: "member",
        entity_id: t!.id,
        actor_sub: e.sub,
        meta: {
          voteId: id,
          roomId: w.r1,
          startedBy: a!.id,
          decliners: expect.arrayContaining([c!.id, d!.id, e.id]),
        },
      },
    ]);
    expect(await audits(w.orgId, "chat.mute")).toBe(0);
  });

  it("4 declines in parallel: 3 count, the vote ends once", async () => {
    const w = await world();
    const [a, t, ...rest] = w.people as Person[];
    const id = await open(w, a!, t!);
    const all = await held(
      bothSides,
      rest.slice(0, 4).map((v) => () => decline(w, v, id)),
    );
    expect(all.filter((r) => r.ok)).toHaveLength(3);
    for (const r of all.filter((r) => !r.ok))
      expect(r).toEqual(refusedWith(409, "mute_vote_closed"));
    expect(await declines(w.orgId)).toBe(3);
    expect(await outcomeOf(id)).toBe("lapsed");
    expect(await audits(w.orgId, "chat.mute_vote.declined")).toBe(1);
  });

  it("2 against 2, then the third of each side at once: exactly one side wins (10 times)", async () => {
    for (let i = 0; i < 10; i++) {
      const w = await world();
      const [a, b, c, d, e, f, t] = w.people as Person[];
      const id = await open(w, a!, t!);
      await agree(w, b!, id);
      await decline(w, c!, id);
      await decline(w, d!, id);
      const yes = () => agree(w, e!, id);
      const no = () => decline(w, f!, id);
      const agreeFirst = i % 2 === 0;
      const [first, second] = await held(bothSides, agreeFirst ? [yes, no] : [no, yes]);
      expect(first).toMatchObject({ ok: true });
      expect(second).toEqual(refusedWith(409, "mute_vote_closed"));
      expect(await outcomeOf(id)).toBe(agreeFirst ? "muted" : "lapsed");
      expect(await mutes(w.orgId)).toBe(agreeFirst ? 1 : 0);
      expect(await audits(w.orgId, "chat.mute")).toBe(agreeFirst ? 1 : 0);
      expect(await audits(w.orgId, "chat.mute_vote.declined")).toBe(agreeFirst ? 0 : 1);
      expect((await agrees(w.orgId)) + (await declines(w.orgId))).toBe(5);
    }
  }, 30_000);

  it("pause after declines: those who agreed wait until 10 minutes after the 60 seconds; others do not", async () => {
    const w = await world();
    const [a, b, c, d, e, t] = w.people as Person[];
    const id = await open(w, a!, t!);
    await agree(w, b!, id);
    for (const p of [c!, d!, e!]) expect(await decline(w, p, id)).toMatchObject({ ok: true });
    const msg = await say(w, t!);
    const recent = refusedWith(409, "mute_vote_recent");
    for (const who of [a!, b!]) {
      expect(await start(w, who, msg, at(S))).toEqual(recent);
      expect(await start(w, who, msg, at(60 * S + 10 * MIN - 1))).toEqual(recent);
    }
    expect(await start(w, a!, msg, at(60 * S + 10 * MIN))).toMatchObject({ ok: true });
  });

  it("no pause for a decliner or a new person: they start again at once", async () => {
    for (const starter of [2, 6]) {
      const w = await world();
      const [a, b, c, d, e, t] = w.people as Person[];
      const id = await open(w, a!, t!);
      await agree(w, b!, id);
      for (const p of [c!, d!, e!]) await decline(w, p, id);
      expect(await start(w, w.people[starter]!, await say(w, t!), at(S))).toMatchObject({
        ok: true,
        value: { votes: [{ count: 1, declines: 0 }] },
      });
    }
  });

  it("refusals: who may not agree may not decline, and nothing is written", async () => {
    const w = await world();
    const o = await world();
    const [a, b, c, d, t, u, x] = w.people as Person[];
    const id = await open(w, a!, u!);
    const notAllowed = refusedWith(422, "not_allowed");
    const closed = refusedWith(409, "mute_vote_closed");
    const notFound = refusedWith(404, "not_found");
    expect(await decline(w, u!, id)).toEqual(notAllowed);
    expect(
      await declineMuteVote(pool, w.scope, b!.sub, "super_admin", "admin", w.r1, id, NOW),
    ).toEqual(notAllowed);
    await pool.query("update members set status = 'deactivated' where id = $1", [x!.id]);
    expect(await decline(w, x!, id)).toEqual(notAllowed);
    expect(await decline(w, b!, id, at(60 * S))).toEqual(closed);
    expect(await decline(w, b!, id, NOW, w.r2)).toEqual(notFound);
    expect(await decline(o, o.people[0]!, id)).toEqual(notFound);
    expect(await decline(w, b!, id, NOW, o.r1)).toEqual(notFound);

    await mute(w, t!, [a!, b!, c!]);
    expect(await decline(w, t!, id)).toEqual(refusedWith(422, "chat_muted"));
    const muted = (
      await rows("select id from chat_mute_vote where org_id = $1 and outcome = 'muted'", [w.orgId])
    )[0].id as string;
    expect(await decline(w, d!, muted)).toEqual(closed);
    expect(await declines(w.orgId)).toBe(0);

    for (const p of [b!, c!, d!]) await decline(w, p, id);
    expect(await decline(w, a!, id)).toMatchObject({ ok: true }); // had agreed: the state
    const fresh = await world();
    const [fa, fb, fc, fd, fe, ft] = fresh.people as Person[];
    const done = await open(fresh, fa!, ft!);
    for (const p of [fb!, fc!, fd!]) await decline(fresh, p, done);
    expect(await agree(fresh, fe!, done)).toEqual(closed);
    expect(await decline(fresh, fe!, done)).toEqual(closed);
    expect(await declines(fresh.orgId)).toBe(3);

    const id2 = await open(fresh, fa!, fb!, NOW, fresh.r2);
    expect(await disableRoom(pool, fresh.scope, fa!.sub, fresh.r2)).toMatchObject({ ok: true });
    expect(await decline(fresh, fc!, id2, NOW, fresh.r2)).toEqual(
      refusedWith(422, "room_disabled"),
    );
    expect(await declines(fresh.orgId)).toBe(3);
  });

  it("list: a declined vote shows in its room until 15 s after its 60 seconds, without voter ids", async () => {
    const w = await world();
    const [a, b, c, d, t, viewer] = w.people as Person[];
    const id = await open(w, a!, t!);
    for (const p of [b!, c!, d!]) await decline(w, p, id, at(5 * S));
    const line = { id, target: { memberId: t!.id, displayName: "Test Member" } };
    for (const who of [a!, b!, t!, viewer!]) {
      expect(await stateOf(w, who, at(6 * S))).toEqual({
        votes: [],
        declinedVotes: [{ ...line, endsInS: 69 }],
        muted: [],
        mine: null,
      });
    }
    expect("declinedVotes" in (await stateOf(w, viewer!, at(6 * S), w.r2, "admin"))).toBe(false);
    const json = JSON.stringify(await stateOf(w, viewer!, at(6 * S), w.r1, "admin"));
    for (const p of [a!, b!, c!, d!]) {
      expect(json).not.toContain(p.id);
      expect(json).not.toContain(p.sub);
    }
    expect((await stateOf(w, viewer!, at(75 * S - 1))).declinedVotes).toEqual([
      { ...line, endsInS: 1 },
    ]);
    expect("declinedVotes" in (await stateOf(w, viewer!, at(75 * S)))).toBe(false);
    // A vote that only ran out is not listed, also with 2 declines.
    const other = await open(w, viewer!, a!);
    await decline(w, b!, other);
    await decline(w, c!, other);
    expect((await stateOf(w, t!, at(60 * S))).declinedVotes).toEqual([{ ...line, endsInS: 15 }]);
  });

  it("signals: a decline signals its room only; a repeat signals nothing", async () => {
    const w = await world();
    const [a, b, c, d, t] = w.people as Person[];
    const id = await open(w, a!, t!);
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
      for (const p of [b!, c!]) {
        expect(await signals(() => decline(w, p, id))).toEqual([`${w.r1}:chat`]);
        expect(await signals(() => decline(w, p, id))).toEqual([]);
      }
      expect(await signals(() => decline(w, d!, id))).toEqual([`${w.r1}:chat`]);
      expect(await signals(() => decline(w, d!, id))).toEqual([]);
    } finally {
      await listener.query(`unlisten ${ROOM_EVENTS_CHANNEL}`);
      listener.release();
    }
  });

  it("the sweep and deleting the room delete the declines", async () => {
    const w = await world();
    const [a, b, t, u] = w.people as Person[];
    const old = await open(w, a!, t!);
    await decline(w, b!, old);
    await open(w, a!, u!, at(7 * DAY));
    expect(await count("chat_mute_decline where vote_id = $1", [old])).toBe(0);
    const id = await open(w, a!, t!, at(7 * DAY), w.r2);
    await decline(w, b!, id, at(7 * DAY), w.r2);
    expect(await declines(w.orgId)).toBe(1);
    expect(await deleteRoom(pool, w.scope, a!.sub, w.r2, true)).toMatchObject({ ok: true });
    expect(await declines(w.orgId)).toBe(0);
  });
});
