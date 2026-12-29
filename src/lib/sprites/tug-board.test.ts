import { describe, expect, it } from "vitest";
import type { TugMapScene } from "@/lib/tug/map-scene";
import { registrySpecs } from "./item-spec";
import type { Placement } from "./layout";
import { atLobby, atSeat, type Motion } from "./move";
import { TILE } from "./placement";
import {
  TUG_LABEL,
  TUG_SCREEN_TOP,
  tugBoxes,
  TUG_BUTTON,
  tugButtonAt,
  tugFacing,
  tugKeepOut,
  TUG_SCREEN,
  tugPlaces,
  tugScreenKey,
  tugScreensOf,
  type TugBox,
} from "./tug-board";
import type { Box } from "./xidach-board";

const at = (id: string, x: number, y: number, sprite = "machine.tug"): Placement => ({
  id,
  sprite,
  x,
  y,
  rotation: 0,
});
const entry = (x: number, y: number, name = "Lan", memberId = `m-${x}-${y}`) => ({
  x,
  y,
  memberId,
  name,
  opponent: "buffalo" as const,
});
const scene = (busy: TugMapScene["busy"], wins: TugMapScene["wins"] = []): TugMapScene => ({
  busy,
  wins,
  nextAt: null,
  key: "",
});

const box = (x: number, y: number): TugBox => ({ x, y, w: 2, h: 1 });
const row = (n: number, y: number, from = 1) =>
  Array.from({ length: n }, (_, i) => box(from + 2 * i, y));
const meets = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const places = (
  machines: TugBox[],
  zoom: number,
  o: { names?: string; wins?: boolean; avoid?: Box[] } = {},
) => {
  const w = Math.max(...machines.map((m) => m.x + m.w)) + 1;
  const entries = machines.map((m) => entry(m.x, m.y, o.names ?? "Lan"));
  return tugPlaces({
    machines,
    scene: scene(entries, o.wins ? entries.map((e) => ({ ...e, at: "" })) : []),
    bounds: { x: 0, y: 0, w: w * TILE, h: 10 * TILE },
    zoom,
    labelText: (e) => e.name,
    winText: (e) => `${e.name} beat the buffalo!`,
    avoid: o.avoid,
  });
};
const insideMap = (boxes: Box[], machines: TugBox[], zoom: number) => {
  const w = Math.round((Math.max(...machines.map((m) => m.x + m.w)) + 1) * TILE * zoom);
  for (const b of boxes) {
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(w);
  }
};
const noOverlap = (boxes: Box[]) => {
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) expect(meets(a, b)).toBe(false);
  }
};

describe("tugBoxes", () => {
  it("gives 2 x 1 per machine and ignores other fixtures", () => {
    const fixtures = [
      ...row(10, 3).map((m, i) => at(`m${i}`, m.x, m.y)),
      at("p", 0, 0, "wall.top"),
    ];
    expect(tugBoxes(fixtures, registrySpecs)).toEqual(row(10, 3));
  });

  it("drops a read for a tile with no machine", () => {
    const out = tugPlaces({
      machines: [box(1, 3)],
      scene: scene([entry(5, 3)], [{ ...entry(5, 3), at: "" }]),
      bounds: { x: 0, y: 0, w: 320, h: 320 },
      zoom: 2,
      labelText: (e) => e.name,
      winText: (e) => e.name,
    });
    expect(out).toEqual({ labels: [], wins: [] });
  });
});

describe("tug screens", () => {
  it("is one string that changes only with a screen, and undefined when all are free", () => {
    expect(tugScreensOf(tugScreenKey(scene([])))).toBeUndefined();
    expect(tugScreensOf(tugScreenKey(null))).toBeUndefined();
    const key = tugScreenKey(scene([entry(1, 3), entry(3, 3)]));
    expect(key).toBe(tugScreenKey(scene([entry(1, 3, "Minh", "other"), entry(3, 3)])));
    expect(tugScreensOf(key)).toEqual(
      new Map([
        ["1,3", "buffalo"],
        ["3,3", "buffalo"],
      ]),
    );
  });
});

describe("tugFacing", () => {
  const who = { seed: "p", look: null };
  const busy = scene([entry(4, 3, "Lan", "p")]);
  const machines = [box(4, 3)];
  const standing = (x: number, y: number): Motion => ({
    ...atSeat("s", who),
    rest: { kind: "stand", tile: { x, y }, dir: "e" },
  });

  it.each([
    ["below", 4, 4, "n"],
    ["above", 5, 2, "s"],
    ["left", 3, 3, "e"],
    ["right", 6, 3, "w"],
  ])("turns a player standing %s to the machine", (_, x, y, dir) => {
    const m = standing(x, y);
    expect(tugFacing(m, busy, machines).rest).toEqual({ kind: "stand", tile: { x, y }, dir });
    expect(m.rest).toMatchObject({ dir: "e" });
  });

  it("turns a lobby character standing at its spawn tile", () => {
    const m = atLobby(who, { x: 4, y: 4 });
    expect(tugFacing(m, busy, machines).rest).toEqual({
      kind: "stand",
      tile: { x: 4, y: 4 },
      dir: "n",
    });
  });

  it("returns the same object when seated, held on a spot, walking, far or not a player", () => {
    const seated = atSeat("s", who);
    // A sofa or a held standing spot: both are a sit rest.
    const held: Motion = { ...seated, rest: { kind: "sit", tile: { x: 4, y: 4 }, dir: "s" } };
    const walking = { ...standing(4, 4), walk: {} as NonNullable<Motion["walk"]> };
    const other: Motion = { ...standing(4, 4), who: { seed: "q", look: null } };
    for (const m of [seated, held, walking, standing(4, 8), other]) {
      expect(tugFacing(m, busy, machines)).toBe(m);
    }
    const m = standing(4, 4);
    expect(tugFacing(m, null, machines)).toBe(m);
    expect(tugFacing(m, scene([]), machines)).toBe(m);
  });
});

describe("tugPlaces", () => {
  const layouts = {
    "10 in a row": row(10, 3),
    "two adjacent rows": [...row(5, 3), ...row(5, 4)],
    "two adjacent rows, offset": [...row(5, 3), ...row(5, 4, 2)],
    "diagonal rows": [...row(5, 3), ...row(5, 4, 11)],
  };

  for (const [name, machines] of Object.entries(layouts)) {
    it.each([0.4, 1, 2, 4])(`${name} at zoom %s: labels stay apart and in the map`, (zoom) => {
      const boxes = places(machines, zoom, { names: "Nguyễn Thị Minh Khai" }).labels.map(
        (l) => l.box,
      );
      insideMap(boxes, machines, zoom);
      noOverlap(boxes);
    });
  }

  it("leaves the label out when the machine is too narrow", () => {
    expect(places(row(10, 3), 0.4).labels).toEqual([]);
    expect(places(row(10, 3), 1).labels).toHaveLength(10);
  });

  it("does not widen a box for a long name", () => {
    const [long] = places(row(3, 3), 1, { names: "Nguyễn Thị Minh Khai" }).labels.slice(1);
    expect(long!.box.w).toBeLessThanOrEqual(2 * TILE);
    expect(places([box(5, 3)], 4, { names: "x".repeat(80) }).labels[0]!.box.w).toBe(TUG_LABEL.max);
  });

  it("never covers the screen of the machine above, or its own", () => {
    const machines = [box(1, 3), box(1, 4)];
    for (const zoom of [1, 2, 4]) {
      const lower = places(machines, zoom).labels.find((l) => l.y === 4);
      if (TUG_SCREEN_TOP * zoom < TUG_LABEL.h) {
        expect(lower).toBeUndefined();
        continue;
      }
      // Below the upper machine's screen, which ends 30 art rows under its art top; above its own.
      const artTop = (4 * TILE - 16) * zoom;
      expect(lower!.box.y).toBe(artTop);
      expect(lower!.box.y).toBeGreaterThanOrEqual((3 * TILE - 16 + 30) * zoom);
      expect(lower!.box.y + lower!.box.h).toBeLessThanOrEqual(artTop + TUG_SCREEN_TOP * zoom);
    }
  });

  it.each([0.4, 1, 2, 4])("zoom %s: win bubbles avoid each other and the given boxes", (zoom) => {
    const machines = [...row(5, 14), ...row(5, 15)];
    const avoid = [{ x: 0, y: Math.round(13 * TILE * zoom), w: 200, h: 20 }];
    const boxes = places(machines, zoom, { wins: true, avoid }).wins.map((w) => w.box);
    expect(boxes).toHaveLength(10);
    insideMap(boxes, machines, zoom);
    // A small map has no room for all ten; with room, none covers another or an avoided box.
    if (zoom >= 1) noOverlap([...boxes, ...avoid]);
  });
});

describe("top row pill", () => {
  it.each([
    [1, 0.5, false],
    [1, 0.6, false],
    [1, 0.7, true],
    [1, 2, true],
    [0, 1, false],
    [0, 2, true],
  ])("row %s at zoom %s: drawn only where it stays off the screen: %s", (row, zoom, drawn) => {
    const top = row === 0 ? -16 : 0;
    const out = tugPlaces({
      machines: [box(3, row)],
      scene: scene([entry(3, row)]),
      bounds: { x: 0, y: top, w: 320, h: 320 - top },
      zoom,
      labelText: (e) => e.name,
      winText: (e) => e.name,
    });
    expect(out.labels).toHaveLength(drawn ? 1 : 0);
    if (drawn) {
      const screenTop = (row * TILE - 16 + TUG_SCREEN.y - top) * zoom;
      expect(out.labels[0]!.box.y + TUG_LABEL.h).toBeLessThanOrEqual(screenTop);
    }
  });
});

describe("tugKeepOut", () => {
  const machines = [box(1, 3), box(5, 3)];
  const bounds = { x: 0, y: 0, w: 320, h: 320 };
  const screen = { x: 1 * TILE + 9, y: 3 * TILE - 6, w: 24, h: 19 };

  it("is the screen alone without a pill, and nothing for a free machine", () => {
    expect(tugKeepOut(machines, [], scene([entry(1, 3)]), bounds, 1)).toEqual([screen]);
    expect(tugKeepOut(machines, [], scene([]), bounds, 1)).toEqual([]);
  });

  it("is one box from the pill's top to the screen's bottom, as wide as the wider one", () => {
    const pill = { x: 40, y: 58, w: 50, h: 18 };
    const labels = [{ ...entry(1, 3), box: pill }];
    expect(tugKeepOut(machines, labels, scene([entry(1, 3)]), bounds, 1)).toEqual([
      { x: 40, y: 58, w: 50, h: screen.y + screen.h - 58 },
    ]);
  });
});

describe("tugButtonAt", () => {
  const bounds = { x: 0, y: 0, w: 12 * TILE, h: 10 * TILE };
  const button = (machines: TugBox[], zoom: number, i = 0, avoid: Box[] = []) =>
    tugButtonAt({ machine: machines[i]!, machines, bounds, zoom, avoid })!;

  it("is 64 x 44 above the machine's art, centred", () => {
    const b = button([box(4, 4)], 2);
    expect(b).toMatchObject(TUG_BUTTON);
    expect(b.x + b.w / 2).toBe(5 * TILE * 2);
    expect(b.y + b.h).toBe((4 * TILE - 16) * 2 - 2);
  });

  it("stays inside the map at both edges and on the top row", () => {
    expect(button([box(0, 4)], 0.5).x).toBe(0);
    const right = button([box(10, 4)], 0.5);
    expect(right.x + right.w).toBe(12 * TILE * 0.5);
    expect(button([box(4, 0)], 2).y).toBe(0);
  });

  it("sits on its own cabinet under a machine of the row above", () => {
    const machines = [box(4, 4), box(5, 3)];
    expect(button(machines, 2).y).toBe((4 * TILE - 16) * 2);
  });

  it("moves above a box to avoid", () => {
    const free = button([box(4, 4)], 2);
    const lifted = button([box(4, 4)], 2, 0, [free]);
    expect(lifted.y + lifted.h).toBeLessThanOrEqual(free.y);
  });

  it("keeps the usual place while it is free, whatever else is on the map", () => {
    const machines = [box(4, 4)];
    const usual = button(machines, 2);
    const far = { x: 0, y: 0, w: 64, h: 44 };
    expect(button(machines, 2, 0, [far])).toEqual(usual);
    expect(tugButtonAt({ machine: machines[0]!, machines, bounds, zoom: 2, soft: [far] })).toEqual(
      usual,
    );
  });

  it("goes to the cabinet or under it for a press area behind the machine, and gives it up for a button", () => {
    const machines = [box(4, 4)];
    const corner = { x: 4 * TILE, y: 0, w: 2 * TILE, h: 4 * TILE - 8 };
    const at = (avoid: Box[] = []) =>
      tugButtonAt({ machine: machines[0]!, machines, bounds, zoom: 1, avoid, soft: [corner] })!;
    expect(meets(at(), corner)).toBe(false);
    expect(at().y).toBeGreaterThanOrEqual(corner.y + corner.h);
    // Just under the press area is still the machine's own cabinet: taken before the floor below.
    expect(at().y).toBe(corner.y + corner.h + 2);
    expect(at().under).toBeUndefined();
    // A button everywhere at and under the machine: the button comes first, over the press area.
    const below = { x: 0, y: corner.y + corner.h, w: 12 * TILE, h: 10 * TILE };
    const over = at([below]);
    expect(meets(over, below)).toBe(false);
    expect(meets(over, corner)).toBe(true);
  });

  it("says when it is under the art, so that it can point up", () => {
    const machines = [box(4, 4)];
    const art = { x: 4 * TILE, y: 4 * TILE - 16, w: 2 * TILE, h: TILE + 16 };
    expect(button(machines, 1).under).toBeUndefined();
    const under = button(machines, 1, 0, [{ ...art, y: 0, h: art.y + art.h }]);
    expect(under.under).toBe(true);
    expect(under.y).toBeGreaterThanOrEqual(art.y + art.h);
  });

  it("never leaves its own machine for a free place further off: it covers the least instead", () => {
    const machines = [box(4, 4)];
    // Everything round the machine is taken, the rest of the map is free.
    const wall = { x: 2 * TILE, y: 0, w: 6 * TILE, h: 8 * TILE };
    const b = button(machines, 1, 0, [wall]);
    expect(b.x).toBeLessThanOrEqual(6 * TILE);
    expect(b.x + b.w).toBeGreaterThanOrEqual(4 * TILE);
    expect(Math.abs(b.y - 4 * TILE)).toBeLessThanOrEqual(2 * TUG_BUTTON.h);
  });

  it("does not take a place that is nearer to a neighbour", () => {
    const machines = [box(4, 4), box(6, 4), box(2, 4)];
    for (const zoom of [0.6, 1, 2]) {
      const art = (m: TugBox) => (m.x + 1) * TILE * zoom;
      const over = button(machines, zoom);
      const b = button(machines, zoom, 0, [over]);
      const centre = b.x + b.w / 2;
      for (const other of machines.slice(1))
        expect(Math.abs(centre - art(machines[0]!))).toBeLessThanOrEqual(
          Math.abs(centre - art(other)),
        );
    }
  });

  // The map's boxes move by a few px with a draw moment, an arena board or a zoom step.
  it.each([0.6, 1, 2])(
    "zoom %s: a box that creeps past does not make it jump to and fro",
    (zoom) => {
      const machines = [box(4, 4)];
      const usual = button(machines, zoom);
      for (const x of [usual.x - 20, usual.x, usual.x + 20]) {
        const seen: string[] = [];
        for (let y = usual.y - 100; y <= usual.y + 100; y++) {
          const b = button(machines, zoom, 0, [{ x, y, w: 64, h: 44 }]);
          const place = b.x === usual.x && b.y === usual.y ? "usual" : `x${b.x}`;
          if (seen.at(-1) !== place) seen.push(place);
        }
        // It leaves once and comes back once, by way of at most two other places.
        expect(seen.filter((p) => p === "usual").length).toBeLessThanOrEqual(2);
        expect(seen.length).toBeLessThanOrEqual(4);
      }
    },
  );

  it("is null for a tile without a machine", () => {
    expect(tugButtonAt({ machine: { x: 9, y: 9 }, machines: [], bounds, zoom: 1 })).toBeNull();
  });
});

describe("tugPlaces with the Play button", () => {
  const bounds = { x: 0, y: 0, w: 14 * TILE, h: 10 * TILE };
  const machines = row(3, 4);
  const shown = scene([entry(1, 4, "Alexandra Nguyen"), entry(5, 4, "Alexandra Nguyen")]);
  const call = (zoom: number, button?: Box | null) =>
    tugPlaces({
      machines,
      scene: shown,
      bounds,
      zoom,
      labelText: (e) => e.name,
      winText: (w) => w.name,
      button,
    }).labels;

  it("is unchanged without a button, and with one at another height", () => {
    expect(call(2, null)).toEqual(call(2));
    expect(call(2, { x: 0, y: 0, ...TUG_BUTTON })).toEqual(call(2));
  });

  it.each([0.6, 0.8, 1, 2, 4])("zoom %s: a neighbour's pill never meets the button", (zoom) => {
    const button = tugButtonAt({ machine: machines[1]!, machines, bounds, zoom })!;
    const before = call(zoom);
    const after = call(zoom, button);
    for (const l of after) {
      expect(meets(l.box, button)).toBe(false);
      expect(l.box.w).toBeLessThanOrEqual(before.find((b) => b.x === l.x)!.box.w);
    }
  });

  it("narrows or drops a pill where the button is wider than its machine", () => {
    const button = tugButtonAt({ machine: machines[1]!, machines, bounds, zoom: 0.8 })!;
    expect(call(0.8).some((l) => meets(l.box, button))).toBe(true);
    expect(call(0.8, button)).not.toEqual(call(0.8));
  });
});
