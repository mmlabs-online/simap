import type { PlanImageMeta } from "@/lib/sprites/layout";
import type { RoomDto } from "./types";

/** `POST /api/rooms/from-plan` answer: 201 on create, 200 on a repeat of the same confirm (D203). */
export type RoomFromPlanResponse = {
  room: RoomDto;
  grid: { w: number; h: number };
  /** Null only on a repeat after the image was removed. */
  planImage: PlanImageMeta | null;
};

/** Which of the suggested values the Admin kept (audit meta `kept`). `suggest` is the run's recorded suggestion. */
export type KeptFlags = { code: boolean; name: boolean; size: boolean };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Both sides are already cleaned by the ROO-01 validators, so plain equality is right. Bad shapes keep nothing. */
export function keptFlags(
  suggest: unknown,
  final: { code: string; name: string; w: number; h: number },
): KeptFlags {
  if (!isObj(suggest)) return { code: false, name: false, size: false };
  const text = (k: "code" | "name") => typeof suggest[k] === "string" && suggest[k] !== "";
  return {
    code: text("code") && suggest.code === final.code,
    name: text("name") && suggest.name === final.name,
    size: suggest.w === final.w && suggest.h === final.h,
  };
}
