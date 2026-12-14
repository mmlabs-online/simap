import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import type { CatalogBrief } from "./types";

/** Limits the validator enforces; the schema only states them in descriptions (common JSON-schema subset). */
export const PLAN_LIMITS = {
  idMax: 40,
  textMax: 200,
  doors: 8,
  windows: 16,
  floorZones: 32,
  deskGroups: 16,
  furniture: 200,
  decor: 200,
  desksPerGroup: 100,
  desksTotal: LAYOUT_LIMITS.seats,
  aisleMin: 1,
  aisleMax: 4,
  gridMax: LAYOUT_LIMITS.grid,
} as const;

/** Only these keywords are used, so one schema works for every provider. */
export type JsonSchemaNode = {
  type: "object" | "array" | "string" | "integer" | "boolean";
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, JsonSchemaNode>;
  required?: readonly string[];
  additionalProperties?: false;
  items?: JsonSchemaNode;
};

const str = (description: string, values?: readonly string[]): JsonSchemaNode =>
  values && values.length > 0
    ? { type: "string", description, enum: values }
    : { type: "string", description };
const int = (description: string): JsonSchemaNode => ({ type: "integer", description });

const obj = (description: string, properties: Record<string, JsonSchemaNode>): JsonSchemaNode => ({
  type: "object",
  description,
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const list = (description: string, items: JsonSchemaNode): JsonSchemaNode => ({
  type: "array",
  description,
  items,
});

const DIRS = ["n", "e", "s", "w"] as const;
const ID = `unique id, 1-${PLAN_LIMITS.idMax} chars of A-Z a-z 0-9 _ -`;

export function buildPlanJsonSchema(
  brief: CatalogBrief,
  opts: { enums?: boolean } = {},
): JsonSchemaNode {
  const on = opts.enums !== false;
  const keys = (role: string) =>
    on ? brief.items.filter((i) => i.role === role).map((i) => i.key) : undefined;
  const furniture = on
    ? brief.items.filter((i) => i.role === "furniture").map((i) => i.key)
    : undefined;
  const sets = on ? brief.seatSets.map((s) => s.name) : undefined;
  const opening = (what: string, role: string, max: number) =>
    list(
      `${what}, at most ${max}`,
      obj(what, {
        id: str(ID),
        wall: str("wall the opening is on", DIRS),
        offset: int(
          "tile along the wall where the opening starts: x for n/s walls, y for e/w walls, counted from 0 on the whole grid",
        ),
        item: str("catalog item key", keys(role)),
      }),
    );
  const item = (what: string, max: number) =>
    list(
      `${what}, at most ${max}`,
      obj(what, {
        id: str(ID),
        item: str("catalog item key", furniture),
        x: int("left tile of the item, counted from 0 on the whole grid"),
        y: int("top tile of the item, counted from 0 on the whole grid"),
        facing: str("direction the item faces; ignored by items that cannot turn", DIRS),
      }),
    );
  return obj("Room layout plan", {
    summary: str(`one short sentence describing the room, at most ${PLAN_LIMITS.textMax} chars`),
    walls: obj("walls", {
      perimeter: { type: "boolean", description: "true to build the wall ring around the grid" },
    }),
    doors: opening("doors", "door", PLAN_LIMITS.doors),
    windows: opening("windows", "window", PLAN_LIMITS.windows),
    floorZones: list(
      `rectangles of floor, at most ${PLAN_LIMITS.floorZones}`,
      obj("floor zone", {
        id: str(ID),
        item: str("floor item key", keys("floor")),
        x: int("left tile"),
        y: int("top tile"),
        w: int("width in tiles"),
        h: int("height in tiles"),
      }),
    ),
    deskGroups: list(
      `grids of desks, at most ${PLAN_LIMITS.deskGroups}; rows*cols at most ${PLAN_LIMITS.desksPerGroup}`,
      obj("desk group", {
        id: str(ID),
        seatSet: str("seat set name; empty string for the default set", sets),
        x: int("left tile of the group box"),
        y: int("top tile of the group box"),
        rows: int("number of rows, at least 1"),
        cols: int("number of desks per row, at least 1"),
        facing: str("the way the people at the desks face", DIRS),
        aisle: int(`free tiles between rows, ${PLAN_LIMITS.aisleMin} to ${PLAN_LIMITS.aisleMax}`),
      }),
    ),
    furniture: item("furniture", PLAN_LIMITS.furniture),
    decor: item("decor", PLAN_LIMITS.decor),
  });
}

const SIZE_PROPERTIES: Record<string, JsonSchemaNode> = {
  valid: { type: "boolean", description: "false when the prompt is not a room description" },
  reason: str(`short reason, at most ${PLAN_LIMITS.textMax} chars`),
  w: int(`total grid width in tiles including walls, 1..${PLAN_LIMITS.gridMax}`),
  h: int(`total grid height in tiles including walls, 1..${PLAN_LIMITS.gridMax}`),
  sizeReason: str(`why this size, at most ${PLAN_LIMITS.textMax} chars`),
};

export const SIZE_JSON_SCHEMA: JsonSchemaNode = obj("Room size suggestion", SIZE_PROPERTIES);

/** LAY-08 phase 3: the size output plus a room code and name (empty strings when the plan shows none). */
export const SIZE_NEW_ROOM_JSON_SCHEMA: JsonSchemaNode = obj("New room suggestion", {
  ...SIZE_PROPERTIES,
  code: str("room code: 1-32 chars of A-Z 0-9 . _ -, or empty"),
  name: str("room name, at most 120 chars, or empty"),
});
