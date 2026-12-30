import { afterEach, describe, expect, it, vi } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import { spawnTile } from "@/lib/presence/spawn";
import { planWalk } from "@/lib/sprites/walk";
import { walkGrid } from "@/lib/sprites/walk-path";
import { seatPetRests } from "@/lib/sprites/placement";
import { createOwnMove, whoOf, type OwnSync } from "./ownMove";

const desk = (id: string, x: number, y: number) => ({
  id,
  code: id.toUpperCase(),
  sprite: "desk.single",
  x,
  y,
  rotation: 0 as const,
});
const layout: RoomLayout = {
  w: 9,
  h: 5,
  floors: [],
  seats: [desk("a", 4, 1), desk("b", 1, 3)],
  fixtures: [{ id: "d", sprite: "door", x: 0, y: 0, rotation: 0 }],
};
const grid = walkGrid(layout, registrySpecs);
const who = { seed: "m1", look: null };
const view = (seed: string | null): SeatView => ({
  state: seed ? "occupied" : "empty",
  avatarSeed: seed,
  name: seed,
  look: null,
});

function setup(over: Partial<OwnSync> = {}) {
  let t = 1000;
  const away: boolean[] = [];
  const writes: PositionWrite[] = [];
  const store = createOwnMove({
    now: () => t,
    onAway: (a) => away.push(a),
    onDestination: (w) => writes.push(w),
  });
  const input = (o: Partial<OwnSync> = {}): OwnSync => ({
    roomId: "r1",
    ownSeatId: "a",
    views: { a: view("m1"), b: view(null) },
    presence: { a: "present" },
    grid,
    reduced: false,
    transition: true,
    codes: { a: "A", b: "B" },
    ...over,
    ...o,
  });
  store.sync(input());
  return {
    store,
    away,
    writes,
    input,
    at: (ms: number) => {
      t = ms;
    },
    now: () => t,
    motion: () => store.get().motion,
  };
}
const end = (m: { walk: { t0: number; duration: number } | null }) => m.walk!.t0 + m.walk!.duration;

afterEach(() => vi.unstubAllGlobals());

describe("createOwnMove", () => {
  it("sync puts the own character at its seat and remembers the avatar seed", () => {
    const s = setup();
    expect(s.motion()).toMatchObject({ seatId: "a", rest: { kind: "seat" }, walk: null });
    expect(s.store.get().ownSeed).toBe("m1");
  });

  it("away flips true on leave and false back at the seat; onAway only on change", () => {
    const s = setup();
    expect(s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } })).toEqual({ ok: true });
    expect(s.store.intent({ kind: "goto", tile: { x: 7, y: 2 } })).toEqual({ ok: true });
    expect(s.away).toEqual([true]);
    s.store.intent({ kind: "seat" });
    expect(s.away).toEqual([true, false]);
  });

  it("announces once after a move ends, not per chained step", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 3, y: 0 } });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBe("You are in the room");
    s.store.intent({ kind: "seat" });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBe("You are at seat A");
    // a held key: the chained step says nothing until the key is released and the walk ends
    s.store.intent({ kind: "goto", tile: { x: 2, y: 0 } });
    s.at(end(s.motion()!));
    s.store.settle();
    s.store.intent({ kind: "step", dir: "e" });
    expect(s.store.get().said).toBeNull();
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBeNull();
    s.store.release();
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBe("You are in the room");
  });

  it("never loses the own character through settle, skip or a finished walk", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.settle();
    expect(s.motion()!.walk).not.toBeNull();
    s.store.skip();
    expect(s.motion()).toMatchObject({ walk: null, rest: { kind: "stand", tile: { x: 6, y: 2 } } });
    s.store.settle();
    s.store.skip();
    expect(s.motion()).toMatchObject({ rest: { kind: "stand", tile: { x: 6, y: 2 } } });
  });

  it("own presence intents set the motion from where the character stands", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    s.store.presence([{ kind: "out", seat: "a", who }], { grid, reduced: false, transition: true });
    const w = s.motion()!.walk!;
    expect(w.mode).toBe("out");
    expect(w.path[0]).toEqual({ x: 6, y: 2 });
    s.store.sync(s.input({ ownSeatId: null, presence: { a: "away" } }));
    expect(s.motion()!.walk).toBe(w);
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()).toBeNull();
    expect(s.away.at(-1)).toBe(false);
    expect(s.store.get().ownSeed).toBe("m1");
  });

  it("check-in resets to the seat and plays the walk-in", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    s.store.presence([{ kind: "in", seat: "a", who }], { grid, reduced: false, transition: true });
    expect(s.motion()).toMatchObject({ rest: { kind: "seat" }, walk: { mode: "in" } });
    expect(s.away.at(-1)).toBe(false);
  });

  it("move seat while away walks from the standing tile; sync keeps the motion until the move arrives", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    s.store.sync(s.input({ ownSeatId: "b", views: { a: view("m1"), b: view("m1") } }));
    expect(s.motion()).toMatchObject({
      seatId: "a",
      rest: { kind: "stand", tile: { x: 6, y: 2 } },
    });
    expect(s.away.at(-1)).toBe(true);
    const move = { kind: "move" as const, from: "a", to: "b", who };
    s.store.presence([move], { grid, reduced: false, transition: true });
    expect(s.motion()).toMatchObject({ seatId: "b", rest: { kind: "seat" } });
    expect(s.motion()!.walk!.path[0]).toEqual({ x: 6, y: 2 });
  });

  it("sync snaps to the new seat when the room already shows the member there", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.sync(
      s.input({
        ownSeatId: "b",
        views: { a: view(null), b: view("m1") },
        presence: { b: "present" },
      }),
    );
    expect(s.motion()).toMatchObject({ seatId: "b", rest: { kind: "seat" }, walk: null });
  });

  it("presence walks (walk-in, move seat) are not announced", () => {
    const s = setup();
    s.store.presence([{ kind: "in", seat: "a", who }], { grid, reduced: false, transition: true });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()!.walk).toBeNull();
    expect(s.store.get().said).toBeNull();
  });

  it("the same text is announced again (the counter changes)", () => {
    const s = setup({ reduced: true });
    s.store.intent({ kind: "goto", tile: { x: 3, y: 0 } });
    const first = s.store.get();
    s.store.intent({ kind: "goto", tile: { x: 2, y: 0 } });
    const second = s.store.get();
    expect(second.said).toBe(first.said);
    expect(second.saidN).toBe(first.saidN + 1);
  });

  it("a running presence walk of the own seed is adopted as the own walk", () => {
    const s = setup({ ownSeatId: null, views: { a: view(null), b: view(null) } });
    const [walk] = planWalk({ kind: "in", seat: "a", who }, grid, 1000, true);
    expect(s.store.adopt(walk)).toBe(false);
    s.store.sync(s.input({ ownSeatId: "a" }));
    expect(s.store.adopt(walk)).toBe(true);
    expect(s.motion()!.walk).toBe(walk);
  });

  it("a room change resets the motion and the seed", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.sync(s.input({ roomId: "r2", ownSeatId: null, views: {} }));
    expect(s.motion()).toBeNull();
    expect(s.store.get().ownSeed).toBeNull();
    expect(s.away.at(-1)).toBe(false);
  });

  it("reduced motion turned on mid-walk skips to the end state", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.sync(s.input({ reduced: true }));
    expect(s.motion()).toMatchObject({ walk: null, rest: { kind: "stand", tile: { x: 6, y: 2 } } });
  });

  it("reduced: a goto says where it ended at once; steps say it on release", () => {
    const s = setup({ reduced: true });
    s.store.intent({ kind: "goto", tile: { x: 3, y: 0 } });
    expect(s.store.get().said).toBe("You are in the room");
    s.store.intent({ kind: "seat" });
    expect(s.store.get().said).toBe("You are at seat A");
    s.store.intent({ kind: "goto", tile: { x: 2, y: 0 } });
    s.store.intent({ kind: "step", dir: "e" });
    s.store.release();
    expect(s.store.get().said).toBe("You are in the room");
  });

  it("a layout change that blocks the rest tile puts the character back at the seat", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    const free = new Uint8Array(grid.free);
    free[2 * 9 + 6] = 0;
    s.store.sync(s.input({ grid: { ...grid, free } }));
    expect(s.motion()).toMatchObject({ rest: { kind: "seat" }, walk: null });
  });

  it("intents without a motion are invalid", () => {
    const s = setup({ ownSeatId: null });
    expect(s.store.intent({ kind: "seat" })).toEqual({ ok: false, reason: "invalid" });
  });

  it("goto and seat intents make no fetch", () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 5, y: 2 } });
    s.at(s.now() + 400);
    s.store.intent({ kind: "seat" });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()!.rest).toEqual({ kind: "seat" });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("createOwnMove onDestination (GAME-032)", () => {
  it("a walk start writes once: a free tile, a sit spot, then back to the seat as a reset", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    expect(s.writes).toEqual([{ kind: "move", x: 6, y: 2, sit: false }]);
    const sit = Object.values(grid.sitSpots)[0];
    if (sit) {
      s.store.intent({ kind: "sit", spot: sit });
      expect(s.writes.at(-1)).toEqual({ kind: "move", x: sit.x, y: sit.y, sit: true });
    }
    s.store.intent({ kind: "seat" });
    expect(s.writes.at(-1)).toEqual({ kind: "reset" });
  });

  it("a refused intent and the same destination twice do not write again", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    expect(s.store.intent({ kind: "goto", tile: { x: 99, y: 99 } }).ok).toBe(false);
    expect(s.writes).toHaveLength(1);
  });

  it("a held-key step chained in settle writes its new tile", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.at(end(s.motion()!));
    s.store.settle();
    s.store.intent({ kind: "step", dir: "e" });
    expect(s.writes).toHaveLength(2);
    expect(s.writes[1]).toEqual({ kind: "move", x: 7, y: 2, sit: false });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.writes).toHaveLength(3);
    expect(s.writes[2]).toEqual({ kind: "move", x: 8, y: 2, sit: false });
  });

  it("presence, sync, adopt, skip and release never write", () => {
    const s = setup();
    const p = { grid, reduced: false, transition: true };
    s.store.presence([{ kind: "out", seat: "a", who }], p);
    s.store.sync(s.input({ roomId: "r2" }));
    s.store.skip();
    s.store.release();
    s.store.sync(s.input({ roomId: "r2", reduced: true }));
    expect(s.writes).toEqual([]);
  });

  it("without ownSeatId the intent is refused and nothing is written; reduced motion still writes once", () => {
    const s = setup({ ownSeatId: null });
    expect(s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } }).ok).toBe(false);
    expect(s.writes).toEqual([]);
    const r = setup({ reduced: true });
    r.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    expect(r.writes).toEqual([{ kind: "move", x: 6, y: 2, sit: false }]);
  });
});

describe("adoptRemote (GAME-035)", () => {
  const to = (x: number, y: number): PositionWrite => ({ kind: "move", x, y, sit: false });

  it("adoptRemote walks to an adopted tile without calling onDestination", () => {
    const s = setup();
    s.store.adoptRemote(to(6, 2));
    expect(s.motion()).toMatchObject({ rest: { kind: "stand", tile: { x: 6, y: 2 } } });
    expect(s.motion()!.walk).not.toBeNull();
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.writes).toEqual([]);
    expect(s.store.get().said).toBeNull();
  });

  it("adoptRemote of a reset jumps to the seat without a walk or a write", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.at(end(s.motion()!));
    s.store.settle();
    s.writes.length = 0;
    s.store.adoptRemote({ kind: "reset" });
    expect(s.motion()).toMatchObject({ rest: { kind: "seat" }, walk: null });
    expect(s.writes).toEqual([]);
  });

  it("adoptRemote of the current destination is a no-op", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    const m = s.motion();
    s.store.adoptRemote(to(6, 2));
    expect(s.motion()).toBe(m);
    const seat = setup();
    const before = seat.motion();
    seat.store.adoptRemote({ kind: "reset" });
    expect(seat.motion()).toBe(before);
  });

  it("adoptRemote during a walk is held and applied at settle, without a write", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.writes.length = 0;
    s.at(s.now() + 10);
    s.store.adoptRemote(to(3, 3));
    expect(s.motion()).toMatchObject({ rest: { tile: { x: 6, y: 2 } } });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()).toMatchObject({ rest: { kind: "stand", tile: { x: 3, y: 3 } } });
    expect(s.writes).toEqual([]);
  });

  it("a local intent drops a held adoption", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.adoptRemote(to(3, 3));
    s.store.intent({ kind: "goto", tile: { x: 6, y: 3 } });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()).toMatchObject({ rest: { tile: { x: 6, y: 3 } } });
  });

  it("adoptRemote does not announce", () => {
    const s = setup();
    s.store.adoptRemote(to(6, 2));
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBeNull();
  });

  it("adoptRemote is ignored while the motion seat differs from the own seat", () => {
    const s = setup();
    s.store.sync(s.input({ ownSeatId: "b", presence: { a: "present" } }));
    expect(s.motion()!.seatId).toBe("a");
    s.store.adoptRemote(to(6, 2));
    expect(s.motion()).toMatchObject({ seatId: "a", rest: { kind: "seat" } });
  });
});

describe("instant adoption (BUG-022)", () => {
  const to = (x: number, y: number): PositionWrite => ({ kind: "move", x, y, sit: false });

  it("instant adoption places the character at the tile with no walk and no write", () => {
    const s = setup();
    s.store.adoptRemote(to(6, 2), { instant: true });
    expect(s.motion()).toMatchObject({ rest: { kind: "stand", tile: { x: 6, y: 2 } }, walk: null });
    expect(s.writes).toEqual([]);
    expect(s.store.get().said).toBeNull();
  });

  it("instant adoption before the grid or motion exists is applied once sync creates the motion", () => {
    const s = setup({ grid: null });
    expect(s.motion()).toBeNull();
    s.store.adoptRemote(to(6, 2), { instant: true });
    expect(s.motion()).toBeNull();
    s.store.sync(s.input({ grid }));
    expect(s.motion()).toMatchObject({ rest: { kind: "stand", tile: { x: 6, y: 2 } }, walk: null });
    expect(s.writes).toEqual([]);
    // A room change in between drops it.
    const d = setup({ grid: null });
    d.store.adoptRemote(to(6, 2), { instant: true });
    d.store.sync(d.input({ roomId: "r2", grid: null }));
    d.store.sync(d.input({ roomId: "r2", grid }));
    expect(d.motion()).toMatchObject({ rest: { kind: "seat" } });
  });

  it("instant adoption to an invalid tile stays at the seat", () => {
    const s = setup();
    s.store.adoptRemote(to(40, 40), { instant: true });
    expect(s.motion()).toMatchObject({ rest: { kind: "seat" } });
    expect(s.writes).toEqual([]);
  });

  it("after an instant adoption a goto walks from the adopted tile", () => {
    const s = setup();
    s.store.adoptRemote(to(6, 2), { instant: true });
    expect(s.store.intent({ kind: "goto", tile: { x: 6, y: 3 } })).toEqual({ ok: true });
    expect(s.motion()!.walk).not.toBeNull();
    expect(s.writes).toEqual([{ kind: "move", x: 6, y: 3, sit: false }]);
  });

  it.each([false, true])(
    "face turns a standing character with no write, no live text and no said change (reduced %s)",
    (reduced) => {
      const s = setup({ reduced });
      s.store.intent({ kind: "goto", tile: { x: 3, y: 3 } });
      if (s.motion()!.walk) s.at(end(s.motion()!) + 10);
      s.store.settle();
      const writes = s.writes.length;
      const before = s.store.get();
      const rest = s.motion()!.rest;
      expect(rest).toMatchObject({ kind: "stand" });
      const dir = rest.kind === "stand" && rest.dir === "e" ? "w" : "e";
      expect(s.store.intent({ kind: "face", dir })).toEqual({ ok: true });
      expect(s.motion()!.rest).toMatchObject({ kind: "stand", dir });
      expect(s.motion()!.walk).toBeNull();
      expect(s.writes).toHaveLength(writes);
      expect(s.store.get().said).toBe(before.said);
      expect(s.store.get().saidN).toBe(before.saidN);
    },
  );
});

describe("own pets (GAME-041)", () => {
  const pet = "pet.cat_orange";
  const petRests = seatPetRests(
    [{ seatId: "a", memberId: "m1", prefix: pet, x: 4, y: 2, dir: "n" }],
    grid,
  );

  it("whoOf carries pet", () => {
    expect(whoOf({ ...view("m1"), pet })).toMatchObject({ seed: "m1", pet });
    expect(whoOf(view("m1"))).not.toHaveProperty("pet");
  });

  it("a move walk stamps petTo from OwnSync.petRests", () => {
    const s = setup({ views: { a: { ...view("m1"), pet }, b: view(null) }, petRests });
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    const w = s.motion()!.walk!;
    expect(w.who.pet).toBe(pet);
    expect(w.petFrom).toEqual({ x: 3, y: 2, dx: 0 });
    expect(w.petTo).toBeDefined();
    s.at(end(s.motion()!));
    s.store.settle();
    s.store.intent({ kind: "seat" });
    expect(s.motion()!.walk!.petTo).toEqual({ x: 3, y: 2, dx: 0 });
  });

  it("a move planned in the same commit as the seat-view change gets the new seat's petTo (getPetRests)", () => {
    const s = setup({ views: { a: { ...view("m1"), pet }, b: view(null) }, petRests });
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    // The commit's render: the member sits at b, so the current rests have b's pet; the synced value is the old one.
    const fresh = seatPetRests(
      [{ seatId: "b", memberId: "m1", prefix: pet, x: 1, y: 4, dir: "s" }],
      grid,
    );
    s.store.sync(
      s.input({
        ownSeatId: "b",
        views: { a: view("m1"), b: { ...view("m1"), pet } },
        petRests,
        getPetRests: () => fresh,
      }),
    );
    const move = { kind: "move" as const, from: "a", to: "b", who: { ...who, pet } };
    s.store.presence([move], { grid, reduced: false, transition: true });
    const w = s.motion()!.walk!;
    expect(w.petTo).toBeDefined();
    expect(w.petTo).toMatchObject({ x: fresh.b.tileX, y: fresh.b.tileY, dx: fresh.b.dx });
  });

  it("getPetOwners reaches the ctx: a goto whose behind tile is another owner's pet tile stamps the next candidate as petTo", () => {
    const views = { a: { ...view("m1"), pet }, b: view(null) };
    const alone = setup({ views, petRests });
    alone.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    const first = alone.motion()!.walk!.petTo!;
    // A lower-id owner standing north of that tile facing n has it as its own behind tile.
    const rival = {
      who: { seed: "a0", look: null, pet },
      rest: { kind: "stand" as const, tile: { x: first.x, y: first.y - 1 }, dir: "n" as const },
    };
    const s = setup({ views, petRests, getPetOwners: () => [rival] });
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    const second = s.motion()!.walk!.petTo!;
    expect(second).not.toEqual(first);
    expect(second.dx).toBe(0);
  });

  it("without petRests the walk carries no petTo", () => {
    const s = setup({ views: { a: { ...view("m1"), pet }, b: view(null) } });
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.at(end(s.motion()!));
    s.store.settle();
    s.store.intent({ kind: "seat" });
    expect(s.motion()!.walk!.petTo).toBeUndefined();
  });
});

describe("createOwnMove in a lobby (PRE-16)", () => {
  const lobbyGrid = walkGrid(
    {
      w: 9,
      h: 5,
      floors: [],
      seats: [],
      fixtures: [
        { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 },
        { id: "s", sprite: "sofa", x: 6, y: 3, rotation: 0 },
      ],
    },
    registrySpecs,
  );
  const lwho = { seed: "Trần Đức Anh", look: null };
  const spawn = spawnTile(lobbyGrid, lwho.seed)!;
  const lobby = () =>
    setup({
      ownSeatId: null,
      ownMemberId: lwho.seed,
      lobbyWho: lwho,
      views: {},
      presence: {},
      grid: lobbyGrid,
      codes: {},
    });

  it("O1 sync puts the own character at the spawn tile (ownSeed = the member id); a goto walks and writes a move", () => {
    const s = lobby();
    expect(s.motion()).toMatchObject({ seatId: null, spawn, rest: { kind: "seat" } });
    expect(s.store.get().ownSeed).toBe(lwho.seed);
    expect(s.store.intent({ kind: "goto", tile: { x: 5, y: 2 } })).toEqual({ ok: true });
    expect(s.motion()!.walk).not.toBeNull();
    expect(s.writes).toEqual([{ kind: "move", x: 5, y: 2, sit: false }]);
  });

  it("O2 walking home writes reset; onAway is never true", () => {
    const s = lobby();
    s.store.intent({ kind: "goto", tile: { x: 5, y: 2 } });
    s.store.intent({ kind: "seat" });
    expect(s.motion()!.rest).toEqual({ kind: "seat" });
    expect(s.writes.at(-1)).toEqual({ kind: "reset" });
    expect(s.away.every((a) => !a)).toBe(true);
  });

  it("O3 another tab's reset puts the character at the spawn tile; its move is applied", () => {
    const s = lobby();
    s.store.adoptRemote({ kind: "move", x: 5, y: 2, sit: false }, { instant: true });
    expect(s.motion()!.rest).toMatchObject({ kind: "stand", tile: { x: 5, y: 2 } });
    s.store.adoptRemote({ kind: "reset" }, { instant: true });
    expect(s.motion()).toMatchObject({ seatId: null, rest: { kind: "seat" }, walk: null });
    expect(s.writes).toEqual([]);
  });

  it("O4 own presence intents: a fade-in at home; a walk-out from the current tile", () => {
    const s = lobby();
    const p = { grid: lobbyGrid, reduced: false, transition: true };
    s.store.presence([{ kind: "in", seat: null, who: lwho }], p);
    expect(s.motion()!.walk).toMatchObject({ kind: "fade", mode: "in" });
    s.store.skip();
    s.store.intent({ kind: "goto", tile: { x: 5, y: 2 } });
    s.store.skip();
    s.store.presence([{ kind: "out", seat: null, who: lwho }], p);
    expect(s.motion()!.walk).toMatchObject({ mode: "out" });
    expect(s.motion()!.walk!.path[0]).toEqual({ x: 5, y: 2 });
  });
});

describe("enter a given scene place (SIM-298)", () => {
  const scene = { id: "t", sprite: "scene.tet", x: 3, y: 3, rotation: 0 as const };
  const big = { ...layout, h: 7, fixtures: [...layout.fixtures, scene] };
  const tet = walkGrid(big, registrySpecs);
  const rest = { kind: "sit", tile: { x: 4, y: 4 }, dir: "s", pose: "stand" };

  it("walks once without writing, even while the old holder still shows there", () => {
    const s = setup({ grid: tet, takenSitSpots: new Set(["4,4"]) });
    s.store.enter({ x: 4, y: 4 });
    expect(s.motion()!.rest).toEqual(rest);
    expect(s.motion()!.walk).not.toBeNull();
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.writes).toEqual([]);
    expect(s.store.get().said).toBe("You are in the room");
  });

  it("with no path there the character is placed at once; reduced motion has no walk", () => {
    const boxed = walkGrid(
      {
        ...big,
        fixtures: [
          ...big.fixtures,
          ...[3, 4, 5].map((x) => ({
            id: `b${x}`,
            sprite: "bin.trash",
            x,
            y: 5,
            rotation: 0 as const,
          })),
          { id: "w", sprite: "bin.trash", x: 2, y: 4, rotation: 0 },
          { id: "e", sprite: "bin.trash", x: 6, y: 4, rotation: 0 },
        ],
      },
      registrySpecs,
    );
    for (const [grid, reduced] of [
      [boxed, false],
      [tet, true],
    ] as const) {
      const s = setup({ grid, reduced });
      s.store.enter({ x: 4, y: 4 });
      expect(s.motion()).toMatchObject({ walk: null, rest });
      expect(s.writes).toEqual([]);
    }
  });
});

describe("the xì dách chair (SIM-304, GAM-16)", () => {
  // The large set at (1,0): chair 0 at (4,0), chair 1 at (2,0), chair 3 at (1,2). Seat a is below, out of the way.
  const room: RoomLayout = {
    w: 9,
    h: 8,
    floors: [],
    seats: [desk("a", 0, 5)],
    fixtures: [{ id: "x", sprite: "table.xidach.large", x: 1, y: 0, rotation: 0 }],
  };
  const table = walkGrid(room, registrySpecs);
  const mine = { x: 2, y: 0 };
  const theirs = { x: 4, y: 0 };
  const write = { kind: "move", ...mine, sit: true };

  function at(over: Partial<OwnSync> = {}, onChairArrival?: () => boolean) {
    let t = 1000;
    const writes: PositionWrite[] = [];
    const store = createOwnMove({
      now: () => t,
      onAway: () => {},
      onDestination: (w) => writes.push(w),
      onChairArrival,
    });
    const input: OwnSync = {
      roomId: "r1",
      ownSeatId: "a",
      views: { a: view("m1") },
      presence: { a: "present" },
      grid: table,
      reduced: false,
      transition: true,
      codes: { a: "A" },
      ownChair: "2,0",
      ...over,
    };
    store.sync(input);
    const arrive = () => {
      const m = store.get().motion!;
      if (!m.walk) return;
      t = end(m);
      store.settle();
    };
    return {
      store,
      writes,
      arrive,
      input,
      rest: () => store.get().motion!.rest,
      said: () => store.get().said,
    };
  }

  it("toChair walks, writes once at the start and announces the table once on arrival", () => {
    const s = at();
    expect(s.store.toChair(mine)).toEqual({ ok: true });
    expect(s.rest()).toMatchObject({ kind: "sit", tile: mine, chair: 1, dir: "s" });
    expect(s.writes).toEqual([write]);
    expect(s.said()).toBeNull();
    s.arrive();
    expect(s.said()).toBe("You are at the xì dách table");
    expect(s.store.get().saidN).toBe(1);
  });

  it("a running walk is re-routed to the chair", () => {
    const s = at();
    s.store.intent({ kind: "goto", tile: { x: 8, y: 7 } });
    s.store.toChair(mine);
    s.arrive();
    expect(s.rest()).toMatchObject({ kind: "sit", tile: mine });
  });

  it("no path: stays where it is and writes nothing", () => {
    // Plants wall the chair in: it is reached from above, left or right only.
    const walled = walkGrid(
      {
        ...room,
        fixtures: [...room.fixtures, { id: "d", sprite: "divider.h", x: 0, y: 0, rotation: 0 }],
      },
      registrySpecs,
    );
    const blocked = { ...walled, free: walled.free.slice() };
    for (const i of [1, 3]) blocked.free[i] = 0;
    const s = at({ grid: blocked });
    expect(s.store.toChair(mine)).toEqual({ ok: false, reason: "unreachable" });
    expect(s.rest()).toEqual({ kind: "seat" });
    expect(s.writes).toEqual([]);
  });

  it.each([false, true])(
    "already on the chair: the write goes again, with no second announcement (reduced %s)",
    (reduced) => {
      const s = at({ reduced });
      s.store.toChair(mine);
      s.arrive();
      const n = s.store.get().saidN;
      expect(s.store.toChair(mine)).toEqual({ ok: true });
      expect(s.writes).toEqual([write, write]);
      expect(s.store.get().saidN).toBe(n);
    },
  );

  it("reduced motion: placed at once and announced once", () => {
    const s = at({ reduced: true });
    s.store.toChair(mine);
    expect(s.store.get().motion!.walk).toBeNull();
    expect(s.said()).toBe("You are at the xì dách table");
    expect(s.store.get().saidN).toBe(1);
  });

  it("one arrival announcement: the open sheet takes it, the closed one leaves it to the map", () => {
    for (const open of [true, false]) {
      const heard: string[] = [];
      const s = at({}, () => {
        if (open) heard.push("sheet");
        return open;
      });
      s.store.toChair(mine);
      s.arrive();
      expect(heard.length + (s.said() ? 1 : 0)).toBe(1);
      expect(heard.length).toBe(open ? 1 : 0);
    }
  });

  it("the own chair is a target although an earlier sitter is drawn there", () => {
    const s = at({ takenSitSpots: new Set(["2,0"]) });
    expect(s.store.toChair(mine)).toEqual({ ok: true });
    s.arrive();
    expect(s.rest()).toMatchObject({ kind: "sit", tile: mine });
  });

  it("other chairs are blocked for a click and an arrow key; the own one can be stepped onto", () => {
    const s = at();
    expect(s.store.intent({ kind: "sit", spot: theirs })).toMatchObject({ ok: false });
    // Beside their chair (the west one), then towards it.
    s.store.intent({ kind: "goto", tile: { x: 0, y: 2 } });
    s.arrive();
    expect(s.store.intent({ kind: "step", dir: "e" })).toMatchObject({ ok: false });
    expect(s.rest()).toMatchObject({ kind: "stand", tile: { x: 0, y: 2 } });
    s.store.release();
    s.store.intent({ kind: "goto", tile: { x: 1, y: 0 } });
    s.arrive();
    expect(s.store.intent({ kind: "step", dir: "e" })).toEqual({ ok: true });
    expect(s.rest()).toMatchObject({ kind: "sit", tile: mine });
  });

  it("without a chair of one's own, every chair is blocked, except the one the character is on", () => {
    const s = at({ ownChair: null });
    expect(s.store.intent({ kind: "sit", spot: mine })).toMatchObject({ ok: false });
    const t = at();
    t.store.toChair(mine);
    t.arrive();
    t.store.sync({ ...t.input, ownChair: null });
    expect(t.store.intent({ kind: "sit", spot: mine })).toEqual({ ok: true });
    expect(t.rest()).toMatchObject({ kind: "sit", tile: mine });
  });

  it("a reload adopts a stored chair with no walk and no announcement, also after the round", () => {
    for (const ownChair of ["2,0", null]) {
      const s = at({ ownChair, takenSitSpots: new Set() });
      s.store.adoptRemote({ kind: "move", ...mine, sit: true }, { instant: true });
      expect(s.rest()).toMatchObject({ kind: "sit", tile: mine, chair: 1 });
      expect(s.store.get().motion!.walk).toBeNull();
      expect(s.said()).toBeNull();
      expect(s.writes).toEqual([]);
    }
  });
});
