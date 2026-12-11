import { CURATED_MODELS, type AiProvider, type AiSettingView } from "@/lib/ai-settings";
import { atLeastTier, type Tier } from "@/lib/tier";
import type { AiSettingsResult } from "./ai-settings-api";

/** Admins open the page (the API enforces it too). */
export function canManageAi(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

export type AiForm = {
  saved: AiSettingView;
  provider: AiProvider;
  model: string;
  /** Only ever in component state; cleared after every response. */
  apiKey: string;
  status: "idle" | "saving" | "removing" | "saved" | "removed" | "error";
  errorCode: string | null;
  confirmRemove: boolean;
};

export type AiJob = (f: AiForm) => Promise<AiForm>;

export function initialForm(view: AiSettingView): AiForm {
  const provider = view.provider ?? "anthropic";
  return {
    saved: view,
    provider,
    model: view.model ?? CURATED_MODELS[provider][0]!,
    apiKey: "",
    status: "idle",
    errorCode: null,
    confirmRemove: false,
  };
}

/** A provider change resets the model to that provider's first curated model. */
export function selectProvider(f: AiForm, provider: AiProvider): AiForm {
  if (provider === f.provider) return f;
  return { ...f, provider, model: CURATED_MODELS[provider][0]! };
}

/** The model options: the curated list, plus the stored model when it is not listed. */
export function modelOptions(f: AiForm): string[] {
  const list = [...CURATED_MODELS[f.provider]];
  if (f.saved.provider === f.provider && f.saved.model && !list.includes(f.saved.model)) {
    list.push(f.saved.model);
  }
  return list;
}

export const canSave = (f: AiForm): boolean =>
  f.status !== "saving" && f.status !== "removing" && f.model !== "" && f.apiKey !== "";

/** Runs the save; the key is cleared whatever the answer is. */
export async function runSave(
  f: AiForm,
  put: (i: {
    provider: AiProvider;
    model: string;
    apiKey: string;
  }) => Promise<AiSettingsResult<AiSettingView>>,
): Promise<AiForm> {
  const r = await put({ provider: f.provider, model: f.model, apiKey: f.apiKey });
  return r.ok
    ? { ...initialForm(r.value), status: "saved" }
    : { ...f, apiKey: "", status: "error", errorCode: r.code };
}

export async function runRemove(
  f: AiForm,
  remove: () => Promise<AiSettingsResult<AiSettingView>>,
): Promise<AiForm> {
  const r = await remove();
  return r.ok
    ? { ...initialForm(r.value), status: "removed" }
    : { ...f, apiKey: "", confirmRemove: false, status: "error", errorCode: r.code };
}
