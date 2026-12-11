import "server-only";
import type { AiProvider } from "@/lib/ai-settings";
import type { OrgScope } from "@/server/http/org-scope";
import { readAiCredential } from "./settings";

type Db = Parameters<typeof readAiCredential>[0];

export type AiKeySource =
  | { ok: true; credential: { readonly provider: AiProvider; readonly apiKey: string } }
  | { ok: false; code: "invalid_api_key" | "unavailable" };

function credentialOf(provider: AiProvider, apiKey: string) {
  const credential = { provider } as { provider: AiProvider; apiKey: string };
  Object.defineProperty(credential, "apiKey", { value: apiKey, enumerable: false });
  return credential;
}

/**
 * The key a models / test call uses: the typed key (the DB is never read), else the stored key, but only when its
 * provider equals the request's (an org's key never goes to another provider).
 */
export async function resolveAiKey(
  input: { provider: AiProvider; apiKey?: string },
  scope: OrgScope,
  deps: { getDb: () => Db | null; readCredential?: typeof readAiCredential },
): Promise<AiKeySource> {
  if (input.apiKey !== undefined) {
    return { ok: true, credential: credentialOf(input.provider, input.apiKey) };
  }
  const db = deps.getDb();
  if (!db) return { ok: false, code: "unavailable" };
  const r = await (deps.readCredential ?? readAiCredential)(db, scope);
  if (r.status !== "ok" || r.credential.provider !== input.provider) {
    return { ok: false, code: "invalid_api_key" };
  }
  return { ok: true, credential: credentialOf(input.provider, r.credential.apiKey) };
}
