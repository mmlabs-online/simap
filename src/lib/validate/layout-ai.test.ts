import { describe, expect, it } from "vitest";
import { buildBrief } from "@/lib/layout-ai/brief";
import { roomFrame } from "@/lib/layout-ai/frame";
import { CATALOG, SEAT_SETS, row } from "@/lib/layout-ai/test-catalog";
import { PLAN_LIMITS } from "@/lib/layout-ai/schema";
import { parseNewRoomSuggestion, parsePlan, parseSizeSuggestion } from "./layout-ai";

const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
const frame = roomFrame(12, 10, true); // interior x1 y2 w10 h7
const base = () => ({
  summary: "A small office",
  walls: { perimeter: true },
  doors: [{ id: "d1", wall: "s", offset: 5, item: "door" }],
  windows: [{ id: "w1", wall: "n", offset: 3, item: "window.double" }],
  floorZones: [{ id: "f1", item: "floor.wood", x: 1, y: 2, w: 10, h: 7 }],
  deskGroups: [
    { id: "g1", seatSet: "Standard", x: 2, y: 3, rows: 2, cols: 3, facing: "s", aisle: 1 },
  ],
  furniture: [{ id: "t1", item: "table.coffee", x: 6, y: 6, facing: "s" }],
  decor: [{ id: "p1", item: "plant.cactus", x: 9, y: 7, facing: "s" }],
});
const parse = (raw: unknown, f = frame) => parsePlan(raw, brief, f);
const issues = (raw: unknown, f = frame) => {
  const r = parse(raw, f);
  if (!r.ok) throw new Error(r.field);
  return r.issues.map((i) => `${i.ref}:${i.code}`);
};
const withArr = (name: string, entries: unknown[]) => ({ ...base(), [name]: entries });
const only = (name: string, entries: unknown[]) => ({
  ...base(),
  doors: [],
  windows: [],
  floorZones: [],
  deskGroups: [],
  furniture: [],
  decor: [],
  [name]: entries,
});

describe("parsePlan", () => {
  it("valid plan parses with no issues", () => {
    const r = parse(base());
    expect(r).toEqual({ ok: true, plan: base(), issues: [] });
  });

  it("bad_output for non-object, null, array, missing or non-array field", () => {
    for (const raw of [1, null, [], "x"])
      expect(parse(raw)).toMatchObject({ ok: false, code: "bad_output" });
    expect(parse({ ...base(), summary: 3 })).toMatchObject({ ok: false, field: "summary" });
    expect(parse({ ...base(), walls: null })).toMatchObject({ ok: false, field: "walls" });
    const { decor: _d, ...missing } = base();
    expect(parse(missing)).toMatchObject({ ok: false, field: "decor" });
    expect(parse({ ...base(), doors: {} })).toMatchObject({ ok: false, field: "doors" });
  });

  it("a bad entry is an issue, not bad_output; other entries kept", () => {
    const r = parse(
      withArr("furniture", [
        5,
        { id: "ok", item: "table.coffee", x: 2, y: 5, facing: "s" },
        { id: "bad", item: "table.coffee", x: "2" },
      ]),
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.plan.furniture.map((f) => f.id)).toEqual(["ok"]);
    expect(r.issues.map((i) => `${i.ref}:${i.code}`)).toEqual([
      "furniture[0]:bad_field",
      "furniture[2]:bad_field",
    ]);
  });

  it("not_in_palette for unknown and hidden keys; wrong_kind for a floor key in furniture", () => {
    const f = (id: string, item: string) => ({ id, item, x: 3, y: 5, facing: "s" });
    expect(
      issues(
        withArr("furniture", [
          f("a", "nope"),
          f("b", "sofa"),
          f("c", "wall.base"),
          f("d", "floor.wood"),
          f("e", "desk.single"),
        ]),
      ),
    ).toEqual([
      "a:not_in_palette",
      "b:not_in_palette",
      "c:not_in_palette",
      "d:wrong_kind",
      "e:not_in_palette",
    ]);
    expect(
      issues(withArr("floorZones", [{ id: "z", item: "floor.sand", x: 1, y: 2, w: 1, h: 1 }])),
    ).toEqual(["z:not_in_palette"]);
    expect(
      issues(withArr("doors", [{ id: "z", wall: "s", offset: 3, item: "window.single" }])),
    ).toEqual(["z:wrong_kind"]);
  });

  it("unknown_seat_set for hidden/unknown; empty name → default set; case/space-insensitive match", () => {
    const g = (id: string, seatSet: string) => ({
      id,
      seatSet,
      x: 2,
      y: 3,
      rows: 1,
      cols: 1,
      facing: "n",
      aisle: 1,
    });
    const r = parse(
      withArr("deskGroups", [
        g("a", "Retired"),
        g("b", "Nope"),
        g("c", ""),
        g("d", "  bench "),
        g("e", "STANDARD"),
      ]),
    );
    if (!r.ok) throw new Error();
    expect(r.issues.map((i) => `${i.ref}:${i.code}`)).toEqual([
      "a:unknown_seat_set",
      "b:unknown_seat_set",
    ]);
    expect(r.plan.deskGroups.map((x) => x.seatSet)).toEqual(["Standard", "Bench", "Standard"]);
  });

  it("accepts custom.<n> row shown in palette", () => {
    const r = parse({
      ...base(),
      floorZones: [{ id: "f", item: "custom.2", x: 1, y: 2, w: 2, h: 2 }],
      furniture: [{ id: "c", item: "custom.1", x: 3, y: 5, facing: "e" }],
    });
    expect(r).toMatchObject({ ok: true, issues: [] });
  });

  it("outside_room for each array incl. rotated footprint (90° swaps w/h)", () => {
    const item = (id: string, over: object) => ({
      id,
      item: "table.coffee",
      x: 3,
      y: 3,
      facing: "s",
      ...over,
    });
    expect(
      issues(
        withArr("furniture", [item("a", { x: 10 }), item("b", { y: 1 }), item("c", { x: 0 })]),
      ),
    ).toEqual(["a:outside_room", "b:outside_room", "c:outside_room"]);
    // a non-directional table keeps its 2x1 footprint whatever the facing
    expect(issues(withArr("furniture", [item("a", { x: 10, y: 3, facing: "e" })]))).toEqual([
      "a:outside_room",
    ]);
    expect(
      issues(
        withArr("furniture", [
          item("a", { x: 9, y: 7, facing: "s" }),
          item("b", { x: 10, y: 7, facing: "s" }),
        ]),
      ),
    ).toEqual(["b:outside_room"]);
    expect(
      issues(withArr("decor", [{ id: "d", item: "plant.cactus", x: 11, y: 5, facing: "s" }])),
    ).toEqual(["d:outside_room"]);
    expect(
      issues(withArr("floorZones", [{ id: "z", item: "floor.wood", x: 1, y: 2, w: 11, h: 1 }])),
    ).toEqual(["z:outside_room"]);
    expect(
      issues(
        withArr("deskGroups", [
          { id: "g", seatSet: "", x: 11, y: 3, rows: 1, cols: 1, facing: "s", aisle: 1 },
        ]),
      ),
    ).toEqual(["g:outside_room"]);
    // custom.1 is a directional 2x1: turned east it is 1x2
    const turn = (id: string, x: number, y: number, facing: string) => ({
      ...item(id, { x, y, facing }),
      item: "custom.1",
    });
    expect(issues(withArr("furniture", [turn("a", 10, 3, "e"), turn("b", 10, 3, "s")]))).toEqual([
      "b:outside_room",
    ]);
    expect(issues(withArr("furniture", [turn("a", 3, 8, "s"), turn("b", 3, 8, "e")]))).toEqual([
      "b:outside_room",
    ]);
  });

  it("wall-layer decor may sit on the wall ring", () => {
    const d = (id: string, x: number, y: number) => ({ id, item: "custom.3", x, y, facing: "s" });
    expect(issues(withArr("decor", [d("a", 0, 0), d("b", 11, 9), d("c", 12, 9)]))).toEqual([
      "c:outside_room",
    ]);
  });

  it("outside_wall for offsets at both ends of each wall; no_perimeter", () => {
    const o = (id: string, wall: string, offset: number, item = "window.single") => ({
      id,
      wall,
      offset,
      item,
    });
    // n/s inner x 1..10, e/w inner y 2..8
    expect(
      issues(
        withArr("windows", [
          o("a", "n", 0),
          o("b", "n", 1),
          o("c", "n", 10),
          o("d", "n", 11),
          o("e", "s", 10),
          o("f", "s", 11),
        ]),
      ),
    ).toEqual(["a:outside_wall", "d:outside_wall", "f:outside_wall"]);
    expect(
      issues(withArr("windows", [o("a", "e", 1), o("b", "e", 2), o("c", "w", 8), o("d", "w", 9)])),
    ).toEqual(["a:outside_wall", "d:outside_wall"]);
    // wide window along x: 2 tiles
    expect(
      issues(
        withArr("windows", [o("a", "n", 9, "window.double"), o("b", "n", 10, "window.double")]),
      ),
    ).toEqual(["b:outside_wall"]);
    expect(issues(withArr("doors", [o("a", "e", 8, "door"), o("b", "e", 9, "door")]))).toEqual([
      "b:outside_wall",
    ]);
    const raw = { ...base(), walls: { perimeter: false } };
    expect(issues(raw)).toEqual(["d1:no_perimeter", "w1:no_perimeter"]);
  });

  it("bad_facing for a facing outside spec.rotations; ignored for non-directional", () => {
    const items = [
      { id: "a", item: "table.coffee", x: 3, y: 5, facing: "banana" },
      { id: "b", item: "bin.trash", x: 3, y: 6, facing: "banana" },
      { id: "c", item: "bin.trash", x: 5, y: 6, facing: "w" },
    ];
    const r = parse(withArr("furniture", items));
    if (!r.ok) throw new Error();
    expect(r.issues.map((i) => `${i.ref}:${i.code}`)).toEqual(["b:bad_facing"]);
    expect(r.plan.furniture.map((f) => [f.id, f.facing])).toEqual([
      ["a", "s"],
      ["c", "w"],
    ]);
    expect(
      issues(
        withArr("deskGroups", [
          { id: "g", seatSet: "", x: 2, y: 3, rows: 1, cols: 1, facing: "up", aisle: 1 },
        ]),
      ),
    ).toEqual(["g:bad_facing"]);
  });

  it("room_too_small when interior is null", () => {
    expect(issues({ ...base(), decor: [] }, roomFrame(2, 3, true))).toEqual([
      "d1:outside_wall",
      "w1:outside_wall",
      "plan:room_too_small",
    ]);
  });

  it("caps: too_many keeps first N; rows*cols and total desk caps", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      id: `d${i}`,
      wall: "s",
      offset: 1 + i,
      item: "door",
    }));
    const r = parse(withArr("doors", many));
    if (!r.ok) throw new Error();
    expect(r.plan.doors).toHaveLength(PLAN_LIMITS.doors);
    expect(r.issues).toMatchObject([{ ref: "doors", code: "too_many" }]);
    const g = (id: string, rows: number, cols: number) => ({
      id,
      seatSet: "",
      x: 2,
      y: 3,
      rows,
      cols,
      facing: "s",
      aisle: 1,
    });
    expect(issues(withArr("deskGroups", [g("a", 10, 11), g("b", 10, 10)]))).toEqual(["a:too_many"]);
    const six = Array.from({ length: 6 }, (_, i) => g(`g${i}`, 10, 10));
    expect(issues(withArr("deskGroups", six))).toEqual(["g5:too_many"]);
    expect(issues(withArr("deskGroups", [g("a", 1, 0), { ...g("b", 1, 1), aisle: 5 }]))).toEqual([
      "deskGroups[0]:bad_field",
      "deskGroups[1]:bad_field",
    ]);
  });

  it("duplicate_id across arrays; bad id format", () => {
    const raw = {
      ...base(),
      furniture: [
        { id: "d1", item: "table.coffee", x: 3, y: 5, facing: "s" },
        { id: "bad id!", item: "table.coffee", x: 3, y: 6, facing: "s" },
      ],
    };
    expect(issues(raw)).toEqual(["furniture[0]:duplicate_id", "furniture[1]:bad_field"]);
  });

  it("floor_cap on the zone that crosses the cap", () => {
    const small = roomFrame(4, 5, true); // interior 2x2 = 4 cells; cap 4*5*2 = 40
    const z = (id: string) => ({ id, item: "floor.wood", x: 1, y: 2, w: 2, h: 2 });
    const zones = Array.from({ length: 12 }, (_, i) => z(`z${i}`));
    const r = parse(only("floorZones", zones), small);
    if (!r.ok) throw new Error();
    expect(r.plan.floorZones).toHaveLength(10);
    expect(r.issues.map((i) => `${i.ref}:${i.code}`)).toEqual(["z10:floor_cap", "z11:floor_cap"]);
  });

  it("summary keeps diacritics (NFC) and drops control chars; cut at 200", () => {
    const decomposed = "Phòng làm việc".normalize("NFD");
    const r = parse({ ...base(), summary: `${decomposed}\n\u0007\tline\u0085two ` });
    if (!r.ok) throw new Error();
    expect(r.plan.summary).toBe("Phòng làm việc line two");
    expect(r.plan.summary).toBe(r.plan.summary.normalize("NFC"));
    const long = parse({ ...base(), summary: "ệ".repeat(300) });
    if (!long.ok) throw new Error();
    expect(Array.from(long.plan.summary)).toHaveLength(200);
  });

  it("ignores extra and __proto__ keys", () => {
    const raw = JSON.parse(
      '{"__proto__":{"polluted":true},"extra":1,"summary":"s","walls":{"perimeter":true,"x":1},"doors":[],"windows":[],"floorZones":[],"deskGroups":[],"furniture":[{"id":"a","item":"table.coffee","x":3,"y":5,"facing":"s","__proto__":{"y":1},"zzz":1}],"decor":[]}',
    );
    const r = parse(raw);
    if (!r.ok) throw new Error();
    expect(r.plan).toEqual({
      summary: "s",
      walls: { perimeter: true },
      doors: [],
      windows: [],
      floorZones: [],
      deskGroups: [],
      furniture: [{ id: "a", item: "table.coffee", x: 3, y: 5, facing: "s" }],
      decor: [],
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("parseSizeSuggestion", () => {
  const ok = { valid: true, reason: "an office", w: 12, h: 10, sizeReason: "fits 8 desks" };
  it("strips zero-width and bidi characters from reasons, keeps Vietnamese diacritics", () => {
    const r = parseSizeSuggestion({
      valid: false,
      reason: "a\u202Eb\u200Bc\u2066d\uFEFFe  Phòng làm việc",
    });
    expect(r).toEqual({ ok: true, value: { valid: false, reason: "a b c d e Phòng làm việc" } });
  });
  it("parseSizeSuggestion valid / invalid ignores w,h / out of range 0 and 65 / non-integer / bad types", () => {
    expect(parseSizeSuggestion(ok)).toEqual({ ok: true, value: ok });
    expect(parseSizeSuggestion({ valid: false, reason: "not a room", w: "x", h: -1 })).toEqual({
      ok: true,
      value: { valid: false, reason: "not a room" },
    });
    expect(parseSizeSuggestion({ ...ok, w: 0 })).toMatchObject({ ok: false, field: "w" });
    expect(parseSizeSuggestion({ ...ok, h: 65 })).toMatchObject({ ok: false, field: "h" });
    expect(parseSizeSuggestion({ ...ok, w: 1.5 })).toMatchObject({ ok: false, code: "bad_output" });
    expect(parseSizeSuggestion({ ...ok, w: 64, h: 1 })).toMatchObject({ ok: true });
    expect(parseSizeSuggestion({ ...ok, sizeReason: 1 })).toMatchObject({
      ok: false,
      field: "sizeReason",
    });
    expect(parseSizeSuggestion({ ...ok, valid: "yes" })).toMatchObject({
      ok: false,
      field: "valid",
    });
    expect(parseSizeSuggestion(null)).toMatchObject({ ok: false });
    expect(parseSizeSuggestion([])).toMatchObject({ ok: false });
  });
});

describe("parsePlan: custom keys", () => {
  const hiddenBrief = buildBrief({
    items: [
      ...CATALOG,
      row("custom.4", "Secret", "Work", 1, 1, {
        hidden: true,
        custom: { kind: "furniture", blocks: true, directional: false },
      }),
    ],
    seatSets: SEAT_SETS,
  });
  const at = (item: string, name = "furniture") =>
    parsePlan(only(name, [{ id: "c1", item, x: 4, y: 4, facing: "s" }]), hiddenBrief, frame);
  const codes = (r: ReturnType<typeof at>) => {
    if (!r.ok) throw new Error(r.field);
    return r.issues.map((i) => `${i.ref}:${i.code}`);
  };

  it("shown custom key is accepted", () => {
    expect(codes(at("custom.1"))).toEqual([]);
  });

  it("hidden or unknown custom key is not_in_palette", () => {
    expect(codes(at("custom.4"))).toEqual(["c1:not_in_palette"]);
    expect(codes(at("custom.99"))).toEqual(["c1:not_in_palette"]);
  });

  it("custom floor in furniture is wrong_kind", () => {
    expect(codes(at("custom.2"))).toEqual(["c1:wrong_kind"]);
  });
});

describe("parseNewRoomSuggestion", () => {
  const size = { valid: true, reason: "r", w: 10, h: 8, sizeReason: "s" };
  it("cleans a good code and name", () => {
    expect(parseNewRoomSuggestion({ ...size, code: " c-302 ", name: " Phòng họp " })).toEqual({
      ok: true,
      value: size,
      names: { code: "C-302", name: "Phòng họp" },
    });
  });
  it("a bad, missing or non-string code or name is empty, never bad_output", () => {
    for (const extra of [
      { code: "bad code!", name: "x".repeat(121) },
      {},
      { code: 5, name: null },
    ]) {
      expect(parseNewRoomSuggestion({ ...size, ...extra })).toEqual({
        ok: true,
        value: size,
        names: { code: "", name: "" },
      });
    }
  });
  it("strips control, bidi and zero-width characters from the name", () => {
    const names = (name: string) => {
      const r = parseNewRoomSuggestion({ ...size, code: "A", name });
      return r.ok ? r.names.name : null;
    };
    expect(names("A‮B\nC​")).toBe("A B C");
    expect(names("\u0000\n‮​")).toBe("");
  });
  it("valid:false is ok with the reason and empty names", () => {
    expect(parseNewRoomSuggestion({ valid: false, reason: "poem", code: "A", name: "B" })).toEqual({
      ok: true,
      value: { valid: false, reason: "poem" },
      names: { code: "", name: "" },
    });
  });
  it("a bad w stays bad_output with the field; inherited code is not read", () => {
    expect(parseNewRoomSuggestion({ ...size, w: 0 })).toEqual({
      ok: false,
      code: "bad_output",
      field: "w",
    });
    expect(parseNewRoomSuggestion(JSON.parse('{"__proto__":{"code":"X"}}'))).toMatchObject({
      ok: false,
    });
    const o = Object.create({ code: "X", name: "Y" });
    Object.assign(o, size);
    expect(parseNewRoomSuggestion(o)).toMatchObject({ names: { code: "", name: "" } });
  });
});
