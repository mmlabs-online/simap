import "server-only";
import type { AiProvider } from "@/lib/ai-settings";
import { createAnthropicPort } from "./anthropic";
import { createGeminiPort } from "./gemini";
import type { AiDeps, AiProviderPort } from "./types";

/** The key is read once into the adapter's closure; the port has no key property (R3). */
export function createAiProvider(
  cred: { readonly provider: AiProvider; readonly apiKey: string },
  deps?: AiDeps,
): AiProviderPort {
  const apiKey = cred.apiKey;
  switch (cred.provider) {
    case "anthropic":
      return createAnthropicPort(apiKey, deps);
    case "gemini":
      return createGeminiPort(apiKey, deps);
    default:
      throw new Error("Unknown AI provider");
  }
}
