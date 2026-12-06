import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { libraryItem } from "@/lib/map-items/library";
import type { LayoutItem, Placement, RoomLayout, SeatDevice } from "./layout";
import { ALLOW_UP, baseStrip, defaultDeskTop, deskTop, underRect } from "./desk-top";
import {
  MAX_PER_KIND,
  STACK,
  deviceOverflow,
  placeDevices,
  type DeviceKind,
  type DevicePlacement,
  type ResolvedDevice,
} from "./device-slots";
import { buildDrawList } from "./placement";
import { REGISTRY } from "./registry";
import type { Direction, SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

type Box = { x: number; y: number; w: number; h: number };

const ROTATION = { s: 0, e: 90, n: 180, w: 270 } as const;
const DIRS: Direction[] = ["s", "n", "e", "w"];
const SET = ["Monitor", "Monitor", "Laptop", "PC", "IP phone", "Printer"];
const SEAT = { x: 3, y: 3 };

/** The oracle: the bottom 10 px of a drawn box, inset by 2 px on each side when the box is at least 16 px wide. */
const strip = (b: Box): Box => {
  const h = Math.min(10, b.h);
  const inset = b.w >= 16 ? 2 : 0;
  return { x: b.x + inset, y: b.y + b.h - h, w: b.w - 2 * inset, h };
};
const inside = (a: Box, outer: Box) =>
  a.x >= outer.x &&
  a.y >= outer.y &&
  a.x + a.w <= outer.x + outer.w &&
  a.y + a.h <= outer.y + outer.h;
const hit = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const png = { sprite: null, hasImage: true, imageVersion: 1 };
const deskRow = (): LayoutItem => {
  const lib = libraryItem("desk.single")!;
  return {
    builtinKey: "desk.single",
    name: lib.name,
    group: lib.group,
    w: lib.w,
    h: lib.h,
    kind: lib.kind,
    directional: lib.directional,
    fixedSize: lib.fixedSize,
    art: { n: png, e: png, s: png, w: png },
  };
};

type Case = {
  desk: "desk.single" | "desk.pair" | "custom";
  dir: Direction;
  count: number;
  /** Every device is a catalog type with an uploaded image (BUG-017); the image ops are returned as `imgs`. */
  images?: boolean;
  /** Which of SET to place (default: the first `count`). */
  only?: number[];
};

const SLOT_OF: Record<string, DeviceKind> = {
  Monitor: "monitor",
  Laptop: "laptop",
  PC: "pc",
  "IP phone": "phone",
  Printer: "other",
};

function drawCase(c: Case) {
  const sprite = c.desk === "custom" ? "desk.single" : c.desk;
  const seat: Placement & { code: string } = {
    id: "s1",
    sprite,
    x: SEAT.x,
    y: SEAT.y,
    rotation: ROTATION[c.dir],
    code: "A1",
  };
  const layout: RoomLayout = { w: 10, h: 9, floors: [], seats: [seat], fixtures: [] };
  const picked = c.only ? c.only.map((i) => SET[i]) : SET.slice(0, c.count);
  const devices: Record<string, SeatDevice[]> = {
    s1: picked.map((type, i) => ({
      type,
      ...(c.images
        ? {
            deviceType: {
              id: `img-${SLOT_OF[type]}-${i}`,
              slot: SLOT_OF[type],
              hasImage: true,
              imageVersion: 1,
              sprite: null,
            },
          }
        : {}),
    })),
  };
  const long = c.dir === "s" || c.dir === "n";
  const art =
    c.desk === "custom"
      ? { items: [deskRow()], image: () => (long ? { w: 64, h: 48 } : { w: 32, h: 80 }) }
      : undefined;
  const list = buildDrawList(layout, {}, manifest, devices, c.images ? () => true : undefined, art);
  const ops = list.ops;
  const devs: { key: string; box: Box }[] = [];
  const imgs: { kind: DeviceKind; box: Box }[] = [];
  for (const o of ops) {
    if (o.type === "image" && o.src.startsWith("img-")) {
      imgs.push({
        kind: o.src.split("-")[1] as DeviceKind,
        box: { x: o.x, y: o.y, w: o.w, h: o.h },
      });
    }
    if (o.type === "frame" && o.key.startsWith("device.")) {
      devs.push({ key: o.key, box: { x: o.x, y: o.y, w: o.w, h: o.h } });
    }
  }
  // The desk's drawn rect and tabletop (declared in the registry when the desk has one).
  let drawn: Box | undefined;
  let top: Box | undefined;
  let declared = false;
  for (const o of ops) {
    if (o.type === "frame" && o.key.startsWith("desk.")) {
      drawn = { x: o.x, y: o.y, w: o.w, h: o.h };
      const t = (REGISTRY[o.key] as { top?: [number, number, number, number] }).top;
      if (t) {
        const [ax, ay] = manifest.frames[o.key].anchor;
        top = { x: o.x - ax + t[0], y: o.y - ay + t[1], w: t[2], h: t[3] };
        declared = true;
      }
    } else if (o.type === "image" && o.src.startsWith("item:desk.single")) {
      drawn = { x: o.x, y: o.y, w: o.w, h: o.h };
    }
  }
  const chairOp = ops.find((o) => o.type === "frame" && o.key.startsWith("chair"));
  const chair: Box | undefined = chairOp
    ? { x: chairOp.x, y: chairOp.y, w: chairOp.w, h: chairOp.h }
    : undefined;
  return { devs, imgs, drawn: drawn!, top: top ?? drawn!, declared, chair };
}

/** Six-device cases that cannot all fit between the back edge limit (ALLOW_UP) and the tabletop: the laptop of an s desk with two monitors stacks per D62 A3 (desk.single and the custom image desk; desk.pair is wide enough). */
const LAPTOP_STACKS = (desk: string, dir: Direction, count: number) =>
  dir === "s" && desk !== "desk.pair" && count >= 3;

/** The oracle (BUG-017): the square box of an uploaded image per slot kind, in px (D68: never above the 24 px minimum upload). */
const IMAGE_BOX_ORACLE: Record<DeviceKind, number> = {
  monitor: 24,
  laptop: 20,
  pc: 16,
  phone: 12,
  other: 14,
};

describe("BUG-017 regression: an uploaded image is drawn in its kind's box and stays on the tabletop", () => {
  const cases: { label: string; only: number[] }[] = [
    { label: "monitor", only: [0] },
    { label: "laptop", only: [2] },
    { label: "pc", only: [3] },
    { label: "phone", only: [4] },
    { label: "other", only: [5] },
    { label: "all six", only: [0, 1, 2, 3, 4, 5] },
  ];
  for (const desk of ["desk.single", "desk.pair", "custom"] as const) {
    for (const dir of DIRS) {
      for (const k of cases) {
        it(`${desk} ${dir}, ${k.label}`, () => {
          const { imgs, drawn, top, chair } = drawCase({
            desk,
            dir,
            count: k.only.length,
            only: k.only,
            images: true,
          });
          expect(imgs).toHaveLength(k.only.length);
          for (const i of imgs) {
            expect(i.box.w, `${i.kind} is square`).toBe(i.box.h);
            expect(i.box.w, `${i.kind} within its box`).toBeLessThanOrEqual(
              IMAGE_BOX_ORACLE[i.kind],
            );
          }
          const six = k.only.length === 6;
          const onDesk = imgs.filter(
            (i) => i.kind !== "pc" && !(six && LAPTOP_STACKS(desk, dir, 6) && i.kind === "laptop"),
          );
          for (const i of onDesk) {
            expect(inside(strip(i.box), top), `${i.kind} image leaves the tabletop`).toBe(true);
          }
          for (let a = 0; a < onDesk.length; a++) {
            for (let b = a + 1; b < onDesk.length; b++) {
              expect(
                hit(strip(onDesk[a].box), strip(onDesk[b].box)),
                `${onDesk[a].kind} overlaps ${onDesk[b].kind}`,
              ).toBe(false);
            }
          }
          for (const pc of imgs.filter((i) => i.kind === "pc")) {
            const b = pc.box;
            const ox = Math.max(0, Math.min(b.x + b.w, drawn.x + drawn.w) - Math.max(b.x, drawn.x));
            const oy = Math.max(0, Math.min(b.y + b.h, drawn.y + drawn.h) - Math.max(b.y, drawn.y));
            expect(ox * oy, "PC image at least half outside the drawn desk").toBeLessThanOrEqual(
              (b.w * b.h) / 2,
            );
            if (chair) expect(hit(b, chair), "PC image overlaps the chair").toBe(false);
          }
        });
      }
    }
  }
});

describe("BUG-016 regression: devices stay on the tabletop and do not overlap", () => {
  for (const desk of ["desk.single", "desk.pair", "custom"] as const) {
    for (const dir of DIRS) {
      for (let count = 1; count <= SET.length; count++) {
        it(`${desk} ${dir}, ${count} device(s)`, () => {
          const { devs, drawn, top } = drawCase({ desk, dir, count });
          expect(devs).toHaveLength(count);
          const onDesk = devs.filter(
            (d) =>
              d.key !== "device.pc" &&
              !(LAPTOP_STACKS(desk, dir, count) && d.key.startsWith("device.laptop")),
          );
          for (const d of onDesk) {
            expect(inside(strip(d.box), top), `${d.key} leaves the tabletop`).toBe(true);
          }
          for (let i = 0; i < onDesk.length; i++) {
            for (let j = i + 1; j < onDesk.length; j++) {
              expect(
                hit(strip(onDesk[i].box), strip(onDesk[j].box)),
                `${onDesk[i].key} overlaps ${onDesk[j].key}`,
              ).toBe(false);
            }
          }
          for (const pc of devs.filter((d) => d.key === "device.pc")) {
            const b = pc.box;
            const ox = Math.max(0, Math.min(b.x + b.w, drawn.x + drawn.w) - Math.max(b.x, drawn.x));
            const oy = Math.max(0, Math.min(b.y + b.h, drawn.y + drawn.h) - Math.max(b.y, drawn.y));
            expect(ox * oy, "PC at least half outside the drawn desk").toBeLessThanOrEqual(
              (b.w * b.h) / 2,
            );
          }
        });
      }
    }
  }
});

describe("BUG-016 attempt 3: a PC never covers the chair or the person", () => {
  for (const desk of ["desk.single", "desk.pair"] as const) {
    for (const dir of DIRS) {
      it(`${desk} ${dir}: the PC box overlaps neither the chair nor the spot tile`, () => {
        const { devs, chair } = drawCase({ desk, dir, count: SET.length });
        expect(chair).toBeDefined();
        const pc = devs.find((d) => d.key === "device.pc")!.box;
        expect(hit(pc, chair!), "PC overlaps the chair").toBe(false);
        // The spot tile: the tile under the chair's feet (centre column, bottom row).
        const tx = Math.floor((chair!.x + chair!.w / 2) / 32) * 32;
        const ty = Math.floor((chair!.y + chair!.h - 1) / 32) * 32;
        expect(hit(pc, { x: tx, y: ty, w: 32, h: 32 }), "PC overlaps the spot tile").toBe(false);
      });
    }
  }
});

// Pure layout: the geometry as the call site builds it.
type DeskKind = Case["desk"];
const deskGeo = (desk: DeskKind, dir: Direction) => {
  const long = dir === "s" || dir === "n";
  const origin = { x: SEAT.x * 32, y: SEAT.y * 32 };
  const footprint: [number, number] = desk === "desk.pair" ? [2, 2] : long ? [2, 1] : [1, 2];
  let drawn: Box;
  let declared: [number, number, number, number] | undefined;
  if (desk === "custom") {
    const [w, h] = long ? [64, 48] : [32, 80];
    drawn = { x: origin.x, y: origin.y + footprint[1] * 32 - h, w, h };
  } else {
    const key = `${desk}.${dir}`;
    const f = manifest.frames[key];
    drawn = { x: origin.x + f.anchor[0], y: origin.y + f.anchor[1], w: f.w, h: f.h };
    declared = REGISTRY[key].top;
  }
  const top = deskTop(drawn, declared, origin);
  return {
    footprint,
    top,
    under: underRect(drawn, dir),
    desk: drawn,
    avoid: [],
    frame: (k: string) => manifest.frames[k],
  };
};
const rd = (kind: DeviceKind, art: ResolvedDevice["art"] = { type: "sprite" }): ResolvedDevice => ({
  kind,
  art,
});
const MIXED: ResolvedDevice[] = [
  rd("monitor"),
  rd("monitor"),
  rd("laptop"),
  rd("pc"),
  rd("phone"),
  rd("other"),
];
const run = (desk: DeskKind, dir: Direction, list: readonly (string | ResolvedDevice)[]) => {
  const geo = deskGeo(desk, dir);
  return { geo, out: placeDevices(SEAT, geo.footprint, dir, list, geo) };
};
/** The drawn box of a placement (images: the box of the kind, from the placement's own `image` field). */
const boxOf = (p: DevicePlacement): Box => {
  const f = manifest.frames[p.key];
  const x = p.x * 32 + f.anchor[0] + p.offset[0];
  const y = p.y * 32 + f.anchor[1] + p.offset[1];
  return p.image
    ? { x: x + p.image.dx, y: y + p.image.dy, w: p.image.size, h: p.image.size }
    : { x, y, w: f.w, h: f.h };
};
const stripOf = (p: DevicePlacement): Box => strip(boxOf(p));
const DESKS: DeskKind[] = ["desk.single", "desk.pair", "custom"];

describe("pure layout", () => {
  it("every case fits inside the tabletop and does not overlap; only the named cases stack", () => {
    const image = rd("phone", { type: "image", typeId: "t", version: 1 });
    const placeholder = rd("other", { type: "placeholder" });
    for (const desk of DESKS) {
      for (const dir of DIRS) {
        const lists = [
          [],
          [placeholder],
          [image],
          [rd("monitor"), image, placeholder],
          ...[1, 2, 3, 4, 5, 6].map((n) => MIXED.slice(0, n)),
        ];
        for (const list of lists) {
          const { geo, out } = run(desk, dir, list);
          const label = `${desk} ${dir} ${list.length}`;
          expect(out, label).toHaveLength(list.length);
          const strips = out.filter((p) => !p.under).map(stripOf);
          const apart = out.filter((p) => !p.under && !p.stacked).map(stripOf);
          for (const s of strips) expect(inside(s, geo.top), label).toBe(true);
          for (const p of out.filter((q) => q.under)) {
            expect(inside(stripOf(p), geo.under), label).toBe(true);
          }
          apart.forEach((a, i) => {
            for (const b of apart.slice(i + 1)) expect(hit(a, b), label).toBe(false);
          });
          const stacks = LAPTOP_STACKS(desk, dir, list.length) && list === lists[list.length + 3];
          const stacked = out.filter((p) => p.stacked).map((p) => p.kind);
          expect(stacked, label).toEqual(stacks ? ["laptop"] : []);
          expect(deviceOverflow(list.length, out), label).toBe(stacks ? 1 : 0);
        }
      }
    }
  });

  it("no room left: extra devices stack per D62 A3 inside the tabletop; overflow counts stacked and dropped", () => {
    // 6 monitors on desk.single.e: at most 4 drawn, the cap's 2 are dropped.
    const six = run("desk.single", "e", Array(6).fill(rd("monitor")));
    expect(six.out).toHaveLength(MAX_PER_KIND);
    expect(deviceOverflow(6, six.out)).toBe(2 + six.out.filter((p) => p.stacked).length);

    // 8 mixed devices on a tiny default tabletop (a 40 x 44 image): the rest stacks.
    const tiny = {
      footprint: [1, 1] as [number, number],
      desk: { x: SEAT.x * 32, y: SEAT.y * 32, w: 40, h: 44 },
      frame: (k: string) => manifest.frames[k],
    };
    const top = defaultDeskTop(tiny.desk);
    const geo = { ...tiny, avoid: [], top, under: underRect(tiny.desk, "s") };
    const kinds: DeviceKind[] = [
      "monitor",
      "monitor",
      "laptop",
      "phone",
      "other",
      "other",
      "pc",
      "pc",
    ];
    const out = placeDevices(
      SEAT,
      geo.footprint,
      "s",
      kinds.map((k) => rd(k)),
      geo,
    );
    expect(out).toHaveLength(8);
    const stacked = out.filter((p) => p.stacked);
    expect(stacked.length).toBeGreaterThan(0);
    expect(deviceOverflow(8, out)).toBe(stacked.length);
    for (const p of out) {
      const s = stripOf(p);
      expect(inside(s, p.under ? geo.under : geo.top), p.key).toBe(true);
    }
    // A stacked device sits k steps from the last device of its kind that got room (clamped).
    const monitors = out.filter((p) => p.kind === "monitor");
    expect(monitors.map((p) => p.stacked)).toEqual([false, true]);
    const base = stripOf(monitors[0]);
    const at = stripOf(monitors[1]);
    expect(at.x).toBe(Math.min(base.x + STACK[0], geo.top.x + geo.top.w - base.w));
    expect(at.y).toBe(Math.max(base.y + STACK[1], geo.top.y));
  });

  it("monitors behind laptop and phone; PC under; monitor 1 on the occupant's right", () => {
    const back: Record<Direction, [number, number]> = {
      s: [0, -1],
      n: [0, 1],
      e: [-1, 0],
      w: [1, 0],
    };
    const right: Record<Direction, [number, number]> = {
      s: [1, 0],
      n: [-1, 0],
      e: [0, -1],
      w: [0, 1],
    };
    const along = (v: [number, number], p: DevicePlacement) => {
      const s = stripOf(p);
      return (s.x + s.w / 2) * v[0] + (s.y + s.h / 2) * v[1];
    };
    for (const desk of ["desk.single", "desk.pair"] as const) {
      for (const dir of DIRS) {
        const { geo, out } = run(desk, dir, MIXED);
        const monitors = out.filter((p) => p.kind === "monitor");
        // On desk.single.s the ALLOW_UP bound pulls the monitors to the front of the tabletop (their base strips sit at its
        // front edge), so a phone fits behind them: that case is exempt from the ordering.
        const exempt = desk === "desk.single" && dir === "s";
        const near = out.filter(
          (p) => (p.kind === "laptop" || p.kind === "phone") && !p.stacked && !exempt,
        );
        for (const m of monitors) {
          for (const n of near) {
            expect(along(back[dir], m), `${desk} ${dir} ${n.kind}`).toBeGreaterThan(
              along(back[dir], n),
            );
          }
        }
        expect(along(right[dir], monitors[0]), `${desk} ${dir}`).toBeGreaterThan(
          along(right[dir], monitors[1]),
        );
        const pc = out.find((p) => p.kind === "pc")!;
        expect(pc.under).toBe(true);
        expect(inside(stripOf(pc), geo.under), `${desk} ${dir}`).toBe(true);
      }
    }
  });

  it("no device box rises more than ALLOW_UP above the desk's drawn top (PC excepted: it stands outside the desk)", () => {
    for (const desk of DESKS) {
      for (const dir of DIRS) {
        for (const n of [1, 2, 3, 4, 5, 6]) {
          const { geo, out } = run(desk, dir, MIXED.slice(0, n));
          for (const p of out.filter((q) => q.kind !== "pc")) {
            expect(boxOf(p).y, `${desk} ${dir} ${n} ${p.key}`).toBeGreaterThanOrEqual(
              geo.desk.y - ALLOW_UP,
            );
          }
        }
      }
    }
  });

  it("a PC stays visible: at least half of its box lies outside the drawn desk", () => {
    for (const desk of ["desk.single", "desk.pair", "custom"] as const) {
      for (const dir of DIRS) {
        const { geo, out } = run(desk, dir, [rd("pc")]);
        const b = boxOf(out[0]);
        const ox = Math.max(
          0,
          Math.min(b.x + b.w, geo.desk.x + geo.desk.w) - Math.max(b.x, geo.desk.x),
        );
        const oy = Math.max(
          0,
          Math.min(b.y + b.h, geo.desk.y + geo.desk.h) - Math.max(b.y, geo.desk.y),
        );
        expect(ox * oy, `${desk} ${dir}`).toBeLessThanOrEqual((b.w * b.h) / 2);
      }
    }
  });

  it("a PC falls back to the band below the desk when its occupant-side band is taken", () => {
    for (const desk of ["desk.single", "desk.pair", "custom"] as const) {
      for (const dir of ["n", "e", "w"] as const) {
        const geo = deskGeo(desk, dir);
        const free = placeDevices(SEAT, geo.footprint, dir, [rd("pc")], geo);
        const blocked = { ...geo, avoid: [geo.under] };
        const out = placeDevices(SEAT, geo.footprint, dir, [rd("pc")], blocked);
        expect(out[0].stacked, `${desk} ${dir}`).toBe(false);
        const b = boxOf(out[0]);
        expect(hit(b, geo.under), `${desk} ${dir}: clear of the blocked band`).toBe(false);
        expect(stripOf(out[0]).y, `${desk} ${dir}: below the desk`).toBeGreaterThanOrEqual(
          geo.desk.y + geo.desk.h,
        );
        expect(out[0].offset).not.toEqual(free[0].offset);
      }
    }
  });

  it("is deterministic: the same input gives the same placements", () => {
    for (const desk of DESKS) {
      for (const dir of DIRS) {
        expect(run(desk, dir, MIXED).out).toEqual(run(desk, dir, MIXED).out);
      }
    }
  });
});

describe("defaultDeskTop", () => {
  it("is inside the drawn box, the front band removed, close to the declared top of desk.single.s", () => {
    const f = manifest.frames["desk.single.s"];
    const origin = { x: 96, y: 96 };
    const drawn: Box = { x: origin.x + f.anchor[0], y: origin.y + f.anchor[1], w: f.w, h: f.h };
    const dflt = defaultDeskTop(drawn);
    const declared = deskTop(drawn, REGISTRY["desk.single.s"].top, origin);
    expect(inside(dflt, drawn)).toBe(true);
    expect(dflt.y + dflt.h).toBeLessThan(drawn.y + drawn.h - 10);
    for (const edge of [
      [dflt.x, declared.x],
      [dflt.y, declared.y],
      [dflt.x + dflt.w, declared.x + declared.w],
      [dflt.y + dflt.h, declared.y + declared.h],
    ]) {
      expect(Math.abs(edge[0] - edge[1])).toBeLessThanOrEqual(4);
    }
  });

  it("degenerate small boxes still give a non-empty rect inside the box", () => {
    for (const [w, h] of [
      [1, 1],
      [3, 5],
      [32, 8],
      [8, 32],
    ]) {
      const drawn = { x: 10, y: 20, w, h };
      const t = defaultDeskTop(drawn);
      expect(t.w).toBeGreaterThan(0);
      expect(t.h).toBeGreaterThan(0);
      expect(inside(t, drawn), `${w}x${h}`).toBe(true);
      const u = underRect(drawn, "s");
      expect(u.w).toBeGreaterThan(0);
      expect(u.h).toBeGreaterThan(0);
      expect(baseStrip({ x: 0, y: 0, w, h }).h).toBeLessThanOrEqual(10);
    }
  });
});
