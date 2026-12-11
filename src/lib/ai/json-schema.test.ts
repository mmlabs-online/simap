import { describe, expect, it } from "vitest";
import { checkPortableSchema, type PortableJsonSchema } from "./json-schema";

const ok: PortableJsonSchema = {
  type: "object",
  description: "d",
  properties: {
    a: { type: "string", enum: ["x", "y"] },
    b: { type: "array", items: { type: "integer" } },
    c: { type: "number" },
    d: { type: "boolean" },
    e: { type: "object", properties: {}, additionalProperties: false },
  },
  required: ["a"],
  additionalProperties: false,
};

describe("checkPortableSchema", () => {
  it("accepts the portable subset", () => {
    expect(checkPortableSchema(ok)).toEqual([]);
  });
  it.each([
    "minimum",
    "maximum",
    "multipleOf",
    "minLength",
    "maxLength",
    "pattern",
    "format",
    "$ref",
    "$defs",
    "oneOf",
    "anyOf",
    "allOf",
    "patternProperties",
    "minItems",
    "maxItems",
  ])("rejects %s with its path", (kw) => {
    const s = { ...ok, properties: { a: { type: "string", [kw]: 1 } } };
    expect(checkPortableSchema(s)).toEqual([`$.a: keyword ${kw}`]);
  });
  it("rejects an object without additionalProperties false", () => {
    expect(checkPortableSchema({ type: "object", properties: {} })).toHaveLength(1);
  });
  it("rejects an empty enum and an unknown type", () => {
    expect(checkPortableSchema({ type: "string", enum: [] })).toEqual(["$: enum"]);
    expect(checkPortableSchema({ type: "null" })).toEqual(["$: type"]);
  });
  it("rejects depth over 32", () => {
    let s: unknown = { type: "string" };
    for (let i = 0; i < 40; i++) s = { type: "array", items: s };
    expect(checkPortableSchema(s).length).toBeGreaterThan(0);
  });
  it("rejects a cycle and non-objects", () => {
    const c: Record<string, unknown> = { type: "array" };
    c.items = c;
    expect(checkPortableSchema(c)).toEqual(["$[]: cycle"]);
    expect(checkPortableSchema(null)).toHaveLength(1);
  });
});
