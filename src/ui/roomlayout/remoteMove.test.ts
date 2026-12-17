import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { spawnTile } from "@/lib/presence/spawn";
import { walkGrid } from "@/lib/sprites/walk-path";
import { seatPetRests } from "@/lib/sprites/placement";
import { createRemoteMoves, type RemoteSync } from "./remoteMove";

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
const view = (seed: string | null): SeatView => ({
  state: seed ? "occupied" : "empty",
  avatarSeed: seed,
  name: seed,
  look: null,
});

function setup() {
  let t = 1000;
  const store = createRemoteMoves({ now: () => t });
  let emits = 0;
  store.subscribe(() => (emits += 1));
  const input = (o: Partial<RemoteSync> = {}): RemoteSync => ({
    roomId: "r1",
    targets: { ma: { x: 6, y: 2, sit: false } },
    presence: { a: "present" },
    views: { a: view("ma"), b: view("mb") },
    grid,
    reduced: false,
    transition: false,
    busy: 0,
    ...o,
  });
  // The positions are read once with every member at their seat: later targets are moves this viewer sees.
  const seated = () => store.sync(input({ targets: {} }));
  return { store, input, seated, at: (ms: number) => (t = ms), emits: () => emits };
}

describe("createRemoteMoves", () => {
  it("sync emits the reconciled map; the same targets do not emit; settle settles done walks; skip ends all", () => {
    const s = setup();
    s.seated();
    s.store.sync(s.input());
    const m = s.store.get().get("ma")!;
    expect(m.walk).not.toBeNull();
    expect(s.emits()).toBe(1);
    s.store.sync(s.input({ busy: 1 }));
    expect(s.emits()).toBe(1);
    s.store.settle();
    expect(s.store.get().get("ma")!.walk).not.toBeNull();
    s.at(m.walk!.t0 + m.walk!.duration);
    s.store.settle();
    expect(s.store.get().get("ma")!.walk).toBeNull();
    expect(s.store.get().get("ma")!.rest.kind).toBe("stand");
    s.store.sync(s.input({ targets: { ma: { x: 3, y: 2, sit: false } } }));
    expect(s.store.get().get("ma")!.walk).not.toBeNull();
    s.store.skip();
    expect(s.store.get().get("ma")!.walk).toBeNull();
  });

  it("motions are keyed by member id; a re-read with the same positions keeps them", () => {
    const s = setup();
    s.seated();
    s.store.sync(s.input());
    const m = s.store.get().get("ma")!;
    expect([...s.store.get().keys()]).toEqual(["ma"]);
    s.store.sync(s.input({ views: { a: view("ma"), b: view("mb") } }));
    expect(s.store.get().get("ma")).toBe(m);
  });

  it("presence without the seat drops its motion in the same sync", () => {
    const s = setup();
    s.store.sync(s.input());
    s.store.sync(s.input({ presence: {} }));
    expect(s.store.get().size).toBe(0);
  });

  it("reduced turning on skips running walks; a grid change revalidates", () => {
    const s = setup();
    s.seated();
    s.store.sync(s.input());
    expect(s.store.get().get("ma")!.walk).not.toBeNull();
    s.store.sync(s.input({ reduced: true }));
    const m = s.store.get().get("ma")!;
    expect(m.walk).toBeNull();
    expect(m.rest.kind).toBe("stand");
    const blocked = walkGrid(
      {
        ...layout,
        fixtures: [...layout.fixtures, { id: "p", sprite: "plant.large", x: 6, y: 2, rotation: 0 }],
      },
      registrySpecs,
    );
    s.store.sync(s.input({ reduced: true, grid: blocked }));
    expect(s.store.get().size).toBe(0);
  });

  it("a room change clears the motions; without a grid nothing is held", () => {
    const s = setup();
    s.store.sync(s.input());
    s.store.sync(s.input({ roomId: "r2", targets: {} }));
    expect(s.store.get().size).toBe(0);
    s.store.sync(s.input({ roomId: "r2" }));
    s.store.sync(s.input({ roomId: "r2", grid: null }));
    expect(s.store.get().size).toBe(0);
  });

  it("presence out of a standing member keeps walking across a following sync", () => {
    const s = setup();
    s.seated();
    s.store.sync(s.input());
    const w = s.store.get().get("ma")!.walk!;
    s.at(w.t0 + w.duration + 10);
    s.store.settle();
    expect(s.store.get().get("ma")!.walk).toBeNull();
    s.store.presence([{ kind: "out", seat: "a", who: { seed: "ma", look: null } }], {
      grid,
      reduced: false,
      transition: false,
      busy: 0,
    });
    const out = s.store.get().get("ma")!;
    expect(out.walk!.mode).toBe("out");
    expect(out.walk!.path[0]).toEqual({ x: 6, y: 2 });
    // The position and the presence answer follow: no target, member gone.
    s.store.sync(s.input({ targets: {}, presence: { a: "empty" } as never }));
    expect(s.store.get().get("ma")).toBe(out);
  });

  it("a target first seen on load is placed with no walk; positions not read yet mark no seat as seen", () => {
    const s = setup();
    // A reload: presence answers before the positions are read, then the positions show `a` standing away.
    s.store.sync(s.input({ targets: null }));
    expect(s.store.get().size).toBe(0);
    s.store.sync(s.input());
    const m = s.store.get().get("ma")!;
    expect(m.walk).toBeNull();
    expect(m.rest).toMatchObject({ kind: "stand", tile: { x: 6, y: 2 } });
    // A later move of the same member walks.
    s.store.sync(s.input({ targets: { ma: { x: 3, y: 2, sit: false } } }));
    expect(s.store.get().get("ma")!.walk).not.toBeNull();
  });

  it("a member seen at the seat who stands up walks; a room change forgets the seen seats", () => {
    const s = setup();
    s.seated();
    s.store.sync(s.input());
    expect(s.store.get().get("ma")!.walk).not.toBeNull();
    s.store.sync(s.input({ roomId: "r2", targets: null }));
    s.store.sync(s.input({ roomId: "r2" }));
    expect(s.store.get().get("ma")!.walk).toBeNull();
  });
});

describe("remote pets (GAME-041)", () => {
  it("sync with petRests: remote walks get pet fields", () => {
    const pet = "pet.cat_orange";
    const s = setup();
    const petRests = seatPetRests(
      [{ seatId: "a", memberId: "ma", prefix: pet, x: 4, y: 2, dir: "n" }],
      grid,
    );
    const views = { a: { ...view("ma"), pet }, b: view("mb") };
    s.store.sync(s.input({ targets: {}, views, petRests }));
    s.store.sync(s.input({ views, petRests }));
    const w = s.store.get().get("ma")!.walk!;
    expect(w.petFrom).toEqual({ x: 3, y: 2, dx: 0 });
    expect(w.petTo).toEqual({ x: 5, y: 2, dx: 0 });
  });

  it("sync with getPetOwners: a remote walk to a sofa spot gets petTo = the OQ-253 tile", () => {
    const pet = "pet.cat_orange";
    const sofaGrid = walkGrid(
      {
        ...layout,
        fixtures: [...layout.fixtures, { id: "s", sprite: "sofa", x: 6, y: 3, rotation: 0 }],
      },
      registrySpecs,
    );
    const s = setup();
    const views = { a: { ...view("ma"), pet }, b: view("mb") };
    const owners = () => [
      {
        who: { seed: "ma", look: null, pet },
        rest: { kind: "sit" as const, tile: { x: 6, y: 3 }, dir: "s" as const },
      },
    ];
    s.store.sync(s.input({ targets: {}, views, grid: sofaGrid, getPetOwners: owners }));
    s.store.sync(
      s.input({
        targets: { ma: { x: 6, y: 3, sit: true } },
        views,
        grid: sofaGrid,
        getPetOwners: owners,
      }),
    );
    const w = s.store.get().get("ma")!.walk!;
    expect(w.petTo).toEqual({ x: 5, y: 3, dx: 0 });
  });
});

describe("createRemoteMoves lobby (PRE-16)", () => {
  const lobbyGrid = walkGrid(
    {
      w: 9,
      h: 5,
      floors: [],
      seats: [],
      fixtures: [{ id: "d", sprite: "door", x: 0, y: 0, rotation: 0 }],
    },
    registrySpecs,
  );
  it("RM1 lobby members become home motions at their spawn tile; the own member id is left out", () => {
    const s = setup();
    const hang = { seed: "Nguyễn Thị Hằng", look: null };
    const own = { seed: "Trần Đức Anh", look: null };
    s.store.sync(
      s.input({
        grid: lobbyGrid,
        presence: {},
        views: {},
        targets: {},
        lobby: new Map([
          [hang.seed, hang],
          [own.seed, own],
        ]),
        ownMemberId: own.seed,
      }),
    );
    const m = s.store.get();
    expect([...m.keys()]).toEqual([hang.seed]);
    expect(m.get(hang.seed)).toMatchObject({
      seatId: null,
      spawn: spawnTile(lobbyGrid, hang.seed),
      rest: { kind: "seat" },
    });
  });
});
