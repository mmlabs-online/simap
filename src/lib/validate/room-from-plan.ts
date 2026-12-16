import type { PlanImageMime } from "@/lib/validate/plan-image";
import { PLAN_SUGGEST_IMAGE_B64_MAX, parseImageField } from "@/lib/validate/plan-suggest";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import { validateRoomCreate, type RoomCreateValue } from "@/lib/validate/room";
import { isCanonicalUuid } from "@/lib/validate/uuid";

/** The base64 image and the few short fields (code, name, floor, description, two ids) with JSON escaping. */
export const ROOM_FROM_PLAN_BODY_MAX = PLAN_SUGGEST_IMAGE_B64_MAX + 8192;

const REQUIRED = ["runId", "roomId", "code", "name", "w", "h", "image"] as const;
const OPTIONAL = ["floor", "description"] as const;

const intIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export type RoomFromPlanBody =
  | {
      ok: true;
      value: {
        runId: string;
        roomId: string;
        room: RoomCreateValue;
        w: number;
        h: number;
        type: PlanImageMime;
        bytes: Uint8Array;
      };
    }
  | { ok: false; status: 400; field: string }
  | { ok: false; status: 422; code: "image_invalid" | "image_too_large" };

/**
 * `POST /api/rooms/from-plan` body (LAY-08 phase 3, D203). `w` and `h` are the grid size the Admin confirmed (integers, the AI minimum to D116's 64). Every 400 check comes before the image (422); the ROO-01 fields go through `validateRoomCreate`.
 */
export function parseRoomFromPlanBody(body: unknown): RoomFromPlanBody {
  if (!isObj(body)) return { ok: false, status: 400, field: "body" };
  const allowed: readonly string[] = [...REQUIRED, ...OPTIONAL];
  const extra = Object.keys(body).find((k) => !allowed.includes(k));
  if (extra !== undefined) return { ok: false, status: 400, field: extra };
  const missing = REQUIRED.find((k) => !Object.hasOwn(body, k));
  if (missing !== undefined) return { ok: false, status: 400, field: missing };
  if (!isCanonicalUuid(body.runId)) return { ok: false, status: 400, field: "runId" };
  if (!isCanonicalUuid(body.roomId)) return { ok: false, status: 400, field: "roomId" };
  const fields: Record<string, unknown> = { code: body.code, name: body.name };
  for (const k of OPTIONAL) if (Object.hasOwn(body, k)) fields[k] = body[k];
  const room = validateRoomCreate(fields);
  if (!room.ok) return { ok: false, status: 400, field: room.field };
  const { w, h } = body;
  if (!intIn(w, AI_MIN_GRID.w, LAYOUT_LIMITS.grid)) return { ok: false, status: 400, field: "w" };
  if (!intIn(h, AI_MIN_GRID.h, LAYOUT_LIMITS.grid)) return { ok: false, status: 400, field: "h" };
  if (
    !isObj(body.image) ||
    Object.keys(body.image).length !== 2 ||
    !Object.hasOwn(body.image, "type") ||
    !Object.hasOwn(body.image, "data")
  ) {
    return { ok: false, status: 400, field: "image" };
  }
  const img = parseImageField(body.image);
  if (!img.ok) return img;
  return {
    ok: true,
    value: {
      runId: body.runId,
      roomId: body.roomId,
      room: room.value,
      w,
      h,
      type: img.type,
      bytes: img.bytes,
    },
  };
}
