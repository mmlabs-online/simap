import "server-only";
import type { CatalogBrief } from "@/lib/layout-ai/types";
import { briefText } from "@/lib/layout-ai/brief";
import { SIZE_JSON_SCHEMA } from "@/lib/layout-ai/schema";
import { SIZE_SYSTEM, sizeUserMessage } from "./prompts";
import type { AiProviderPort, AiResult } from "./types";

export const SIZE_MAX_OUTPUT_TOKENS = 8_000;
export const SIZE_TIMEOUT_MS = 60_000;

type CallOptions = { signal?: AbortSignal; timeoutMs?: number };

/** Slice B (SIM-119.4b) adds `generatePlan`. Output stays `unknown`: callers parse it with a lib validator. */
export type LayoutAi = {
  suggestSize(
    input: { prompt: string; brief: CatalogBrief },
    o: CallOptions,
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
  };
}
