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

type Refused = (
  code: string,
  w: PositionWrite,
  superseded: boolean,
  sync: ReturnType<typeof createPositionsSync>,
) => void;

function setup(opts: { visible?: boolean; onRefused?: Refused } = {}) {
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
  const written: PositionWrite[] = [];
  const metas: ({ stable: boolean; ack: PositionWrite | null } | null)[] = [];
  const unstable = { n: 0 };
  const accepted: PositionWrite[] = [];
  const sync = createPositionsSync({
    api,
    now: () => Date.now(),
    isVisible: () => opts.visible ?? true,
    onSnapshot: (s, m) => {
      snaps.push(s);
      metas.push(m);
    },
    onUnstable: () => (unstable.n += 1),
    onRefused: (c, w, superseded) => {
      refused.push(c);
      opts.onRefused?.(c, w, superseded, sync);
    },
    onWritten: (w) => written.push(w),
    onAccepted: (at) => accepted.push(at),
  });
  return { sync, reads, writes, written, accepted, snaps, refused, metas, unstable };
}
const flush = () => vi.advanceTimersByTimeAsync(0);
const ok = <T>(value: T): PositionsResult<T> => ({ ok: true, value });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createPositionsSync", () => {
  it("reports an accepted write, not a refused one or one of a left room", async () => {
    const s = setup();
    s.sync.open("r1");
    const move = (x: number): PositionWrite => ({ kind: "move", x, y: 1, sit: false });
    s.sync.write(move(1));
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.sync.write(move(2));
    s.writes[1].d.resolve({ ok: false, code: "unavailable" });
    await flush();
    s.sync.write(move(3));
    s.sync.open("r2");
    s.writes[2].d.resolve(ok(null));
    await flush();
    expect(s.written).toEqual([move(1)]);
  });

  it("steering at open: no POST, one GET at once; the snapshot is stable with ack null (BUG-022)", async () => {
    const s = setup();
    s.sync.open("r1");
    expect(s.writes).toHaveLength(0);
    expect(s.reads).toHaveLength(1);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: null });
  });

  it("steering turning on later sends nothing", async () => {
    const s = setup();
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    s.sync.refresh();
    s.reads[1].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.writes).toHaveLength(0);
  });

  it("GET only, never POST, until an own write", async () => {
    const s = setup();
    s.sync.open("r1");
    expect(s.reads).toHaveLength(1);
    expect(s.writes).toHaveLength(0);
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.snaps.at(-1)).toEqual(snap("r1"));
  });

  it("three refresh() calls during one GET give exactly one more GET", async () => {
    const s = setup();
    s.sync.open("r1");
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
    s.sync.open("r1");
    s.sync.write({ kind: "move", x: 2, y: 2, sit: false });
    s.sync.write({ kind: "move", x: 3, y: 2, sit: false });
    s.sync.open("r2");
    expect(s.snaps.at(-1)).toBeNull();
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.snaps.at(-1)).toBeNull();
    s.writes[0].d.resolve(ok(null));
    await flush();
    expect(s.writes).toHaveLength(1);
    expect(s.reads).toHaveLength(2);
    expect(s.reads[1].room).toBe("r2");
  });

  it("a write 429 resends after Retry-After, then reads once", async () => {
    const s = setup();
    s.sync.open("r1");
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
    s.sync.open("r1");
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
    s.sync.open("r1");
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
    h.sync.open("r1");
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

  it("ack is null until the first ok write or adopt", async () => {
    const s = setup();
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: null });
    s.sync.write(mv);
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.sync.refresh();
    s.reads[1].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: mv });
  });

  it("a read that overlaps a write is delivered unstable", async () => {
    const s = setup();
    s.sync.open("r1");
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
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.stable).toBe(true);
    expect(s.unstable.n).toBe(0);
    s.sync.write(mv);
    expect(s.unstable.n).toBe(1);
  });

  it("a refused write keeps the previous ack", async () => {
    const s = setup();
    s.sync.open("r1");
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
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.ack).toBeNull();
    s.sync.adopt(mv);
    s.sync.refresh();
    s.reads[1].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: mv });
    // An own write sent afterwards wins again.
    const mv2: PositionWrite = { kind: "move", x: 5, y: 2, sit: false };
    s.sync.write(mv2);
    s.writes[0].d.resolve(ok(null));
    await flush();
    s.sync.refresh();
    s.reads[2].d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)?.ack).toEqual(mv2);
  });
});

describe("createPositionsSync asks for a scene place (SIM-298)", () => {
  const ask: PositionWrite = { kind: "move", x: 3, y: 5, sit: true, ask: "any" };
  const walk: PositionWrite = { kind: "move", x: 1, y: 1, sit: false };
  const stored = ok({ x: 5, y: 5 }) as unknown as PositionsResult<null>;
  const taken = { ok: false, code: "spot_taken" } as const;
  async function opened() {
    const s = setup();
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    return s;
  }

  it("an accepted ask acknowledges the returned tile", async () => {
    const s = await opened();
    s.sync.write(ask);
    s.writes[0].d.resolve(stored);
    await flush();
    const at = { kind: "move", x: 5, y: 5, sit: true };
    expect(s.accepted).toEqual([at]);
    expect(s.written).toEqual([]);
    s.sync.refresh();
    s.reads.at(-1)!.d.resolve(ok(snap("r1")));
    await flush();
    expect(s.metas.at(-1)).toEqual({ stable: true, ack: at });
  });

  it("a newer move wins over the answer", async () => {
    const s = await opened();
    s.sync.write(ask);
    s.sync.write(walk);
    s.writes[0].d.resolve(stored);
    await flush();
    expect(s.accepted).toEqual([]);
    expect(s.writes[1].w).toEqual(walk);
  });

  it("a refused ask sends the destination it replaced, once nothing newer waits", async () => {
    const s = await opened();
    s.sync.write({ ...walk, x: 9 });
    s.sync.write(walk); // queued, never sent before the ask replaces it
    s.sync.write(ask);
    s.writes[0].d.resolve(ok(null));
    await flush();
    expect(s.writes[1].w).toEqual(ask);
    s.writes[1].d.resolve(taken);
    await flush();
    expect(s.refused).toEqual(["spot_taken"]);
    expect(s.writes[2].w).toEqual(walk);
    expect(s.writes).toHaveLength(3);
  });

  it("a 429 keeps the ask", async () => {
    const s = await opened();
    s.sync.write(ask);
    s.writes[0].d.resolve({ ok: false, code: "too_many_moves", retryAfterS: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.writes.map((w) => w.w)).toEqual([ask, ask]);
  });
});

describe("createPositionsSync: a newer action wins over an ask (SIM-298 rework)", () => {
  const ask = (x: number): PositionWrite => ({ kind: "move", x, y: 5, sit: true, ask: "spot" });
  const taken = { ok: false, code: "spot_taken" } as const;
  const stored = (x: number) => ok({ x, y: 5 }) as unknown as PositionsResult<null>;

  /** Wired as the page does: a refused ask that is still wanted asks again for any place. */
  async function page() {
    const reports: string[] = [];
    const s = setup({
      onRefused: (code, w, superseded, sync) => {
        if (superseded) return;
        reports.push(code);
        if (code === "spot_taken" && w.kind === "move" && w.ask === "spot")
          sync.write({ ...w, x: w.x + 1, ask: "any" });
      },
    });
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    return { ...s, reports };
  }

  it.each([
    ["a queued walk", { kind: "move", x: 9, y: 9, sit: false } as PositionWrite],
    ["a queued reset", { kind: "reset" } as PositionWrite],
    ["a queued ask for another place", ask(5)],
  ])("%s survives a refused ask", async (_name, newer) => {
    const s = await page();
    s.sync.write(ask(3));
    s.sync.write(newer);
    s.writes[0].d.resolve(taken);
    await flush();
    expect(s.reports).toEqual([]);
    expect(s.writes.map((w) => w.w)).toEqual([ask(3), newer]);
  });

  it("the second ask fails on the network: the character still goes to the given place", async () => {
    const s = await page();
    s.sync.write(ask(3));
    s.sync.write(ask(5));
    s.writes[0].d.resolve(stored(3));
    await flush();
    s.writes[1].d.resolve({ ok: false, code: "unavailable" });
    await flush();
    expect(s.accepted).toEqual([{ kind: "move", x: 3, y: 5, sit: true }]);
    expect(s.writes).toHaveLength(2);
  });

  const walk = (x: number): PositionWrite => ({ kind: "move", x, y: 1, sit: false });
  const failed = { ok: false, code: "unavailable" } as const;
  const given = { kind: "move", x: 3, y: 5, sit: true };
  const answer = async (
    s: Awaited<ReturnType<typeof page>>,
    i: number,
    r: PositionsResult<null>,
  ) => {
    s.writes[i].d.resolve(r);
    await flush();
  };

  it("the destination an ask replaced comes before a place given earlier", async () => {
    const s = await page();
    s.sync.write(ask(3));
    s.sync.write(walk(9));
    s.sync.write(ask(5));
    await answer(s, 0, stored(3));
    await answer(s, 1, failed);
    expect(s.accepted).toEqual([]);
    expect(s.writes[2].w).toEqual(walk(9));
  });

  it("a walk that fails while the server holds a place never shown is sent once more, then the map follows", async () => {
    const s = await page();
    s.sync.write(ask(3));
    s.sync.write(walk(9));
    await answer(s, 0, stored(3));
    await answer(s, 1, failed);
    expect(s.writes[2].w).toEqual(walk(9));
    expect(s.accepted).toEqual([]);
    await answer(s, 2, failed);
    expect(s.accepted).toEqual([given]);
    expect(s.writes).toHaveLength(3);
  });

  it("a plain walk that fails is never repeated", async () => {
    const s = await page();
    s.sync.write(walk(9));
    await answer(s, 0, failed);
    expect(s.writes).toHaveLength(1);
  });

  it("a walk held by a 429 behind an ask is sent when that ask fails", async () => {
    const s = await page();
    s.sync.write(walk(9));
    s.sync.write(ask(3));
    await answer(s, 0, { ok: false, code: "too_many_moves", retryAfterS: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    await answer(s, 1, failed);
    expect(s.writes.map((w) => w.w)).toEqual([walk(9), ask(3), walk(9)]);
  });

  it("a refused walk behind a waiting ask reaches the map only if that ask fails too", async () => {
    for (const [second, reports] of [
      [stored(3), []],
      [failed, ["unavailable", "spot_taken"]],
    ] as const) {
      const s = await page();
      s.sync.write(walk(9));
      s.sync.write(ask(3));
      await answer(s, 0, taken);
      expect(s.reports).toEqual([]);
      await answer(s, 1, second);
      expect(s.reports).toEqual(reports);
    }
  });

  it("stay replaces a waiting ask, and writes nothing without one", async () => {
    const s = await page();
    s.sync.stay(walk(9));
    expect(s.writes).toHaveLength(0);
    s.sync.write(ask(3));
    s.sync.stay(walk(9));
    await answer(s, 0, stored(3));
    expect(s.writes[1].w).toEqual(walk(9));
    expect(s.accepted).toEqual([]);
  });

  it("interrupt: with a write pending, back at home is written after it; else nothing", async () => {
    const s = await page();
    s.sync.interrupt();
    expect(s.writes).toHaveLength(0);
    s.sync.write(ask(3));
    s.sync.write(walk(9));
    s.sync.interrupt();
    await answer(s, 0, stored(3));
    expect(s.accepted).toEqual([]);
    expect(s.writes.map((w) => w.w)).toEqual([ask(3), { kind: "reset" }]);
  });
});

describe("xì dách chairs (SIM-304)", () => {
  it("not_your_chair is not repeated, also with a given place waiting", async () => {
    const s = setup();
    s.sync.open("r1");
    s.sync.write({ kind: "move", x: 1, y: 1, sit: true, ask: "spot" });
    // Queued behind the ask: a given place the map has not walked to is what lets a failed walk be repeated.
    s.sync.write({ kind: "move", x: 2, y: 1, sit: true });
    s.writes[0].d.resolve(ok({ x: 1, y: 1 } as never));
    await flush();
    s.writes[1].d.resolve({ ok: false, code: "not_your_chair" });
    await flush();
    expect(s.writes).toHaveLength(2);
  });

  it("a new layout version reads once; the first one and the same one do not", async () => {
    const s = setup();
    s.sync.open("r1");
    s.reads[0].d.resolve(ok(snap("r1")));
    await flush();
    s.sync.layout(null);
    s.sync.layout(3);
    s.sync.layout(3);
    expect(s.reads).toHaveLength(1);
    s.sync.layout(4);
    s.sync.layout(4);
    expect(s.reads).toHaveLength(2);
    s.sync.open("r2");
    s.sync.layout(9);
    expect(s.reads).toHaveLength(3);
  });
});
