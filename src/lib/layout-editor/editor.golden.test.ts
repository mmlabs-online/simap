import { describe, expect, it } from "vitest";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { RoomLayout, Rotation } from "@/lib/sprites/layout";
import { PLACEABLE_ENTRIES } from "@/lib/sprites/registry";
import { currentFloor, draftFromLayout } from "./draft";
import { editor, type Mode, type Rows } from "./editor.golden-harness";
import type { Gesture } from "./pointer-gesture";
import type { Tool } from "./place-tool";
import { STANDARD_REF } from "./seat-sets";
import type { Draft, EditorItem, OpResult } from "./types";

/**
 * Golden snapshot of the layout editor operations over the real library (SIM-140.2). Written on the code before
 * the catalog-spec refactor; the refactor must not change it.
 */

const LIB: Rows = LIBRARY_ITEMS.map(({ builtinKey, w, h }) => ({ builtinKey, w, h }));
const RESIZED: Rows = [
  { builtinKey: "prop.mug", w: 3, h: 1 },
  { builtinKey: "screen.projector", w: 3, h: 1 },
  { builtinKey: "bin.trash", w: 2, h: 1 },
];
const MODES: [string, Mode][] = [
  ["registry", "registry"],
  ["catalog(LIB)", { catalog: LIB }],
];
const W = 10;
const H = 8;

const empty = (w = W, h = H): Draft =>
  draftFromLayout({ w, h, floors: [], seats: [], fixtures: [] }, []);

const BASES = (() => {
  const bases = new Set<string>();
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    bases.add(entry.dir !== null ? key.slice(0, -2) : key);
  }
  return [...bases];
})();

const res = (r: OpResult): string => (r.ok ? "ok" : r.code);
const itemStr = (i: EditorItem) => `${i.key}:${i.sprite}@${i.x},${i.y}r${i.rotation}`;
const draftStr = (d: Draft) =>
  `${d.w}x${d.h} floors=[${d.floors.map((z) => `${z.sprite}@${z.x},${z.y}+${z.w}x${z.h}`).join(" ")}] items=[${d.items.map(itemStr).join(" ")}] tray=[${d.tray.map((t) => t.id).join(" ")}]`;
const boxStr = (b: { x: number; y: number; w: number; h: number }) => `${b.x},${b.y},${b.w}x${b.h}`;

const refOf = (mode: "desk_chair" | "desk" | "chair", setId: string): SeatShapeRef =>
  mode === "desk_chair"
    ? { mode, deskKey: "desk.single", chairKey: "chair.office", setId }
    : mode === "desk"
      ? { mode, deskKey: "desk.single", chairKey: null, setId }
      : { mode, deskKey: null, chairKey: "chair.office", setId };

describe("editor golden", () => {
  it("G1 tryPlace and placementPreview", () => {
    const lines: string[] = [];
    const spots: [number, number][] = [
      [0, 0],
      [5, 3],
      [W - 1, H - 1],
    ];
    for (const [mn, mode] of MODES) {
      const ed = editor(mode);
      for (const key of BASES) {
        for (const [x, y] of spots) {
          const tool: Tool = { kind: "fixture", sprite: key };
          const r = ed.tryPlace(empty(), tool, x, y);
          const p = ed.placementPreview(empty(), tool, { x, y });
          lines.push(
            `${mn} ${key}@${x},${y} ${r.ok ? `ok ${r.key} ${draftStr(r.draft)}` : r.code} preview=${p ? `${boxStr(p)} ${p.ok}` : "null"}`,
          );
        }
      }
      for (const set of [
        STANDARD_REF,
        refOf("desk", "s1"),
        refOf("chair", "s2"),
        refOf("desk_chair", "s3"),
      ]) {
        for (const [x, y] of spots) {
          const tool: Tool = { kind: "desk", set };
          const r = ed.tryPlace(empty(), tool, x, y);
          const p = ed.placementPreview(empty(), tool, { x, y });
          lines.push(
            `${mn} desk:${set.mode}@${x},${y} ${r.ok ? `ok ${r.key} ${draftStr(r.draft)}` : r.code} preview=${p ? `${boxStr(p)} ${p.ok}` : "null"}`,
          );
        }
      }
      lines.push(`${mn} no tool ${ed.placementPreview(empty(), null, { x: 1, y: 1 })}`);
    }
    expect(lines).toMatchSnapshot();
  });

  it("G2 rotate four turns", () => {
    const lines: string[] = [];
    const modes: [string, Mode][] = [...MODES, ["catalog(RESIZED)", { catalog: RESIZED }]];
    for (const [mn, mode] of modes) {
      const ed = editor(mode);
      for (const key of BASES) {
        const placed = ed.tryPlace(empty(), { kind: "fixture", sprite: key }, 4, 3);
        if (!placed.ok) continue;
        let draft = placed.draft;
        const k = placed.key;
        const snap = (tag: string) => {
          const item = draft.items.find((i) => i.key === k)!;
          const box = ed.footprintBox(item);
          const far = { x: box.x + box.w - 1, y: box.y + box.h - 1 };
          lines.push(
            `${mn} ${key} ${tag} ${itemStr(item)} box=${boxStr(box)} cells=${ed
              .footprintCells(item)
              .map((c) => `${c.x},${c.y}`)
              .join(
                ";",
              )} far=${ed.itemAt(draft, far.x, far.y)?.key ?? "-"} swap=${ed.itemAt(draft, box.x + box.h, box.y)?.key ?? "-"} rect=${ed
              .itemsInRect(draft, { x: box.x, y: box.y }, far)
              .map((i) => i.key)
              .join(",")}`,
          );
        };
        snap("t0");
        for (let n = 1; n <= 4; n++) {
          const r = ed.rotateItems(draft, [k]);
          lines.push(`${mn} ${key} turn${n} ${res(r)}`);
          if (r.ok) draft = r.draft;
          snap(`t${n}`);
        }
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("G3 floors and room", () => {
    const lines: string[] = [];
    const floors = LIBRARY_ITEMS.filter((i) => i.kind === "floor").map((i) => i.builtinKey);
    const base = draftFromLayout(
      {
        w: W,
        h: H,
        floors: [{ sprite: "floor.wood", x: 0, y: 0, w: W, h: H }],
        seats: [],
        fixtures: [{ id: "f", sprite: "plant.large", x: 8, y: 6, rotation: 0 }],
      },
      [],
    );
    for (const [mn, mode] of MODES) {
      const ed = editor(mode);
      for (const key of [...floors, ...BASES, "nope"]) {
        const r = ed.setFloor(base, key);
        lines.push(
          `${mn} setFloor ${key} ${res(r)}${r.ok ? ` ${JSON.stringify(currentFloor(r.draft))}` : ""}`,
        );
      }
      for (const [w, h] of [
        [W, H],
        [6, 4],
        [9, 7],
        [3, 3],
        [1, 1],
        [20, 12],
        [64, 64],
        [65, 3],
        [0, 3],
        [2.5, 3],
      ]) {
        const r = ed.resizeRoom(base, w, h);
        lines.push(`${mn} resize ${w}x${h} ${res(r)} ${r.ok ? draftStr(r.draft) : ""}`);
      }
    }
    lines.push(`none ${JSON.stringify(currentFloor(empty()))}`);
    const two = {
      ...base,
      floors: [...base.floors, { sprite: "floor.carpet", x: 0, y: 0, w: 2, h: 2 }],
    };
    lines.push(`mixed ${JSON.stringify(currentFloor(two))}`);
    expect(lines).toMatchSnapshot();
  });

  const DEMO: RoomLayout = {
    w: 12,
    h: 8,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 }],
    seats: [
      { id: "a1", code: "A1", sprite: "desk.single", x: 1, y: 1, rotation: 0 },
      { id: "a2", code: "A2", sprite: "desk.single", x: 4, y: 1, rotation: 0 },
      { id: "b1", code: "B1", sprite: "desk.single", x: 1, y: 5, rotation: 180 },
      { id: "b2", code: "B2", sprite: "desk.single", x: 6, y: 4, rotation: 90 },
    ],
    fixtures: [
      { id: "p1", sprite: "plant.large", x: 0, y: 0, rotation: 0 },
      { id: "m1", sprite: "prop.mug", x: 3, y: 6, rotation: 0 },
      { id: "c1", sprite: "cabinet.filing", x: 9, y: 2, rotation: 90 },
    ],
  };

  it("G4 move, drag and marquee", () => {
    const lines: string[] = [];
    const demo = draftFromLayout(DEMO, [{ id: "t1", code: "T1" }]);
    const door = LIBRARY_ITEMS.find((i) => i.group === "door")!.builtinKey;
    const withDoor = draftFromLayout(
      { ...DEMO, fixtures: [...DEMO.fixtures, { id: "d", sprite: door, x: 5, y: 7, rotation: 0 }] },
      [],
    );
    const onDesk = draftFromLayout(
      {
        ...DEMO,
        fixtures: [...DEMO.fixtures, { id: "x", sprite: "prop.mug", x: 1, y: 1, rotation: 0 }],
      },
      [],
    );
    const keys = demo.items.map((i) => i.key);
    const drag = (cell: Point, ks: string[]): Gesture => ({
      kind: "drag",
      id: 1,
      cell0: { x: 2, y: 2 },
      cell,
      keys: ks,
    });
    type Point = { x: number; y: number };
    const deltas: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [-5, 0],
      [20, 0],
      [0, 0],
    ];
    for (const [mn, mode] of MODES) {
      const ed = editor(mode);
      for (const [dx, dy] of deltas) {
        for (const ks of [keys, [keys[0]], [keys[4]], [keys[6]], ["nope"]]) {
          const r = ed.moveItems(demo, ks, dx, dy);
          lines.push(
            `${mn} move ${ks.join(",")} ${dx},${dy} ${res(r)} ${r.ok ? draftStr(r.draft) : ""}`,
          );
          const p = ed.dragPreview(demo, drag({ x: 2 + dx, y: 2 + dy }, ks));
          lines.push(
            `${mn} drag ${ks.join(",")} ${dx},${dy} ${p ? `${p.ok} ${p.boxes.map(boxStr).join(" ")}` : "null"}`,
          );
        }
      }
      const rects: [Point, Point][] = [
        [
          { x: 0, y: 0 },
          { x: 2, y: 2 },
        ],
        [
          { x: 9, y: 3 },
          { x: 9, y: 3 },
        ],
        [
          { x: 11, y: 7 },
          { x: 0, y: 0 },
        ],
        [
          { x: 5, y: 5 },
          { x: 7, y: 6 },
        ],
      ];
      for (const [a, b] of rects) {
        const g: Gesture = { kind: "marquee", id: 1, cell0: a, cell: b, additive: false };
        lines.push(
          `${mn} marquee ${a.x},${a.y}-${b.x},${b.y} ${ed.marqueeKeys(demo, g).join(",")}`,
        );
      }
      lines.push(`${mn} marquee idle ${ed.marqueeKeys(demo, { kind: "idle" }).join(",")}`);
      const w = ed.withoutDeskFixtures(onDesk);
      lines.push(`${mn} withoutDeskFixtures ${w.dropped} ${draftStr(w.draft)}`);
      lines.push(`${mn} withoutDeskFixtures none ${ed.withoutDeskFixtures(demo).dropped}`);
      for (const [dn, d] of [
        ["demo", demo],
        ["door", withDoor],
        ["empty", empty()],
      ] as const) {
        lines.push(`${mn} warnings ${dn} ${JSON.stringify(ed.draftWarnings(d))}`);
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("G5 switch set and save check", async () => {
    const lines: string[] = [];
    const sets: [string, SeatShapeRef][] = [
      ["standard", STANDARD_REF],
      ["desk", refOf("desk", "s1")],
      ["chair", refOf("chair", "s2")],
    ];
    const rots: Rotation[] = [0, 90, 180, 270];
    for (const [mn, mode] of MODES) {
      const ed = editor(mode);
      for (const [from, fromRef] of sets) {
        for (const r of rots) {
          const sprite = fromRef.mode === "chair" ? "chair.office" : "desk.single";
          const one = draftFromLayout(
            {
              w: W,
              h: H,
              floors: [],
              seats: [{ id: "s", code: "S", sprite, x: 4, y: 3, rotation: r }],
              fixtures: [],
            },
            [],
            { s: fromRef },
          );
          for (const [to, toRef] of sets) {
            const out = ed.switchSeatSet(one, "s:s", toRef);
            lines.push(
              `${mn} ${from}->${to} r${r} ${res(out)} ${out.ok ? draftStr(out.draft) : ""}`,
            );
          }
        }
      }
      const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
      const asUuids = (l: RoomLayout): RoomLayout => ({
        ...l,
        seats: l.seats.map((s, n) => ({ ...s, id: uuid(n + 1) })),
      });
      const valid = draftFromLayout(asUuids(DEMO), []);
      const overlap = draftFromLayout(
        asUuids({
          ...DEMO,
          fixtures: [
            { id: "c", sprite: "cabinet.filing", x: 1, y: 1, rotation: 0 },
            ...DEMO.fixtures,
          ],
        }),
        [],
      );
      lines.push(`${mn} save valid ${await ed.save(valid)}`);
      lines.push(`${mn} save overlap ${await ed.save(overlap)}`);
      lines.push(`${mn} save empty ${await ed.save(empty())}`);
    }
    expect(lines).toMatchSnapshot();
  });
});
