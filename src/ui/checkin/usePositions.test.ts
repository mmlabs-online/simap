import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomPositionsResponse } from "@/lib/realtime/positions";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { PositionsApi, PositionsResult } from "./positions-api";
import { createPositionsSync, POSITIONS_POLL_MS } from "./usePositions";

const snap = (roomId: string, x = 1): RoomPositionsResponse => ({
  roomId,
  workDate: "2026-12-07",
  layoutVersion: 1,
  positions: [{ memberId: "m1", x, y: 1, sit: false }],
});
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const defer = <T>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

function setup(opts: { visible?: boolean } = {}) {
  const reads: { room: string; d: Deferred<PositionsResult<RoomPositionsResponse>> }[] = [];
  const writes: { room: string; w: PositionWrite; d: Deferred<PositionsResult<null>> }[] = [];
  const api = {
    read: (room: string) => {
      const d = defer<PositionsResult<RoomPositionsResponse>>();
      reads.push({ room, d });
      return d.promise;
    },
    write: (room: string, w: PositionWrite) => {
      const d = defer<PositionsResult<null>>();
      writes.push({ room, w, d });
      return d.promise;
    },
  } as unknown as PositionsApi;
  const snaps: (RoomPositionsResponse | null)[] = [];
  const refused: string[] = [];
  const metas: ({ stable: boolean; ack: PositionWrite | null } | null)[] = [];
  const unstable = { n: 0 };
  const sync = createPositionsSync({
    api,
    now: () => Date.now(),
    isVisible: () => opts.visible ?? true,
    onSnapshot: (s, m) => {
      snaps.push(s);
      metas.push(m);
    },
    onUnstable: () => (unstable.n += 1),
    onRefused: (c) => refused.push(c),
  });
  return { sync, reads, writes, snaps, refused, metas, unstable };
}
const flush = () => vi.advanceTimersByTimeAsync(0);
const ok = <T>(value: T): PositionsResult<T> => ({ ok: true, value });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createPositionsSync", () => {
  it("steering at open: POST reset, GET only after it settles (also after a failed reset)", async () => {
    for (const result of [ok(null), { ok: false as const, code: "unavailable" }]) {
      const s = setup();
      s.sync.open("r1", true);
      expect(s.writes.map((w) => w.w)).toEqual([{ kind: "reset" }]);
      expect(s.reads).toHaveLength(0);
      s.writes[0].d.resolve(result);
      await flush();
      expect(s.reads).toHaveLength(1);
    }
  });

  it("open not steering, then steering turns on: one POST reset, then one GET; again: no second reset", async () => {
    const s = setup();
    s.sync.open("r1", false);
    expect(s.reads).toHaveLength(1);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    s.sync.steer(true);
    expect(s.writes.map((w) => w.w)).toEqual([{ kind: "reset" }]);
    expect(s.reads).toHaveLength(1);
    s.writes[0].d.resolve(ok(null));
    await flush();
    expect(s.reads).toHaveLength(2);
    s.sync.steer(false);
    s.sync.steer(true);
    await flush();
    expect(s.writes).toHaveLength(1);
    s.sync.open("r1", true);
    expect(s.writes).toHaveLength(2);
  });

  it("not steering: GET only, never POST", async () => {
    const s = setup();
    s.sync.open("r1", false);
    expect(s.reads).toHaveLength(1);
    expect(s.writes).toHaveLength(0);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.snaps.at(-1)).toEqual(snap("r1"));
  });

  it("three refresh() calls during one GET give exactly one more GET", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.sync.refresh();
    s.sync.refresh();
    s.sync.refresh();
    expect(s.reads).toHaveLength(1);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.reads).toHaveLength(2);
    s.reads[1].d.resolve(ok(snap("r1", 2)));
    await flush();
    expect(s.reads).toHaveLength(2);
    expect(s.snaps.at(-1)).toEqual(snap("r1", 2));
  });

  it("an answer for the previous room is dropped; a room change clears the snapshot and the queued writes", async () => {
    const s = setup();
    s.sync.open("r1", true);
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.sync.write({ kind: "move", x: 2, y: 2, sit: false });
    s.sync.open("r2", false);
    expect(s.snaps.at(-1)).toBeNull();
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.snaps.at(-1)).toBeNull();
    s.writes[1].d.resolve(ok(null));
    await flush();
    expect(s.writes).toHaveLength(2);
    expect(s.reads).toHaveLength(2);
    expect(s.reads[1].room).toBe("r2");
  });

  it("a write 429 resends after Retry-After, then reads once", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    const w: PositionWrite = { kind: "move", x: 3, y: 1, sit: false };
    s.sync.write(w);
    s.writes[0].d.resolve({ ok: false, code: "too_many_moves", retryAfterS: 2 });
    await flush();
    expect(s.writes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(s.writes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.writes.map((x) => x.w)).toEqual([w, w]);
    expect(s.reads).toHaveLength(1);
    s.writes[1].d.resolve(ok(null));
    await flush();
    expect(s.reads).toHaveLength(2);
  });

  it("a refused write (409) is reported and re-synced; a newer write replaces the queued one", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    s.sync.write({ kind: "move", x: 1, y: 1, sit: true });
    s.sync.write({ kind: "move", x: 2, y: 1, sit: false });
    s.sync.write({ kind: "move", x: 3, y: 1, sit: false });
    s.writes[0].d.resolve({ ok: false, code: "spot_taken" });
    await flush();
    expect(s.refused).toEqual(["spot_taken"]);
    expect(s.reads).toHaveLength(2);
    expect(s.writes.map((x) => x.w)).toEqual([
      { kind: "move", x: 1, y: 1, sit: true },
      { kind: "move", x: 3, y: 1, sit: false },
    ]);
  });

  it("stream down and visible: GET every 30 s; live: none; hidden: none", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    s.sync.setLive(true);
    await vi.advanceTimersByTimeAsync(POSITIONS_POLL_MS * 2);
    expect(s.reads).toHaveLength(1);
    s.sync.setLive(false);
    await vi.advanceTimersByTimeAsync(POSITIONS_POLL_MS);
    expect(s.reads).toHaveLength(2);
    s.sync.dispose();
    const h = setup({ visible: false });
    h.sync.open("r1", false);
    h.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    h.sync.setLive(false);
    await vi.advanceTimersByTimeAsync(POSITIONS_POLL_MS * 2);
    expect(h.reads).toHaveLength(1);
    h.sync.dispose();
  });
});

describe("createPositionsSync own writes (GAME-035)", () => {
  const mv: PositionWrite = { kind: "move", x: 3, y: 1, sit: false };

  it("ack is the last ok write, including the open reset", async () => {
    const s = setup();
    s.sync.open("r1", true);
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: { kind: "reset" } });
    s.sync.write(mv);
    s.writes[1].d.resolve(ok(null));
    await flush();
    s.sync.refresh();
    s.reads[1].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: mv });
  });

  it("a read that overlaps a write is delivered unstable", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.sync.write(mv);
    expect(s.writes).toHaveLength(1);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.stable).toBe(false);
    // A read that started while the write was in flight stays unstable after the write settled.
    s.sync.refresh();
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.reads[1].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.stable).toBe(false);
    // A read that started after it is stable.
    s.sync.refresh();
    s.reads[2].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: mv });
  });

  it("a write sent after a stable read marks the snapshot unstable", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.stable).toBe(true);
    expect(s.unstable.n).toBe(0);
    s.sync.write(mv);
    expect(s.unstable.n).toBe(1);
  });

  it("a refused write keeps the previous ack", async () => {
    const s = setup();
    s.sync.open("r1", false);
    s.sync.write(mv);
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.sync.write({ kind: "move", x: 4, y: 1, sit: true });
    s.writes[1].d.resolve({ ok: false, code: "spot_taken" });
    await flush();
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    s.reads.at(-1)?.d.resolve(ok(snap("r1")));
    await flush();
    expect(s.reads).toHaveLength(2);
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: mv });
  });

  it("adopt sets the base: a later snapshot with the adopted entry is no longer foreign", async () => {
    const s = setup();
    s.sync.open("r1", true);
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.ack).toEqual({ kind: "reset" });
    s.sync.adopt(mv);
    s.sync.refresh();
    s.reads[1].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: mv });
    // An own write sent afterwards wins again.
    const mv2: PositionWrite = { kind: "move", x: 5, y: 2, sit: false };
    s.sync.write(mv2);
    s.writes[1].d.resolve(ok(null));
    await flush();
    s.sync.refresh();
    s.reads[2].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.ack).toEqual(mv2);
  });
});
