import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import {
  readAiModelList,
  readAiSettingView,
  type AiModelList,
  type AiProvider,
  type AiSettingView,
} from "@/lib/ai-settings";

export type AiSettingsResult<T> = { ok: true; value: T } | { ok: false; code: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

const PATH = "/api/org/ai-settings";

/** AI setting calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createAiSettingsApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    init: RequestInit,
    parse: (body: unknown) => T | undefined,
  ): Promise<AiSettingsResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res));
    try {
      const value = parse(await res.json());
      return value === undefined ? fail("internal") : { ok: true, value };
    } catch {
      return fail("internal");
    }
  }

  const view = (init: RequestInit) => call(PATH, init, readAiSettingView);
  const post = { method: "POST", headers: { "content-type": "application/json" } };

  return {
    get: () => view({ method: "GET" }),
    put: (input: { provider: AiProvider; model: string; apiKey: string }) =>
      view({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: input.provider,
          model: input.model,
          api_key: input.apiKey,
        }),
      }),
    remove: () => view({ method: "DELETE" }),
    /** The key travels only in the POST body; with no typed key the server uses the stored one. */
    listModels: (input: { provider: AiProvider; apiKey?: string }) =>
      call<AiModelList>(
        `${PATH}/models`,
        {
          ...post,
          body: JSON.stringify({
            provider: input.provider,
            // "" means no typed key: omit it so the server uses the stored key.
            ...(input.apiKey ? { api_key: input.apiKey } : {}),
          }),
        },
        readAiModelList,
      ),
    testConnection: (input: { provider: AiProvider; model: string; apiKey?: string }) =>
      call<null>(
        `${PATH}/test`,
        {
          ...post,
          body: JSON.stringify({
            provider: input.provider,
            model: input.model,
            // "" means no typed key: omit it so the server uses the stored key.
            ...(input.apiKey ? { api_key: input.apiKey } : {}),
          }),
        },
        (b) => ((b as { ok?: unknown } | null)?.ok === true ? null : undefined),
      ),
  };
}

export type AiSettingsApi = ReturnType<typeof createAiSettingsApi>;
