import { describe, expect, it, vi } from "vitest";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import { createApproach, type ApproachWorld } from "./arena-approach";
import { roomStateFixture, spectatorOpenFixture, waitingFixture } from "./battle-fixtures";

const tile = { x: 4, y: 2 };
const to = (x: number, y = 2): PositionWrite => ({ kind: "move", x, y, sit: false });
const challenge = { ...roomStateFixture, battle: spectatorOpenFixture };
const world: ApproachWorld = {
  roomId: "r1",
  here: true,
  seatId: "s1",
  layoutKey: 1,
  arena: true,
  tile: { roomId: "r1", x: 0, y: 2 },
  room: challenge,
  readNo: 1,
  ownLive: false,
  sheetOpen: false,
};
const there = { roomId: "r1", ...tile };
const intent = { roomId: "r1", matchId: spectatorOpenFixture.id, tile };

/** A walk from far away: the write goes out at its start, then the intent is recorded. */
function walking(o: { write?: boolean } = {}) {
  const send = vi.fn();
  const onOpen = vi.fn();
  const notices: (string | null)[] = [];
  // Read 1 was sent before the walk (it may still be in flight); the one asked for on arrival is read 2.
  const refresh = vi.fn(() => 2);
  const a = createApproach({ send, onOpen, refresh, onChange: (n) => notices.push(n) });
  a.update(world);
  if (o.write !== false) a.moved(to(4));
  a.start(intent);
  const update = (patch: Partial<ApproachWorld>) => a.update({ ...world, ...patch });
  /** Arrival, the accepted write and the answer of the read asked for then. */
  const finish = () => {
    update({ tile: there });
    a.written(to(4));
    update({ tile: there, readNo: 2 });
  };
  /** Arrived with the write accepted, waiting for the fresh read. */
  const arrive = () => {
    update({ tile: there });
    a.written(to(4));
  };
  return { a, send, onOpen, refresh, notices, update, arrive, finish };
}

describe("createApproach", () => {
  it("opens once, after both arrival and the accepted write, in either order", () => {
    const arrivedFirst = walking();
    arrivedFirst.update({ tile: there });
    expect(arrivedFirst.onOpen).not.toHaveBeenCalled();
    arrivedFirst.a.written(to(4));
    const writtenFirst = walking();
    writtenFirst.a.written(to(4));
    // A newer read alone, or the right tile in another room, is not an arrival.
    for (const tile of [world.tile, { ...there, roomId: "r2" }]) {
      writtenFirst.update({ tile, readNo: 2 });
    }
    expect(writtenFirst.refresh).not.toHaveBeenCalled();
    expect(writtenFirst.onOpen).not.toHaveBeenCalled();
    writtenFirst.update({ tile: there });
    for (const s of [arrivedFirst, writtenFirst]) {
      s.finish();
      expect(s.onOpen).toHaveBeenCalledExactlyOnceWith("r1", spectatorOpenFixture.id);
      expect(s.send).not.toHaveBeenCalled();
      expect(s.notices).toEqual(["walking", null]);
    }
  });

  it("on arrival asks for one read; one in flight or older does not open", () => {
    const s = walking();
    s.update({ tile: there });
    expect(s.refresh).not.toHaveBeenCalled();
    s.a.written(to(4));
    s.update({ tile: there });
    // The read that was in flight at arrival answers.
    s.update({ tile: there, readNo: 1 });
    expect(s.refresh).toHaveBeenCalledTimes(1);
    expect(s.onOpen).not.toHaveBeenCalled();
    s.update({ tile: there, readNo: 2 });
    expect(s.onOpen).toHaveBeenCalledTimes(1);
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("the fresh read shows the challenge gone: the message, no sheet", () => {
    const s = walking();
    s.arrive();
    s.update({ tile: there, readNo: 2, room: { ...roomStateFixture, battle: null } });
    expect(s.onOpen).not.toHaveBeenCalled();
    expect(s.notices).toEqual(["walking", "gone"]);
  });

  it("a failed read changes nothing; the next good one opens", () => {
    const s = walking();
    s.arrive();
    // A failed read keeps the last answer and its number.
    s.update({ tile: there });
    expect(s.a.active()).toBe(true);
    s.update({ tile: there, readNo: 4 });
    expect(s.onOpen).toHaveBeenCalledTimes(1);
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["hidden page", (s: ReturnType<typeof walking>) => s.a.drop()],
    ["another destination", (s: ReturnType<typeof walking>) => s.a.moved(to(5))],
    ["a seat move", (s: ReturnType<typeof walking>) => s.update({ tile: there, seatId: "s2" })],
    [
      "another sheet",
      (s: ReturnType<typeof walking>) => s.update({ tile: there, sheetOpen: true }),
    ],
  ])("dropped while waiting for the fresh read: %s", (_, drop) => {
    const s = walking();
    s.arrive();
    drop(s);
    s.update({ tile: there, readNo: 2 });
    expect(s.onOpen).not.toHaveBeenCalled();
    expect(s.a.active()).toBe(false);
  });

  it("a write accepted for another tile does not confirm", () => {
    const s = walking();
    s.update({ tile: there });
    s.a.written(to(9));
    expect(s.onOpen).not.toHaveBeenCalled();
    expect(s.a.active()).toBe(true);
  });

  it("no write from the walk (already heading there): sends one", () => {
    const s = walking({ write: false });
    expect(s.send).toHaveBeenCalledExactlyOnceWith(to(4));
    s.finish();
    expect(s.onOpen).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a click or step", to(5)],
    ["the seat", { kind: "reset" } as PositionWrite],
    ["a sit on the tile", { kind: "move", ...tile, sit: true } as PositionWrite],
  ])("another destination drops it silently: %s", (_, write) => {
    for (const accepted of [false, true]) {
      const s = walking();
      s.a.moved(write, accepted);
      s.finish();
      expect(s.onOpen).not.toHaveBeenCalled();
      expect(s.notices).toEqual(["walking", null]);
    }
  });

  it.each([
    ["a seat move", { seatId: "s2" }],
    ["a room change", { roomId: "r2" }],
    ["a check-out", { here: false }],
    ["another sheet", { sheetOpen: true }],
    ["an own battle", { ownLive: true }],
    [
      "an own acceptance the room read shows",
      {
        room: {
          ...roomStateFixture,
          battle: { ...waitingFixture, status: "running" as const, you: "opponent" as const },
        },
      },
    ],
  ])("seat, room, hidden or another sheet drops it: %s", (_, patch) => {
    const s = walking();
    s.update(patch);
    s.finish();
    expect(s.onOpen).not.toHaveBeenCalled();
    expect(s.notices).toEqual(["walking", null]);
  });

  it("seat, room, hidden or another sheet drops it: the page is hidden", () => {
    const s = walking();
    s.a.drop();
    s.finish();
    expect(s.onOpen).not.toHaveBeenCalled();
    expect(s.notices).toEqual(["walking", null]);
  });

  it.each([
    ["cancelled or expired", { room: { ...roomStateFixture, battle: null } }],
    [
      "taken",
      { room: { ...challenge, battle: { ...spectatorOpenFixture, status: "running" as const } } },
    ],
    ["replaced", { room: { ...challenge, battle: { ...spectatorOpenFixture, id: "other" } } }],
    ["battles off", { room: { ...challenge, enabled: false } }],
    ["arena removed", { layoutKey: 2, arena: false, room: null }],
  ])(
    "challenge gone or replaced: dropped with the gone message; an unknown room read waits: %s",
    (_, patch) => {
      const s = walking();
      s.update({ room: null });
      s.update({ layoutKey: null });
      expect(s.a.active()).toBe(true);
      s.update(patch);
      s.finish();
      expect(s.onOpen).not.toHaveBeenCalled();
      expect(s.notices).toEqual(["walking", "gone"]);
    },
  );

  it("a changed map drops it, also after a reload that passed through no map", () => {
    const s = walking();
    s.update({ layoutKey: null });
    s.update({ layoutKey: 2 });
    s.finish();
    expect(s.onOpen).not.toHaveBeenCalled();
    expect(s.notices).toEqual(["walking", "failed"]);
  });

  it("refused or lost write: message; the next press sends it again and waits", () => {
    const s = walking();
    s.a.refused(to(4));
    expect(s.notices).toEqual(["walking", "failed"]);
    expect(s.a.failed()).toBe(true);
    // The character is there already: the next walk writes nothing.
    s.update({ tile: there });
    s.a.start(intent);
    expect(s.send).toHaveBeenCalledExactlyOnceWith(to(4));
    expect(s.onOpen).not.toHaveBeenCalled();
    s.a.written(to(4));
    s.update({ tile: there, readNo: 2 });
    expect(s.onOpen).toHaveBeenCalledTimes(1);
    expect(s.a.failed()).toBe(false);
  });
});
