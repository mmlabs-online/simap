import { describe, expect, it } from "vitest";
import { buildBrief } from "./brief";
import {
  buildPlanJsonSchema,
  SIZE_JSON_SCHEMA,
  SIZE_NEW_ROOM_JSON_SCHEMA,
  type JsonSchemaNode,
} from "./schema";
import { CATALOG, SEAT_SETS, row } from "./test-catalog";

const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
const schema = () => buildPlanJsonSchema(brief);
const ALLOWED = [
  "type",
  "description",
  "enum",
  "properties",
  "required",
  "additionalProperties",
  "items",
];

function walk(n: JsonSchemaNode, visit: (n: JsonSchemaNode) => void) {
  visit(n);
  Object.values(n.properties ?? {}).forEach((c) => walk(c, visit));
  if (n.items) walk(n.items, visit);
}

const entry = (name: string) => schema().properties![name].items!.properties!;

describe("buildPlanJsonSchema", () => {
  it("only allowed keywords (deep walk)", () => {
    for (const s of [schema(), SIZE_JSON_SCHEMA]) {
      walk(s, (n) => expect(Object.keys(n).filter((k) => !ALLOWED.includes(k))).toEqual([]));
    }
  });

  it("every property required, additionalProperties false", () => {
    for (const s of [schema(), SIZE_JSON_SCHEMA]) {
      walk(s, (n) => {
        if (n.type !== "object") return;
        expect(n.additionalProperties).toBe(false);
        expect([...n.required!].sort()).toEqual(Object.keys(n.properties!).sort());
      });
    }
  });

  it("enums per role and set names", () => {
    expect(entry("doors").item.enum).toEqual(["door"]);
    expect(entry("windows").item.enum).toEqual(["window.double", "window.single"]);
    expect(entry("floorZones").item.enum).toContain("custom.2");
    expect(entry("floorZones").item.enum).not.toContain("floor.sand");
    expect(entry("furniture").item.enum).toEqual(entry("decor").item.enum);
    expect(entry("furniture").item.enum).toContain("custom.1");
    expect(entry("deskGroups").seatSet.enum).toEqual(["Standard", "Bench", "Stools"]);
  });

  it("no empty enum when no door is visible", () => {
    const b = buildBrief({ items: CATALOG.filter((r) => r.builtinKey !== "door"), seatSets: [] });
    const s = buildPlanJsonSchema(b);
    expect(s.properties!.doors.items!.properties!.item).toEqual({
      type: "string",
      description: "catalog item key",
    });
    expect(s.properties!.deskGroups.items!.properties!.seatSet.enum).toBeUndefined();
  });

  it("enums:false gives plain strings", () => {
    const s = buildPlanJsonSchema(brief, { enums: false });
    expect(s.properties!.doors.items!.properties!.item.enum).toBeUndefined();
    expect(s.properties!.deskGroups.items!.properties!.seatSet.enum).toBeUndefined();
    expect(s.properties!.doors.items!.properties!.wall.enum).toEqual(["n", "e", "s", "w"]);
  });

  it("deterministic", () => {
    expect(buildPlanJsonSchema(brief)).toEqual(buildPlanJsonSchema(structuredClone(brief)));
  });
});

describe("SIZE_JSON_SCHEMA", () => {
  it("SIZE_JSON_SCHEMA shape", () => {
    expect(Object.keys(SIZE_JSON_SCHEMA.properties!)).toEqual([
      "valid",
      "reason",
      "w",
      "h",
      "sizeReason",
    ]);
    expect(SIZE_JSON_SCHEMA.properties!.valid.type).toBe("boolean");
    expect(SIZE_JSON_SCHEMA.properties!.w.description).toContain("including walls");
  });
});

describe("buildPlanJsonSchema: hidden custom rows", () => {
  it("enums exclude a hidden custom key", () => {
    const hidden = row("custom.4", "Secret", "Work", 1, 1, {
      hidden: true,
      custom: { kind: "furniture", blocks: true, directional: false },
    });
    const s = buildPlanJsonSchema(buildBrief({ items: [...CATALOG, hidden], seatSets: SEAT_SETS }));
    for (const name of ["furniture", "decor", "floorZones"])
      expect(s.properties![name].items!.properties!.item.enum).not.toContain("custom.4");
  });
});

describe("SIZE_NEW_ROOM_JSON_SCHEMA", () => {
  it("adds code and name to the size schema, all required, no extra keys", () => {
    const s = SIZE_NEW_ROOM_JSON_SCHEMA;
    expect([...s.required!].sort()).toEqual([
      "code",
      "h",
      "name",
      "reason",
      "sizeReason",
      "valid",
      "w",
    ]);
    expect(s.additionalProperties).toBe(false);
    expect(Object.keys(SIZE_JSON_SCHEMA.properties!).sort()).toEqual([
      "h",
      "reason",
      "sizeReason",
      "valid",
      "w",
    ]);
  });
});
