import "server-only";
import type { CatalogBrief, MinimumDesks, RoomFrame } from "@/lib/layout-ai/types";
import { briefText } from "@/lib/layout-ai/brief";
import { buildPlanJsonSchema, SIZE_JSON_SCHEMA } from "@/lib/layout-ai/schema";
import { PLAN_SYSTEM, planUserMessage, SIZE_SYSTEM, sizeUserMessage } from "./prompts";
import type { AiProviderPort, AiResult } from "./types";

export const SIZE_MAX_OUTPUT_TOKENS = 8_000;
export const SIZE_TIMEOUT_MS = 60_000;
export const PLAN_MAX_OUTPUT_TOKENS = 32_000;
export const PLAN_TIMEOUT_MS = 60_000;

type CallOptions = { signal?: AbortSignal; timeoutMs?: number };

/** Output stays `unknown`: callers parse it with a lib validator. */
export type LayoutAi = {
  suggestSize(
    input: { prompt: string; brief: CatalogBrief },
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
    },
    o: CallOptions & { enums?: boolean },
  ): Promise<AiResult<unknown>>;
};

export function createLayoutAi(port: AiProviderPort, model: string): LayoutAi {
  return {
    suggestSize: (input, o) =>
      port.generateJson({
        model,
        system: SIZE_SYSTEM,
        user: sizeUserMessage({ prompt: input.prompt, briefText: briefText(input.brief) }),
        schema: SIZE_JSON_SCHEMA,
        maxOutputTokens: SIZE_MAX_OUTPUT_TOKENS,
        timeoutMs: o.timeoutMs ?? SIZE_TIMEOUT_MS,
        signal: o.signal,
      }),
    generatePlan: (input, o) =>
      port.generateJson({
        model,
        system: PLAN_SYSTEM,
        user: planUserMessage({
          prompt: input.prompt,
          briefText: briefText(input.brief, { frame: input.frame, minimum: input.minimum }),
          tried: input.tried,
          repair: input.repair && {
            previous: JSON.stringify(input.repair.previous),
            errors: input.repair.errors,
          },
        }),
        schema: buildPlanJsonSchema(input.brief, { enums: o.enums !== false }),
        maxOutputTokens: PLAN_MAX_OUTPUT_TOKENS,
        timeoutMs: o.timeoutMs ?? PLAN_TIMEOUT_MS,
        signal: o.signal,
      }),
  };
}
