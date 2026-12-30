import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { listAudit } from "@/server/audit/audit";
import { disableRoom } from "@/server/rooms/disable";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { postMessage } from "./chat";
import { agreeMuteVote, endMute, startMuteVote } from "./mute-vote";

let pool: pg.Pool;
/** Holds locks and watches them, so it never takes a connection the service needs. */
let other: pg.Pool;
const NOW = new Date("2026-12-30T05:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);
const MIN = 60_000;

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
const mutes = async (orgId: string) =>
  (await rows("select count(*)::int as n from chat_mute where org_id = $1", [orgId]))[0].n;
const endRows = (orgId: string) =>
  rows(
    "select actor_sub, entity, entity_id, meta from audit_log where org_id = $1 and action = 'chat.mute.end'",
    [orgId],
  );

type Person = { id: string; sub: string };

/** Org with rooms R1 and R2 and `n` members. */
async function world(n = 5) {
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

/** A stored message of `author` in `room`, old enough not to count against the posting limit. */
const say = async (w: World, author: Person, room = w.r1, now = NOW) =>
  (
    await rows(
      `insert into chat_message (org_id, room_id, author_id, body, created_at) values ($1, $2, $3, 'm', $4)
       returning id::text as id`,
      [w.orgId, room, author.id, new Date(now.getTime() - 60 * MIN).toISOString()],
    )
  )[0].id as string;

const agree = (w: World, who: Person, voteId: string, now = NOW, room = w.r1) =>
  agreeMuteVote(pool, w.scope, who.sub, "member", "user", room, voteId, now);
const post = (w: World, who: Person, now = NOW, room = w.r1) =>
  postMessage(pool, w.scope, who.sub, "member", room, "hi", now);
const end = (w: World, actor: Person, target: Person, now = NOW) =>
  endMute(pool, w.scope, actor.sub, target.id, now);

/** Starts a vote about `target` in `room` and returns its id. */
async function open(w: World, starter: Person, target: Person, now = NOW, room = w.r1) {
  const message = await say(w, target, room, now);
  const r = await startMuteVote(pool, w.scope, starter.sub, "member", "user", room, message, now);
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
async function held(
  lock: { sql: string; values?: unknown[] },
  calls: (() => Promise<unknown>)[],
): Promise<unknown[]> {
  const c = await other.connect();
  try {
    await c.query("begin");
    await c.query(lock.sql, lock.values ?? []);
    const started: Promise<unknown>[] = [];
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

const ENDED = { ok: true, value: { ended: true } };
const NOTHING = { ok: true, value: { ended: false } };

describe("end a mute (db)", () => {
  it("ends a mute voted in another room: the person posts at once in every room; one audit row with names", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    const voteId = await mute(w, t, [a, b, c], NOW, w.r2);
    expect(await post(w, t)).toMatchObject({ ok: false, code: "chat_muted" });
    expect(await end(w, admin, t, at(MIN))).toEqual(ENDED);
    expect(await mutes(w.orgId)).toBe(0);
    expect(await post(w, t, at(MIN))).toMatchObject({ ok: true });
    expect(await post(w, t, at(2 * MIN), w.r2)).toMatchObject({ ok: true });
    expect(await endRows(w.orgId)).toEqual([
      {
        actor_sub: admin.sub,
        entity: "member",
        entity_id: t.id,
        meta: { voteId, roomId: w.r2, endsAt: at(15 * MIN).toISOString() },
      },
    ]);
    const page = await listAudit(pool, w.scope, { limit: 10 });
    const named = (action: string) => page.items.find((i) => i.action === action)!.people;
    expect(named("chat.mute.end")).toEqual({ [t.id]: "Test Member" });
    expect(Object.keys(named("chat.mute")!).sort()).toEqual([a.id, b.id, c.id, t.id].sort());
  });

  it("a muted Admin ends their own mute", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as [Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    expect(await end(w, t, t)).toEqual(ENDED);
    expect(await post(w, t)).toMatchObject({ ok: true });
  });

  it("a caller without a member row (super-admin) can end one", async () => {
    const w = await world();
    const [a, b, c, t] = w.people as [Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    expect(await end(w, { id: "", sub: randomUUID() }, t)).toEqual(ENDED);
  });

  it("already over, never muted and a second call: nothing written and no signal", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    const signals = await heard(w, async () => {
      // At its end a mute is over; the row stays for the sweep.
      expect(await end(w, admin, t, at(15 * MIN))).toEqual(NOTHING);
      expect(await end(w, admin, a)).toEqual(NOTHING);
    });
    expect(signals).toEqual([]);
    expect(await mutes(w.orgId)).toBe(1);
    expect(await end(w, admin, t)).toEqual(ENDED);
    expect(await end(w, admin, t)).toEqual(NOTHING);
    expect(await endRows(w.orgId)).toHaveLength(1);
  });

  it("another org's member answers 404 and stays muted", async () => {
    const w = await world();
    const o = await world();
    const [a, b, c, t] = w.people as [Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    expect(await endMute(pool, o.scope, o.people[0]!.sub, t.id, NOW)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await mutes(w.orgId)).toBe(1);
    expect(await endRows(o.orgId)).toEqual([]);
  });

  it("a deactivated person's mute can be ended", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    await pool.query("update members set status = 'deactivated' where id = $1", [t.id]);
    expect(await end(w, admin, t)).toEqual(ENDED);
  });

  it("5 ends in parallel: one ends it, one audit row", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    const all = await held(
      { sql: "select 1 from members where id = $1 for update", values: [t.id] },
      Array.from({ length: 5 }, () => () => end(w, admin, t)),
    );
    expect(all.filter((r) => JSON.stringify(r) === JSON.stringify(ENDED))).toHaveLength(1);
    expect(all.filter((r) => JSON.stringify(r) === JSON.stringify(NOTHING))).toHaveLength(4);
    expect(await endRows(w.orgId)).toHaveLength(1);
  });

  it("a post waiting behind the end is accepted once it commits", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    // The end holds the person's row and waits at the delete; a read of the mute still passes this lock.
    const [ended, posted] = await held({ sql: "lock table chat_mute in exclusive mode" }, [
      () => end(w, admin, t),
      () => post(w, t),
    ]);
    expect(ended).toEqual(ENDED);
    expect(posted).toMatchObject({ ok: true });
  });

  it("an end waiting behind the third agreement ends that mute, without a deadlock", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    const id = await open(w, a, t);
    await agree(w, b, id);
    // The agreement holds the person's row and its uncommitted mute, and waits at the audit row.
    const [agreed, ended] = await held({ sql: "lock table audit_log in exclusive mode" }, [
      () => agree(w, c, id),
      () => end(w, admin, t),
    ]);
    expect(agreed).toMatchObject({ ok: true });
    expect(ended).toEqual(ENDED);
    expect(await mutes(w.orgId)).toBe(0);
  });

  it("after an early end the same three can mute again, for exactly 15 minutes", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    await mute(w, t, [a, b, c]);
    expect(await end(w, admin, t, at(MIN))).toEqual(ENDED);
    await mute(w, t, [a, b, c], at(MIN));
    expect(
      await rows("select started_at, ends_at from chat_mute where org_id = $1", [w.orgId]),
    ).toEqual([{ started_at: at(MIN), ends_at: at(16 * MIN) }]);
  });

  it("signals each enabled room once, no disabled room", async () => {
    const w = await world();
    const [a, b, c, t, admin] = w.people as [Person, Person, Person, Person, Person];
    const r3 = await addRoom(pool, w.orgId, "R3");
    await mute(w, t, [a, b, c]);
    expect(await disableRoom(pool, w.scope, admin.sub, r3)).toMatchObject({ ok: true });
    expect(await heard(w, () => end(w, admin, t))).toEqual([`${w.r1}:chat`, `${w.r2}:chat`].sort());
  });
});

/** The room signals of this org sent while `fn` runs. */
async function heard(w: World, fn: () => Promise<unknown>): Promise<string[]> {
  const listener = await other.connect();
  const got: string[] = [];
  listener.on("notification", (n) => {
    const p = JSON.parse(n.payload!);
    if (p.org === w.orgId) got.push(`${p.room}:${p.kind}`);
  });
  try {
    await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
    await fn();
    await new Promise((res) => setTimeout(res, 200));
    return got.sort();
  } finally {
    await listener.query(`unlisten ${ROOM_EVENTS_CHANNEL}`);
    listener.release();
  }
}
