import { describe, expect, it, vi } from "vitest";
import { CURATED_MODELS, EMPTY_AI_SETTING, type AiSettingView } from "@/lib/ai-settings";
import {
  applyModels,
  applyTest,
  canLoadModels,
  canManageAi,
  canSave,
  canTest,
  initialForm,
  modelOptions,
  runLoadModels,
  runRemove,
  runSave,
  runTest,
  selectProvider,
  setKey,
  setModel,
  shouldLoadOnBlur,
  startLoadModels,
  startTest,
} from "./ai-settings-state";

const VIEW: AiSettingView = {
  provider: "gemini",
  model: "gemini-9-custom",
  configured: true,
  last4: "abcd",
  needs_reentry: false,
};

describe("ai-settings-state", () => {
  it("admin only", () => {
    expect(canManageAi("admin")).toBe(true);
    expect(canManageAi("manager")).toBe(false);
    expect(canManageAi(null)).toBe(false);
  });

  it("init from view; empty view starts on the first Claude model", () => {
    expect(initialForm(EMPTY_AI_SETTING)).toMatchObject({
      provider: "anthropic",
      model: CURATED_MODELS.anthropic[0],
      apiKey: "",
    });
    expect(initialForm(VIEW)).toMatchObject({ provider: "gemini", model: "gemini-9-custom" });
  });

  it("a stored unlisted model is an extra option; a provider change resets the model", () => {
    const f = initialForm(VIEW);
    expect(modelOptions(f).map((o) => o.id)).toEqual([...CURATED_MODELS.gemini, "gemini-9-custom"]);
    const g = selectProvider(f, "anthropic");
    expect(g.model).toBe(CURATED_MODELS.anthropic[0]);
    expect(modelOptions(g).map((o) => o.id)).toEqual([...CURATED_MODELS.anthropic]);
  });

  it("canSave needs a model and a non-empty key", () => {
    const f = initialForm(VIEW);
    expect(canSave(f)).toBe(false);
    expect(canSave({ ...f, apiKey: "x".repeat(24) })).toBe(true);
    expect(canSave({ ...f, apiKey: "x".repeat(24), model: "" })).toBe(false);
    expect(canSave({ ...f, apiKey: "x".repeat(24), status: "saving" })).toBe(false);
  });

  it("the key is cleared after success and after failure", async () => {
    const f = { ...initialForm(EMPTY_AI_SETTING), apiKey: "x".repeat(24) };
    const ok = await runSave(
      f,
      vi.fn(async () => ({ ok: true as const, value: VIEW })),
    );
    expect(ok).toMatchObject({ apiKey: "", status: "saved" });
    const bad = await runSave(
      f,
      vi.fn(async () => ({ ok: false as const, code: "invalid_api_key" })),
    );
    expect(bad).toMatchObject({ apiKey: "", status: "error", errorCode: "invalid_api_key" });
    const rm = await runRemove(
      f,
      vi.fn(async () => ({ ok: true as const, value: EMPTY_AI_SETTING })),
    );
    expect(rm).toMatchObject({ apiKey: "", status: "removed", confirmRemove: false });
    const rmBad = await runRemove(
      f,
      vi.fn(async () => ({ ok: false as const, code: "unavailable" })),
    );
    expect(rmBad).toMatchObject({ apiKey: "", status: "error" });
  });

  it("initialForm: curated models for the provider, test idle", () => {
    const f = initialForm(VIEW);
    expect(f.models).toMatchObject({ provider: "gemini", source: "curated", reason: null });
    expect(f.models.options.map((o) => o.id)).toEqual([...CURATED_MODELS.gemini]);
    expect(f.test).toEqual({ status: "idle", code: null });
  });

  it("canTest / canLoadModels truth table", () => {
    const f = initialForm(VIEW);
    expect(canLoadModels(f)).toBe(true); // saved key usable for gemini
    expect(canTest(f)).toBe(true);
    expect(canTest({ ...f, model: "" })).toBe(false);
    expect(
      canLoadModels({ ...f, saved: { ...VIEW, needs_reentry: true, configured: false } }),
    ).toBe(false);
    expect(canLoadModels({ ...f, provider: "anthropic" })).toBe(false); // other provider
    expect(canLoadModels({ ...f, provider: "anthropic", apiKey: "k" })).toBe(true);
    expect(canLoadModels(initialForm(EMPTY_AI_SETTING))).toBe(false);
    expect(canTest(startTest(f))).toBe(false);
    expect(canLoadModels(startLoadModels(f))).toBe(false);
    expect(canSave({ ...startTest(f), apiKey: "x".repeat(24) })).toBe(false);
  });

  const LISTED = {
    provider: "gemini" as const,
    source: "provider" as const,
    models: [
      { id: "gemini-3-a", label: "A" },
      { id: "gemini-3-b", label: "B" },
    ],
  };
  const KEY = "x".repeat(24);

  it("runLoadModels and runTest keep apiKey on ok and on error", async () => {
    const f = { ...initialForm(VIEW), apiKey: KEY };
    for (const result of [
      { ok: true as const, value: LISTED },
      { ok: false as const, code: "unavailable" },
    ]) {
      const o = await runLoadModels(f, async () => result);
      expect(applyModels(startLoadModels(f), o).apiKey).toBe(KEY);
    }
    for (const result of [
      { ok: true as const, value: null },
      { ok: false as const, code: "ai_quota" },
    ]) {
      const o = await runTest(f, async () => result);
      expect(applyTest(startTest(f), o).apiKey).toBe(KEY);
    }
  });

  it("applyModels: provider source replaces options; model kept if listed or saved, else first", async () => {
    const f = { ...initialForm(VIEW), apiKey: KEY };
    const run = (form: typeof f) =>
      runLoadModels(form, async () => ({ ok: true as const, value: LISTED }));
    // saved model gemini-9-custom is not listed but is the saved one: kept
    let g = applyModels(startLoadModels(f), await run(f));
    expect(g.model).toBe("gemini-9-custom");
    expect(g.models).toMatchObject({ source: "provider", status: "idle", dirty: false });
    expect(modelOptions(g).map((o) => o.id)).toEqual([
      "gemini-3-a",
      "gemini-3-b",
      "gemini-9-custom",
    ]);
    const h = { ...f, model: "gemini-3-b" };
    expect(applyModels(startLoadModels(h), await run(h)).model).toBe("gemini-3-b");
    const i = { ...f, model: "gemini-2.5-pro" };
    expect(applyModels(startLoadModels(i), await run(i)).model).toBe("gemini-3-a");
  });

  it("applyModels: curated + reason stored; error keeps options and stores the code", async () => {
    const f = { ...initialForm(VIEW), apiKey: KEY };
    const cur = { ...LISTED, source: "curated" as const, reason: "ai_quota" };
    const g = applyModels(
      startLoadModels(f),
      await runLoadModels(f, async () => ({ ok: true as const, value: cur })),
    );
    expect(g.models).toMatchObject({ source: "curated", reason: "ai_quota" });
    const e = applyModels(
      startLoadModels(f),
      await runLoadModels(f, async () => ({ ok: false as const, code: "unavailable" })),
    );
    expect(e.models.options).toEqual(f.models.options);
    expect(e.models).toMatchObject({ status: "idle", errorCode: "unavailable" });
  });

  it("applyTest: ok / error code", async () => {
    const f = { ...initialForm(VIEW), apiKey: KEY };
    const ok = await runTest(f, async () => ({ ok: true as const, value: null }));
    expect(applyTest(startTest(f), ok).test).toEqual({ status: "ok", code: null });
    const bad = await runTest(f, async () => ({ ok: false as const, code: "ai_key_invalid" }));
    expect(applyTest(startTest(f), bad).test).toEqual({ status: "error", code: "ai_key_invalid" });
  });

  it("applyModels / applyTest ignore a result whose provider, key or model no longer match", async () => {
    const f = { ...initialForm(VIEW), apiKey: KEY };
    const m = await runLoadModels(f, async () => ({ ok: true as const, value: LISTED }));
    const t = await runTest(f, async () => ({ ok: true as const, value: null }));
    for (const cur of [selectProvider(f, "anthropic"), { ...f, apiKey: "y".repeat(24) }]) {
      expect(applyModels(cur, m)).toBe(cur);
      expect(applyTest(cur, t)).toBe(cur);
    }
    const other = { ...f, model: "gemini-3-a" };
    expect(applyTest(other, t)).toBe(other);
    expect(applyModels(other, m)).not.toBe(other); // model change does not matter for the list
  });

  it("selectProvider resets models and test; key and model changes clear the test result", () => {
    const f = {
      ...initialForm(VIEW),
      test: { status: "ok" as const, code: null },
      models: { ...initialForm(VIEW).models, source: "provider" as const },
    };
    const g = selectProvider(f, "anthropic");
    expect(g.models).toMatchObject({ provider: "anthropic", source: "curated" });
    expect(g.test.status).toBe("idle");
    expect(setKey(f, "abc")).toMatchObject({ test: { status: "idle" }, models: { dirty: true } });
    expect(setModel(f, "gemini-x").test.status).toBe("idle");
  });

  it("selectProvider clears the typed key", () => {
    const f = { ...initialForm(VIEW), apiKey: "x".repeat(24) };
    expect(selectProvider(f, "anthropic").apiKey).toBe("");
  });

  it("shouldLoadOnBlur: only for a dirty, non-empty key, not busy, and not heading to a button", () => {
    const base = { ...initialForm(VIEW), apiKey: "x".repeat(24) };
    const dirty = { ...base, models: { ...base.models, dirty: true } };
    expect(shouldLoadOnBlur(dirty, false)).toBe(true);
    expect(shouldLoadOnBlur(dirty, true)).toBe(false);
    expect(shouldLoadOnBlur(base, false)).toBe(false);
    expect(shouldLoadOnBlur({ ...dirty, apiKey: "" }, false)).toBe(false);
    expect(shouldLoadOnBlur({ ...dirty, status: "saving" }, false)).toBe(false);
  });
});
