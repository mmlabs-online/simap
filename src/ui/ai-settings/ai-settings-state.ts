import {
  CURATED_MODELS,
  type AiModelList,
  type AiProvider,
  type AiSettingView,
} from "@/lib/ai-settings";
import type { AiModelOption } from "@/lib/ai/models";
import { atLeastTier, type Tier } from "@/lib/tier";
import type { AiSettingsResult } from "./ai-settings-api";

/** Admins open the page (the API enforces it too). */
export function canManageAi(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

export type AiModelsState = {
  provider: AiProvider;
  options: AiModelOption[];
  source: "provider" | "curated";
  reason: string | null;
  status: "idle" | "loading";
  errorCode: string | null;
  /** A key was typed since the last load; drives the load-on-blur trigger. */
  dirty: boolean;
};

export type AiTestState = { status: "idle" | "testing" | "ok" | "error"; code: string | null };

export type AiForm = {
  saved: AiSettingView;
  provider: AiProvider;
  model: string;
  /** Only ever in component state; kept after model-list and test responses, cleared by Save (any outcome) and Remove. */
  apiKey: string;
  models: AiModelsState;
  test: AiTestState;
  status: "idle" | "saving" | "removing" | "saved" | "removed" | "error";
  errorCode: string | null;
  confirmRemove: boolean;
};

/** A load or test job: resolves to a function that applies its answer to the latest form. */
export type AiCall = (f: AiForm) => Promise<(latest: AiForm) => AiForm>;

export type AiJob = (f: AiForm) => Promise<AiForm>;

const curatedState = (provider: AiProvider): AiModelsState => ({
  provider,
  options: CURATED_MODELS[provider].map((id) => ({ id, label: id })),
  source: "curated",
  reason: null,
  status: "idle",
  errorCode: null,
  dirty: false,
});
const IDLE_TEST: AiTestState = { status: "idle", code: null };

export function initialForm(view: AiSettingView): AiForm {
  const provider = view.provider ?? "anthropic";
  return {
    saved: view,
    provider,
    model: view.model ?? CURATED_MODELS[provider][0]!,
    apiKey: "",
    models: curatedState(provider),
    test: IDLE_TEST,
    status: "idle",
    errorCode: null,
    confirmRemove: false,
  };
}

/** A provider change resets the model to that provider's first curated model, the list to curated, the test and the typed key (it belongs to the other provider). */
export function selectProvider(f: AiForm, provider: AiProvider): AiForm {
  if (provider === f.provider) return f;
  return {
    ...f,
    provider,
    model: CURATED_MODELS[provider][0]!,
    apiKey: "",
    models: curatedState(provider),
    test: IDLE_TEST,
  };
}

/** Typing a key clears the test result and marks the list as due for a load on blur. */
export const setKey = (f: AiForm, apiKey: string): AiForm => ({
  ...f,
  apiKey,
  test: IDLE_TEST,
  models: { ...f.models, dirty: true },
});

export const setModel = (f: AiForm, model: string): AiForm => ({ ...f, model, test: IDLE_TEST });

/** The model options: the current list, plus the stored model when it is not listed. Never empty. */
export function modelOptions(f: AiForm): AiModelOption[] {
  const list = [...f.models.options];
  const stored = f.saved.model;
  if (f.saved.provider === f.provider && stored && !list.some((o) => o.id === stored)) {
    list.push({ id: stored, label: stored });
  }
  return list;
}

export const isBusy = (f: AiForm): boolean =>
  f.status === "saving" ||
  f.status === "removing" ||
  f.models.status === "loading" ||
  f.test.status === "testing";

/** A typed key, or a saved key that works for the selected provider. */
export const keyUsable = (f: AiForm): boolean =>
  f.apiKey !== "" ||
  (f.saved.configured && !f.saved.needs_reentry && f.saved.provider === f.provider);

export const canLoadModels = (f: AiForm): boolean => !isBusy(f) && keyUsable(f);
export const canTest = (f: AiForm): boolean => canLoadModels(f) && f.model !== "";

export const canSave = (f: AiForm): boolean => !isBusy(f) && f.model !== "" && f.apiKey !== "";

/** Load the list when the key field loses focus, unless focus moves to a button that acts on its own. */
export const shouldLoadOnBlur = (f: AiForm, toButton: boolean): boolean =>
  !toButton && f.models.dirty && f.apiKey !== "" && !isBusy(f);

export const startLoadModels = (f: AiForm): AiForm => ({
  ...f,
  models: { ...f.models, status: "loading", errorCode: null },
});
export const startTest = (f: AiForm): AiForm => ({ ...f, test: { status: "testing", code: null } });

type Req = { provider: AiProvider; apiKey: string; model: string };
const reqOf = (f: AiForm): Req => ({ provider: f.provider, apiKey: f.apiKey, model: f.model });
const sameReq = (f: AiForm, r: Req, withModel: boolean): boolean =>
  f.provider === r.provider && f.apiKey === r.apiKey && (!withModel || f.model === r.model);

export type ModelsOutcome = { req: Req; result: AiSettingsResult<AiModelList> };
export type TestOutcome = { req: Req; result: AiSettingsResult<null> };

export async function runLoadModels(
  f: AiForm,
  list: (i: { provider: AiProvider; apiKey?: string }) => Promise<AiSettingsResult<AiModelList>>,
): Promise<ModelsOutcome> {
  return { req: reqOf(f), result: await list({ provider: f.provider, apiKey: f.apiKey }) };
}

export async function runTest(
  f: AiForm,
  test: (i: {
    provider: AiProvider;
    model: string;
    apiKey?: string;
  }) => Promise<AiSettingsResult<null>>,
): Promise<TestOutcome> {
  return {
    req: reqOf(f),
    result: await test({ provider: f.provider, model: f.model, apiKey: f.apiKey }),
  };
}

/** Applies a model-list answer; dropped when the provider or key changed meanwhile. Never touches `apiKey`. */
export function applyModels(current: AiForm, o: ModelsOutcome): AiForm {
  if (!sameReq(current, o.req, false)) return current;
  const r = o.result;
  if (!r.ok) {
    return {
      ...current,
      models: { ...current.models, status: "idle", errorCode: r.code, dirty: false },
    };
  }
  const options = r.value.models;
  const keep =
    options.some((m) => m.id === current.model) ||
    (current.saved.provider === current.provider && current.saved.model === current.model);
  return {
    ...current,
    model: keep ? current.model : options[0]!.id,
    models: {
      provider: current.provider,
      options,
      source: r.value.source,
      reason: r.value.reason ?? null,
      status: "idle",
      errorCode: null,
      dirty: false,
    },
  };
}

/** Applies a test answer; dropped when the provider, key or model changed meanwhile. */
export function applyTest(current: AiForm, o: TestOutcome): AiForm {
  if (!sameReq(current, o.req, true)) return current;
  return {
    ...current,
    test: o.result.ok ? { status: "ok", code: null } : { status: "error", code: o.result.code },
  };
}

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
