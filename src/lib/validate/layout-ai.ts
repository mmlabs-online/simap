import { PLAN_LIMITS } from "@/lib/layout-ai/schema";
import { WALL_RING } from "@/lib/layout-ai/frame";
import type {
  BriefItem,
  CatalogBrief,
  Facing,
  ItemRole,
  LayoutPlanV1,
  PlanDeskGroup,
  PlanFloorZone,
  PlanIssue,
  PlanIssueCode,
  PlanItem,
  PlanOpening,
  RoomFrame,
  SizeSuggestion,
  WallSide,
} from "@/lib/layout-ai/types";
import { LAYOUT_LIMITS } from "./layout";
import { cleanRoomCode, cleanRoomName } from "./room";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** Reads own properties only, so `__proto__` and inherited keys are never seen. */
const get = (o: Obj, k: string): unknown => (Object.hasOwn(o, k) ? o[k] : undefined);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

const DIRS: readonly string[] = ["n", "e", "s", "w"];
const ROTATE: Record<Facing, 0 | 90 | 180 | 270> = { s: 0, e: 90, n: 180, w: 270 };
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** C0/C1 controls (newlines too) and zero-width, bidi and format characters become spaces; collapsed, trimmed, NFC, cut to `textMax` code points. */
export function cleanAiText(s: string): string {
  const t = s.replace(CONTROL, " ").replace(/\s+/g, " ").trim().normalize("NFC");
  return Array.from(t).slice(0, PLAN_LIMITS.textMax).join("").trim();
}

const cleanText = (v: unknown): unknown => (typeof v === "string" ? cleanAiText(v) : v);

export function parseSizeSuggestion(
  raw: unknown,
): { ok: true; value: SizeSuggestion } | { ok: false; code: "bad_output"; field: string } {
  const bad = (field: string) => ({ ok: false as const, code: "bad_output" as const, field });
  if (!isObj(raw)) return bad("root");
  const valid = get(raw, "valid");
  const reason = get(raw, "reason");
  if (typeof valid !== "boolean") return bad("valid");
  if (typeof reason !== "string") return bad("reason");
  if (!valid) return { ok: true, value: { valid, reason: cleanAiText(reason) } };
  const w = get(raw, "w");
  const h = get(raw, "h");
  const sizeReason = get(raw, "sizeReason");
  const inRange = (n: unknown): n is number => isInt(n) && n >= 1 && n <= PLAN_LIMITS.gridMax;
  if (!inRange(w)) return bad("w");
  if (!inRange(h)) return bad("h");
  if (typeof sizeReason !== "string") return bad("sizeReason");
  return {
    ok: true,
    value: { valid, reason: cleanAiText(reason), w, h, sizeReason: cleanAiText(sizeReason) },
  };
}

/** `parseSizeSuggestion` plus the model's room code and name, cleaned by the ROO-01 validators ("" when invalid or missing). */
export function parseNewRoomSuggestion(
  raw: unknown,
):
  | { ok: true; value: SizeSuggestion; names: { code: string; name: string } }
  | { ok: false; code: "bad_output"; field: string } {
  const r = parseSizeSuggestion(raw);
  if (!r.ok) return r;
  const o = isObj(raw) ? raw : {};
  return {
    ok: true,
    value: r.value,
    names: {
      code: r.value.valid ? cleanRoomCode(get(o, "code")) : "",
      name: r.value.valid ? cleanRoomName(cleanText(get(o, "name"))) : "",
    },
  };
}

type Ctx = {
  brief: CatalogBrief;
  frame: RoomFrame;
  items: Map<string, BriefItem>;
  ids: Set<string>;
  issues: PlanIssue[];
};

/** The entry as an object with a string id, plus a recorder for its first problem; null (and an issue) when it is neither. */
function begin(ctx: Ctx, array: string, index: number, e: unknown) {
  const fallback = `${array}[${index}]`;
  const issue = (ref: string, code: PlanIssueCode, hint: string) =>
    ctx.issues.push({ ref, code, hint: hint.slice(0, 80) });
  const id = isObj(e) ? get(e, "id") : undefined;
  if (!isObj(e) || typeof id !== "string") {
    issue(fallback, "bad_field", "entry must be an object with a string id");
    return null;
  }
  return { e, id, fallback, issue };
}

type Entry = NonNullable<ReturnType<typeof begin>>;

/** Steps 1-2 for the id: format, then uniqueness; the id is claimed even if the entry is dropped later. */
function claimId(ctx: Ctx, en: Entry): string | null {
  if (!ID_RE.test(en.id)) {
    en.issue(en.fallback, "bad_field", `id must be 1-${PLAN_LIMITS.idMax} chars of A-Za-z0-9_-`);
    return null;
  }
  if (ctx.ids.has(en.id)) {
    en.issue(en.fallback, "duplicate_id", `id ${en.id} is used twice`);
    return null;
  }
  ctx.ids.add(en.id);
  return en.id;
}

/** Step 3: the key must be a visible item of the array's role. */
function findItem(ctx: Ctx, en: Entry, key: unknown, role: ItemRole): BriefItem | null {
  const item = typeof key === "string" ? ctx.items.get(key) : undefined;
  if (!item) {
    en.issue(en.id, "not_in_palette", "item is not a shown catalog item");
    return null;
  }
  if (item.role !== role) {
    en.issue(en.id, "wrong_kind", `item is a ${item.role}, not a ${role}`);
    return null;
  }
  return item;
}

const inBox = (
  b: { x: number; y: number; w: number; h: number },
  x: number,
  y: number,
  w: number,
  h: number,
) => x >= b.x && y >= b.y && x + w <= b.x + b.w && y + h <= b.y + b.h;

function parseOpenings(ctx: Ctx, raw: unknown[], array: "doors" | "windows", perimeter: boolean) {
  const role = array === "doors" ? "door" : "window";
  const cap = PLAN_LIMITS[array];
  if (raw.length > cap)
    ctx.issues.push({ ref: array, code: "too_many", hint: `at most ${cap} ${array}` });
  const out: PlanOpening[] = [];
  raw.slice(0, cap).forEach((e, i) => {
    const en = begin(ctx, array, i, e);
    if (!en) return;
    const wall = get(en.e, "wall");
    const offset = get(en.e, "offset");
    if (typeof wall !== "string" || !DIRS.includes(wall) || !isInt(offset) || offset < 0) {
      return en.issue(en.fallback, "bad_field", "wall must be n/e/s/w and offset an integer >= 0");
    }
    if (typeof get(en.e, "item") !== "string")
      return en.issue(en.fallback, "bad_field", "item must be a string");
    const id = claimId(ctx, en);
    if (id === null) return;
    const item = findItem(ctx, en, get(en.e, "item"), role);
    if (!item) return;
    if (!perimeter)
      return en.issue(id, "no_perimeter", "walls.perimeter is false, no wall to hold it");
    // Along-wall extent: a door's width is always `w` (its depth is `h`); a window never turns.
    const side = wall as WallSide;
    const alongY = side === "e" || side === "w";
    const extent = role === "door" ? item.w : alongY ? item.h : item.w;
    const first = alongY ? WALL_RING.n : WALL_RING.w; // first inner tile along the wall
    const end = alongY ? ctx.frame.h - WALL_RING.s : ctx.frame.w - WALL_RING.e; // one past the last inner tile
    if (offset < first || offset + extent > end) {
      return en.issue(
        id,
        "outside_wall",
        `offset must keep it within tiles ${first}..${end - 1} of the wall`,
      );
    }
    out.push({ id, wall: side, offset, item: item.key });
  });
  return out;
}

/** Facing step: directional items need one of their facings; others accept any direction and save rotation 0. */
function facingOf(en: Entry, item: BriefItem, facing: string): Facing | null {
  if (!item.directional) return "s";
  if (!item.facings.includes(facing as Facing)) {
    en.issue(en.id, "bad_facing", `facing must be one of ${item.facings.join(",")}`);
    return null;
  }
  return facing as Facing;
}

function parseItems(ctx: Ctx, raw: unknown[], array: "furniture" | "decor") {
  const cap = PLAN_LIMITS[array];
  if (raw.length > cap)
    ctx.issues.push({ ref: array, code: "too_many", hint: `at most ${cap} ${array}` });
  const out: PlanItem[] = [];
  raw.slice(0, cap).forEach((e, i) => {
    const en = begin(ctx, array, i, e);
    if (!en) return;
    const x = get(en.e, "x");
    const y = get(en.e, "y");
    const facing = get(en.e, "facing");
    if (
      !isInt(x) ||
      !isInt(y) ||
      typeof facing !== "string" ||
      typeof get(en.e, "item") !== "string"
    ) {
      return en.issue(en.fallback, "bad_field", "item, facing, x and y must have the right types");
    }
    const id = claimId(ctx, en);
    if (id === null) return;
    const item = findItem(ctx, en, get(en.e, "item"), "furniture");
    if (!item) return;
    const f = facingOf(en, item, facing);
    if (f === null) return;
    const turned = ROTATE[f] === 90 || ROTATE[f] === 270;
    const [w, h] = turned ? [item.h, item.w] : [item.w, item.h];
    const area =
      item.layer === "wall" ? { x: 0, y: 0, w: ctx.frame.w, h: ctx.frame.h } : ctx.frame.interior;
    if (!area || !inBox(area, x, y, w, h)) {
      return en.issue(id, "outside_room", "item must lie inside the room");
    }
    out.push({ id, item: item.key, x, y, facing: f });
  });
  return out;
}

function parseZones(ctx: Ctx, raw: unknown[]) {
  const cap = PLAN_LIMITS.floorZones;
  if (raw.length > cap)
    ctx.issues.push({ ref: "floorZones", code: "too_many", hint: `at most ${cap} floorZones` });
  const out: PlanFloorZone[] = [];
  let cells = 0;
  raw.slice(0, cap).forEach((e, i) => {
    const en = begin(ctx, "floorZones", i, e);
    if (!en) return;
    const n = ["x", "y", "w", "h"].map((k) => get(en.e, k));
    if (
      !n.every(isInt) ||
      (n[2] as number) < 1 ||
      (n[3] as number) < 1 ||
      typeof get(en.e, "item") !== "string"
    ) {
      return en.issue(
        en.fallback,
        "bad_field",
        "item must be a string; x, y, w, h integers, w and h >= 1",
      );
    }
    const [x, y, w, h] = n as number[];
    const id = claimId(ctx, en);
    if (id === null) return;
    const item = findItem(ctx, en, get(en.e, "item"), "floor");
    if (!item) return;
    if (!ctx.frame.interior || !inBox(ctx.frame.interior, x, y, w, h)) {
      return en.issue(id, "outside_room", "zone must lie inside the room interior");
    }
    if (cells + w * h > ctx.frame.w * ctx.frame.h * LAYOUT_LIMITS.floorCells) {
      return en.issue(id, "floor_cap", "too much floor area in total");
    }
    cells += w * h;
    out.push({ id, item: item.key, x, y, w, h });
  });
  return out;
}

/** Visible set name: exact first, then NFC, trimmed, collapsed spaces, lower-case; "" = the default set. */
function resolveSet(brief: CatalogBrief, name: string): string | null {
  if (name === "") return brief.seatSets.find((s) => s.isDefault)?.name ?? null;
  const exact = brief.seatSets.find((s) => s.name === name);
  if (exact) return exact.name;
  const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  return brief.seatSets.find((s) => norm(s.name) === norm(name))?.name ?? null;
}

function parseGroups(ctx: Ctx, raw: unknown[]) {
  const cap = PLAN_LIMITS.deskGroups;
  if (raw.length > cap)
    ctx.issues.push({ ref: "deskGroups", code: "too_many", hint: `at most ${cap} deskGroups` });
  const out: PlanDeskGroup[] = [];
  let desks = 0;
  raw.slice(0, cap).forEach((e, i) => {
    const en = begin(ctx, "deskGroups", i, e);
    if (!en) return;
    const n = ["x", "y", "rows", "cols", "aisle"].map((k) => get(en.e, k));
    const set = get(en.e, "seatSet");
    const facing = get(en.e, "facing");
    const [x, y, rows, cols, aisle] = n as number[];
    if (
      !n.every(isInt) ||
      rows < 1 ||
      cols < 1 ||
      aisle < PLAN_LIMITS.aisleMin ||
      aisle > PLAN_LIMITS.aisleMax ||
      typeof set !== "string" ||
      typeof facing !== "string"
    ) {
      return en.issue(
        en.fallback,
        "bad_field",
        "seatSet and facing are strings; rows, cols, aisle integers in range",
      );
    }
    const id = claimId(ctx, en);
    if (id === null) return;
    if (rows * cols > PLAN_LIMITS.desksPerGroup || desks + rows * cols > PLAN_LIMITS.desksTotal) {
      return en.issue(
        id,
        "too_many",
        `at most ${PLAN_LIMITS.desksPerGroup} desks per group, ${PLAN_LIMITS.desksTotal} in total`,
      );
    }
    const seatSet = resolveSet(ctx.brief, set);
    if (seatSet === null)
      return en.issue(id, "unknown_seat_set", "seatSet is not a shown seat set");
    if (!DIRS.includes(facing)) return en.issue(id, "bad_facing", "facing must be n, e, s or w");
    if (!ctx.frame.interior || !inBox(ctx.frame.interior, x, y, 1, 1)) {
      return en.issue(id, "outside_room", "group anchor must lie inside the room interior");
    }
    desks += rows * cols;
    out.push({ id, seatSet, x, y, rows, cols, facing: facing as Facing, aisle });
  });
  return out;
}

const ARRAYS = ["doors", "windows", "floorZones", "deskGroups", "furniture", "decor"] as const;

/**
 * Parses what the model returned. Only a top-level shape problem fails the whole plan (`bad_output`); every entry
 * with a problem is dropped from `plan` and reported as an issue the repair step can send back.
 */
export function parsePlan(
  raw: unknown,
  brief: CatalogBrief,
  frame: RoomFrame,
):
  | { ok: true; plan: LayoutPlanV1; issues: PlanIssue[] }
  | { ok: false; code: "bad_output"; field: string } {
  const bad = (field: string) => ({ ok: false as const, code: "bad_output" as const, field });
  if (!isObj(raw)) return bad("root");
  const summary = get(raw, "summary");
  if (typeof summary !== "string") return bad("summary");
  const walls = get(raw, "walls");
  if (!isObj(walls)) return bad("walls");
  const arrays: Record<string, unknown[]> = {};
  for (const name of ARRAYS) {
    const v = get(raw, name);
    if (!Array.isArray(v)) return bad(name);
    arrays[name] = v;
  }
  const ctx: Ctx = {
    brief,
    frame,
    items: new Map(brief.items.map((i) => [i.key, i])),
    ids: new Set(),
    issues: [],
  };
  const perimeter = get(walls, "perimeter") === true;
  const doors = parseOpenings(ctx, arrays.doors, "doors", perimeter);
  const windows = parseOpenings(ctx, arrays.windows, "windows", perimeter);
  const roomless =
    frame.interior === null &&
    (arrays.floorZones.length > 0 || arrays.deskGroups.length > 0 || arrays.furniture.length > 0);
  if (roomless) {
    ctx.issues.push({ ref: "plan", code: "room_too_small", hint: "room has no free interior" });
  }
  const floorZones = roomless ? [] : parseZones(ctx, arrays.floorZones);
  const deskGroups = roomless ? [] : parseGroups(ctx, arrays.deskGroups);
  const furniture = roomless ? [] : parseItems(ctx, arrays.furniture, "furniture");
  const decor = parseItems(ctx, arrays.decor, "decor");
  return {
    ok: true,
    plan: {
      summary: cleanAiText(summary),
      walls: { perimeter },
      doors,
      windows,
      floorZones,
      deskGroups,
      furniture,
      decor,
    },
    issues: ctx.issues,
  };
}
