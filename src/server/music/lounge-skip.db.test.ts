import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "@/server/points/balance";
import { listOwnHistory } from "@/server/points/history";
import { insertLedgerRow } from "@/server/points/ledger";
import { writeMusicRefunds } from "@/server/points/music-charge";
import { addToLounge, removeFromLounge, skipLoungeItem } from "./lounge";
import { createLoungeStore } from "./lounge-store";
import { readMusic } from "./playback";
import { createPlaybackStore, createRoomQueue } from "./playback-store";

const signal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signal(...a),
}));

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  signal.mockReset();
  globalThis.__simapPlayback = undefined;
  globalThis.__simapLounge = undefined;
});

const SUB = randomUUID();

async function addTrack(orgId: string, i: number): Promise<string> {
  const r = await pool.query(
    `insert into music_tracks (org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
       licence_confirmed_by, licence_confirmed_at, uploaded_by)
     values ($1, $2, 'A', 'mp3', 10000, 10, $3, $4, $5, now(), $5) returning id`,
    [orgId, `T${i}`, `drive${randomUUID().replaceAll("-", "")}`, "c".repeat(64), SUB],
  );
  return r.rows[0].id;
}

type Who = { id: string; sub: string };

async function fixture(o: { points?: boolean } = {}) {
  const org = newOrg();
  const roomId = await addRoom(pool, org.orgId, "L01", { seatCounter: 40 });
  await pool.query("update rooms set music_lounge = true where id = $1", [roomId]);
  const other = await addRoom(pool, org.orgId, "R02", { seatCounter: 40 });
  if (o.points !== false)
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [
      org.orgId,
    ]);
  const clock = { t: Date.now() };
  const d = { store: createPlaybackStore(), queue: createRoomQueue(), now: () => clock.t };
  let seq = 0;
  const f = {
    ...org,
    roomId,
    other,
    clock,
    d,
    lounge: createLoungeStore(),
    // A member with a seat and an active check-in in `room`, and `funds` points.
    async member(funds = 20, o: { room?: string; checkedIn?: boolean } = {}): Promise<Who> {
      const id = await addMember(pool, org.orgId);
      const sub = (await pool.query("select sub from members where id = $1", [id])).rows[0]
        .sub as string;
      const room = o.room ?? roomId;
      const seat = await addSeat(pool, org.orgId, room, `S${++seq}`, seq, { occupantId: id });
      if (o.checkedIn !== false)
        await pool.query(
          `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
           values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, now(), 'self')`,
          [org.orgId, id, seat, workDateUtc7(new Date())],
        );
      if (funds > 0)
        await insertLedgerRow(pool, org.scope, {
          memberId: id,
          amount: funds,
          source: "grant",
          ref: randomUUID(),
          reason: "seed",
          actor: "system",
        });
      return { id, sub };
    },
  };
  return f;
}
type F = Awaited<ReturnType<typeof fixture>>;

const add = (f: F, who: Who, trackId: string) =>
  addToLounge(
    pool,
    f.scope,
    who.sub,
    "member",
    "user",
    f.roomId,
    trackId,
    { requestId: null, expectedPrice: null },
    f.d,
    f.lounge,
  );
const skip = (
  f: F,
  who: { sub: string },
  itemId: string,
  o: {
    expectedPrice?: number | null;
    access?: "member" | "super_admin";
    room?: string;
    scope?: F["scope"];
  } = {},
) =>
  skipLoungeItem(
    pool,
    o.scope ?? f.scope,
    who.sub,
    o.access ?? "member",
    "user",
    o.room ?? f.roomId,
    itemId,
    { expectedPrice: o.expectedPrice ?? null },
    f.d,
    f.lounge,
  );
const remove = (f: F, itemId: string) =>
  removeFromLounge(pool, f.scope, f.roomId, itemId, f.d, f.lounge);
const items = (f: F) => f.lounge.get(f.orgId, f.roomId)?.items ?? [];
const headId = (f: F) => items(f)[0]!.id;
const rows = async (f: F, source: string) =>
  (
    await pool.query(
      "select member_id, amount, ref, reason, actor from points_ledger where org_id = $1 and source = $2 order by created_at, id",
      [f.orgId, source],
    )
  ).rows;
const count = async (f: F) =>
  Number(
    (await pool.query("select count(*) from points_ledger where org_id = $1", [f.orgId])).rows[0]
      .count,
  );
const refusal = (status: number, code: string) => ({ ok: false, status, code });

/** `owner` queues `track` (paid = the queue price while points are on). */
async function queued(f: F, owner: Who, track: string) {
  const r = await add(f, owner, track);
  expect(r.ok).toBe(true);
  return items(f).find((i) => i.trackId === track)!;
}
const setPrices = (f: F, queue: number, skipPrice: number) =>
  pool.query(
    "update points_settings set music_queue_price = $2, music_skip_price = $3 where org_id = $1",
    [f.orgId, queue, skipPrice],
  );

describe("skip of another's item", () => {
  it("one music_skip of -2 and one music_refund of +1 (paid 1), actor system, ref = item id, next item plays at now", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const t1 = await addTrack(f.orgId, 1);
    const t2 = await addTrack(f.orgId, 2);
    const it = await queued(f, a, t1);
    await queued(f, b, t2);
    f.clock.t += 500;
    signal.mockReset();
    const r = await skip(f, b, it.id, { expectedPrice: 2 });
    expect(r).toMatchObject({ ok: true, value: { skipped: true } });
    expect(r.ok && r.value.queue.map((q) => q.track.id)).toEqual([t2]);
    expect(f.lounge.get(f.orgId, f.roomId)!.headStartedAtMs).toBe(f.clock.t);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(await rows(f, "music_skip")).toEqual([
      { member_id: b.id, amount: -2, ref: it.id, reason: "T1", actor: b.sub },
    ]);
    expect(await rows(f, "music_refund")).toEqual([
      { member_id: a.id, amount: 1, ref: it.id, reason: "T1", actor: "system" },
    ]);
  });

  it("paid 3 refunds 2 (rounded up); paid 0 (added while points were off) writes only the music_skip row", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    await setPrices(f, 3, 2);
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    expect(it.paid).toBe(3);
    await skip(f, b, it.id);
    expect((await rows(f, "music_refund")).map((x) => x.amount)).toEqual([2]);

    await pool.query("update points_settings set enabled = false where org_id = $1", [f.orgId]);
    const free = await queued(f, a, await addTrack(f.orgId, 2));
    expect(free.paid).toBe(0);
    await pool.query("update points_settings set enabled = true where org_id = $1", [f.orgId]);
    await skip(f, b, free.id);
    expect(await rows(f, "music_skip")).toHaveLength(2);
    expect(await rows(f, "music_refund")).toHaveLength(1);
  });

  it("skip price 0: no music_skip row, owner still refunded ceil(paid/2)", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member(0);
    await setPrices(f, 3, 0);
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    const r = await skip(f, b, it.id);
    expect(r).toMatchObject({ ok: true, value: { skipped: true } });
    expect(await rows(f, "music_skip")).toHaveLength(0);
    expect((await rows(f, "music_refund")).map((x) => x.amount)).toEqual([2]);
  });

  it("spend balance after skip: skipper -2, owner +1; earned totals unchanged", async () => {
    const f = await fixture();
    const a = await f.member(10);
    const b = await f.member(10);
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    await skip(f, b, it.id);
    const ba = await readMemberBalance(pool, f.scope, a.id);
    const bb = await readMemberBalance(pool, f.scope, b.id);
    expect([ba.spend, ba.earnedAllTime]).toEqual([10, 10]);
    expect([bb.spend, bb.earnedAllTime]).toEqual([8, 10]);
  });
});

describe("skip: own, stale and repeated", () => {
  it("own item: skipped true, no ledger row, points on or off", async () => {
    const f = await fixture();
    const a = await f.member();
    const base = await count(f);
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    const afterAdd = await count(f);
    expect(afterAdd).toBe(base + 1);
    expect(await skip(f, a, it.id)).toMatchObject({ ok: true, value: { skipped: true } });
    expect(items(f)).toHaveLength(0);
    expect(await count(f)).toBe(afterAdd);

    await pool.query("update points_settings set enabled = false where org_id = $1", [f.orgId]);
    const it2 = await queued(f, a, await addTrack(f.orgId, 2));
    expect(await skip(f, a, it2.id, { expectedPrice: 99 })).toMatchObject({
      ok: true,
      value: { skipped: true },
    });
    expect(await count(f)).toBe(afterAdd);
  });

  it("a stale item id (not the head, already ended by the clock, removed, unknown) is 200 skipped false, queue and ledger unchanged, no signal", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const first = await queued(f, a, await addTrack(f.orgId, 1));
    const second = await queued(f, a, await addTrack(f.orgId, 2));
    const before = await count(f);
    signal.mockReset();
    for (const id of [second.id, randomUUID()]) {
      const r = await skip(f, b, id);
      expect(r).toMatchObject({ ok: true, value: { skipped: false } });
      expect(r.ok && r.value.queue).toHaveLength(2);
    }
    // Removed.
    await remove(f, first.id);
    signal.mockReset();
    const removedBefore = await count(f);
    expect(await skip(f, b, first.id)).toMatchObject({ ok: true, value: { skipped: false } });
    // Ended by the clock: the 10 s track is over.
    f.clock.t += 11_000;
    expect(await skip(f, b, second.id)).toMatchObject({ ok: true, value: { skipped: false } });
    expect(await count(f)).toBe(removedBefore);
    expect(before).toBeGreaterThan(0);
    expect(signal).not.toHaveBeenCalled();
  });

  it("two parallel skips of one item by two members: one charged, the other 200 skipped false, one refund", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const c = await f.member();
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    const [r1, r2] = await Promise.all([skip(f, b, it.id), skip(f, c, it.id)]);
    const flags = [r1, r2].map((r) => r.ok && r.value.skipped).sort();
    expect(flags).toEqual([false, true]);
    expect(await rows(f, "music_skip")).toHaveLength(1);
    expect(await rows(f, "music_refund")).toHaveLength(1);
  });

  it("the same member re-sends the skip: second is 200 skipped false, one music_skip row", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    expect(await skip(f, b, it.id)).toMatchObject({ ok: true, value: { skipped: true } });
    expect(await skip(f, b, it.id)).toMatchObject({ ok: true, value: { skipped: false } });
    expect(await rows(f, "music_skip")).toHaveLength(1);
  });
});

describe("skip: refusals", () => {
  it("not_found, not_a_lounge, not_allowed (D86), not_checked_in, not_checked_in_here, not_allowed (points off), price_changed, not_enough_points - no row, queue unchanged, no signal", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    const away = await f.member(20, { checkedIn: false });
    const elsewhere = await f.member(20, { room: f.other });
    const poor = await f.member(1);
    const base = await count(f);
    signal.mockReset();

    expect(await skip(f, b, it.id, { room: randomUUID() })).toMatchObject(
      refusal(404, "not_found"),
    );
    expect(await skip(f, b, it.id, { room: f.other })).toMatchObject(refusal(409, "not_a_lounge"));
    expect(await skip(f, b, it.id, { access: "super_admin" })).toMatchObject(
      refusal(422, "not_allowed"),
    );
    expect(await skip(f, { sub: randomUUID() }, it.id)).toMatchObject(refusal(422, "not_allowed"));
    expect(await skip(f, away, it.id)).toMatchObject(refusal(409, "not_checked_in"));
    expect(await skip(f, elsewhere, it.id)).toMatchObject(refusal(422, "not_checked_in_here"));
    expect(await skip(f, b, it.id, { expectedPrice: 3 })).toMatchObject(
      refusal(409, "price_changed"),
    );
    expect(await skip(f, poor, it.id)).toMatchObject(refusal(422, "not_enough_points"));
    await pool.query("update points_settings set enabled = false where org_id = $1", [f.orgId]);
    expect(await skip(f, b, it.id)).toMatchObject(refusal(422, "not_allowed"));

    expect(items(f).map((i) => i.id)).toEqual([it.id]);
    expect(await count(f)).toBe(base);
    expect(await rows(f, "music_skip")).toHaveLength(0);
    expect(signal).not.toHaveBeenCalled();
  });

  it("another org's scope: 404 not_found, no ledger row, queue unchanged", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    const foreign = newOrg();
    expect(await skip(f, b, it.id, { scope: foreign.scope })).toMatchObject(
      refusal(404, "not_found"),
    );
    expect(await rows(f, "music_skip")).toHaveLength(0);
    expect(items(f)).toHaveLength(1);
  });
});

describe("anonymity", () => {
  it("the skip response and the room GET carry no skipper id, sub or name; the owner's history row has actor null, reason = title and no ref", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    await pool.query("update members set display_name = 'Skipper Zed' where id = $1", [b.id]);
    const t2 = await addTrack(f.orgId, 2);
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    await queued(f, a, t2);
    const r = await skip(f, b, it.id);
    const room = await readMusic(pool, f.scope, "user", f.roomId, f.d, f.lounge);
    for (const body of [JSON.stringify(r), JSON.stringify(room)])
      for (const needle of [b.id, b.sub, "Skipper Zed"]) expect(body).not.toContain(needle);
    const h = await listOwnHistory(pool, f.scope, a.sub, "member", { limit: 20, before: null });
    const refund = h.ok && h.value.items.find((x) => x.source === "music_refund");
    expect(refund).toMatchObject({ amount: 1, reason: "T1", actor: null });
    expect(JSON.stringify(h)).not.toContain(it.id);
    expect(JSON.stringify(h)).not.toContain("Skipper Zed");
  });
});

describe("Admin remove refunds", () => {
  it("pending paid item refunded in full, playing head by half, second remove 200 with no second row", async () => {
    const f = await fixture();
    const a = await f.member();
    await setPrices(f, 3, 2);
    const head = await queued(f, a, await addTrack(f.orgId, 1));
    const pending = await queued(f, a, await addTrack(f.orgId, 2));
    await remove(f, pending.id);
    expect((await rows(f, "music_refund")).map((x) => [x.ref, x.amount, x.actor])).toEqual([
      [pending.id, 3, "system"],
    ]);
    f.clock.t += 500;
    expect(await remove(f, head.id)).toMatchObject({ ok: true });
    expect((await rows(f, "music_refund")).map((x) => [x.ref, x.amount])).toEqual([
      [pending.id, 3],
      [head.id, 2],
    ]);
    expect(await remove(f, head.id)).toMatchObject({ ok: true });
    expect(await rows(f, "music_refund")).toHaveLength(2);
  });

  it("while points are off refunds an item paid earlier", async () => {
    const f = await fixture();
    const a = await f.member();
    await queued(f, a, await addTrack(f.orgId, 1));
    const pending = await queued(f, await f.member(), await addTrack(f.orgId, 2));
    await pool.query("update points_settings set enabled = false where org_id = $1", [f.orgId]);
    await remove(f, pending.id);
    expect((await rows(f, "music_refund")).map((x) => [x.ref, x.amount])).toEqual([
      [pending.id, 1],
    ]);
  });

  it("an item of a deactivated member gets nothing", async () => {
    const f = await fixture();
    const a = await f.member();
    const b = await f.member();
    const it = await queued(f, a, await addTrack(f.orgId, 1));
    const mine = await queued(f, b, await addTrack(f.orgId, 2));
    await pool.query("update members set status = 'deactivated' where id = $1", [b.id]);
    await remove(f, mine.id);
    expect(await rows(f, "music_refund")).toHaveLength(0);
    expect(it.id).toBeTruthy();
  });
});

describe("writeMusicRefunds", () => {
  it("skips an inactive member and a 0 amount; a repeat key writes nothing; reason is the title (also for a tombstoned track)", async () => {
    const f = await fixture();
    const a = await f.member(0);
    const gone = await f.member(0);
    await pool.query("update members set status = 'deactivated' where id = $1", [gone.id]);
    const t = await addTrack(f.orgId, 1);
    await pool.query(
      "update music_tracks set deleted_at = now(), deleted_by = uploaded_by where id = $1",
      [t],
    );
    const i1 = randomUUID();
    const i2 = randomUUID();
    const i3 = randomUUID();
    const list = [
      { memberId: a.id, itemId: i1, trackId: t, amount: 2 },
      { memberId: gone.id, itemId: i2, trackId: t, amount: 2 },
      { memberId: a.id, itemId: i3, trackId: t, amount: 0 },
    ];
    expect(await writeMusicRefunds(pool, f.scope, list)).toEqual({ written: 1 });
    expect(await writeMusicRefunds(pool, f.scope, list)).toEqual({ written: 0 });
    expect(await writeMusicRefunds(pool, f.scope, [])).toEqual({ written: 0 });
    const missing = { memberId: a.id, itemId: randomUUID(), trackId: randomUUID(), amount: 1 };
    expect(await writeMusicRefunds(pool, f.scope, [missing])).toEqual({ written: 1 });
    expect(await rows(f, "music_refund")).toEqual([
      { member_id: a.id, amount: 2, ref: i1, reason: "T1", actor: "system" },
      { member_id: a.id, amount: 1, ref: missing.itemId, reason: null, actor: "system" },
    ]);
  });
});
