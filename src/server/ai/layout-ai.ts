import "server-only";
import type { CatalogBrief, MinimumDesks, RoomFrame } from "@/lib/layout-ai/types";
import { briefText } from "@/lib/layout-ai/brief";
import {
  buildPlanJsonSchema,
  SIZE_JSON_SCHEMA,
  SIZE_NEW_ROOM_JSON_SCHEMA,
} from "@/lib/layout-ai/schema";
import {
  PLAN_SYSTEM,
  PLAN_SYSTEM_IMAGE,
  planUserMessage,
  SIZE_SYSTEM,
  SIZE_SYSTEM_IMAGE,
  SIZE_SYSTEM_NEW_ROOM,
  sizeUserMessage,
} from "./prompts";
import type { AiImage, AiProviderPort, AiResult } from "./types";

export const SIZE_MAX_OUTPUT_TOKENS = 8_000;
export const SIZE_TIMEOUT_MS = 60_000;
export const PLAN_MAX_OUTPUT_TOKENS = 32_000;
export const PLAN_TIMEOUT_MS = 60_000;

/** The room's plan image with its pixel size; the bytes go to the provider only (LAY-08 phase 2). */
export type AiImageInput = AiImage & { width: number; height: number };

type CallOptions = { signal?: AbortSignal; timeoutMs?: number };

/** Output stays `unknown`: callers parse it with a lib validator. */
export type LayoutAi = {
  suggestSize(
    input: { prompt: string; brief: CatalogBrief; image?: AiImageInput; newRoom?: boolean },
    o: CallOptions,
  ): Promise<AiResult<unknown>>;
  /** `enums: false` drops the item-key enums from the schema (the fallback when the provider refuses it). */
  generatePlan(
    input: {
      prompt: string;
      brief: CatalogBrief;
      frame: RoomFrame;
      minimum: MinimumDesks;
      tried: readonly string[];
      repair?: { previous: unknown; errors: string };
      image?: AiImageInput;
    },
    o: CallOptions & { enums?: boolean },
  ): Promise<AiResult<unknown>>;
};

const toAiImage = (i: AiImageInput): AiImage => ({ mediaType: i.mediaType, bytes: i.bytes });

export function createLayoutAi(port: AiProviderPort, model: string): LayoutAi {
  return {
    suggestSize: (input, o) => {
      const newRoom = input.newRoom === true && input.image !== undefined;
      return port.generateJson({
        model,
        system: newRoom ? SIZE_SYSTEM_NEW_ROOM : input.image ? SIZE_SYSTEM_IMAGE : SIZE_SYSTEM,
        user: sizeUserMessage({
          prompt: input.prompt,
          briefText: briefText(input.brief),
          image: input.image && { width: input.image.width, height: input.image.height },
        }),
        schema: newRoom ? SIZE_NEW_ROOM_JSON_SCHEMA : SIZE_JSON_SCHEMA,
        maxOutputTokens: SIZE_MAX_OUTPUT_TOKENS,
        timeoutMs: o.timeoutMs ?? SIZE_TIMEOUT_MS,
        signal: o.signal,
        ...(input.image && { image: toAiImage(input.image) }),
      });
    },
    generatePlan: (input, o) =>
      port.generateJson({
        model,
        system: input.image ? PLAN_SYSTEM_IMAGE : PLAN_SYSTEM,
        user: planUserMessage({
          prompt: input.prompt,
          briefText: briefText(input.brief, { frame: input.frame, minimum: input.minimum }),
          tried: input.tried,
          repair: input.repair && {
            previous: JSON.stringify(input.repair.previous),
            errors: input.repair.errors,
          },
          image: input.image && {
            width: input.image.width,
            height: input.image.height,
            gridW: input.frame.w,
            gridH: input.frame.h,
          },
        }),
        schema: buildPlanJsonSchema(input.brief, { enums: o.enums !== false }),
        maxOutputTokens: PLAN_MAX_OUTPUT_TOKENS,
        timeoutMs: o.timeoutMs ?? PLAN_TIMEOUT_MS,
        signal: o.signal,
        ...(input.image && { image: toAiImage(input.image) }),
      }),
  };
}
