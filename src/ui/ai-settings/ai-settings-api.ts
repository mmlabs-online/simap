import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { readAiSettingView, type AiProvider, type AiSettingView } from "@/lib/ai-settings";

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
  async function call(init: RequestInit): Promise<AiSettingsResult<AiSettingView>> {
    let res: Response;
    try {
      res = await fetcher(PATH, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res));
    try {
      const view = readAiSettingView(await res.json());
      return view === undefined ? fail("internal") : { ok: true, value: view };
    } catch {
      return fail("internal");
    }
  }

  return {
    get: () => call({ method: "GET" }),
    put: (input: { provider: AiProvider; model: string; apiKey: string }) =>
      call({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: input.provider,
          model: input.model,
          api_key: input.apiKey,
        }),
      }),
    remove: () => call({ method: "DELETE" }),
  };
}

export type AiSettingsApi = ReturnType<typeof createAiSettingsApi>;
