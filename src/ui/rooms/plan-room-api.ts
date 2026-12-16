import type { ApiFetch } from "@/lib/api/fetch";
import { readAiPlanSuggestResponse } from "@/lib/layout-ai/api";
import type { FromPlanRequest } from "@/lib/rooms/plan-dialog";
import type { PlanImageMime } from "@/lib/validate/plan-image";
import { AI_SIZE_WAIT_MS, aiCall } from "../roomlayout/layout-ai-api";

/** The create call writes a room and an image of up to ~2.7 MB as base64. */
export const PLAN_CREATE_WAIT_MS = 30_000;

/** What the dialog needs from a created room. */
export type PlanRoomCreated = { id: string; code: string };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function readPlanRoomCreated(raw: unknown): PlanRoomCreated | null {
  if (!isObj(raw) || !isObj(raw.room) || !isObj(raw.grid)) return null;
  const { id, code } = raw.room;
  const { w, h } = raw.grid;
  if (typeof id !== "string" || typeof code !== "string" || code === "") return null;
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h)) return null;
  return { id, code };
}

/** The two floor plan room calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createPlanRoomApi(fetcher: ApiFetch) {
  return {
    suggest: (prompt: string, image: { type: PlanImageMime; data: string }, signal?: AbortSignal) =>
      aiCall(
        fetcher,
        "/api/rooms/plan-suggest",
        "POST",
        { prompt, image: { type: image.type, data: image.data } },
        AI_SIZE_WAIT_MS,
        signal,
        readAiPlanSuggestResponse,
        "bad_response",
      ),
    /** 201 and 200 (a repeat) are both success. No abort signal: a write is never abandoned (as in 6e). */
    create: (body: FromPlanRequest) =>
      aiCall(
        fetcher,
        "/api/rooms/from-plan",
        "POST",
        body,
        PLAN_CREATE_WAIT_MS,
        undefined,
        readPlanRoomCreated,
        "bad_response",
      ),
  };
}

export type PlanRoomApi = ReturnType<typeof createPlanRoomApi>;
