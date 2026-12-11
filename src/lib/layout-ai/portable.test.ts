import { describe, expect, it } from "vitest";
import { checkPortableSchema } from "@/lib/ai/json-schema";
import { buildBrief } from "./brief";
import { buildPlanJsonSchema, SIZE_JSON_SCHEMA } from "./schema";
import { CATALOG, SEAT_SETS } from "./test-catalog";

describe("layout-ai schemas against the provider-portable subset", () => {
  it("the size schema and the plan schema (enums on and off) have no errors", () => {
    const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
    expect(checkPortableSchema(SIZE_JSON_SCHEMA)).toEqual([]);
    for (const enums of [true, false]) {
      expect(checkPortableSchema(buildPlanJsonSchema(brief, { enums }))).toEqual([]);
    }
  });
});
