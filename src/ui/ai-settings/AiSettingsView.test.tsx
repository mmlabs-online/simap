import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMPTY_AI_SETTING, type AiSettingView } from "@/lib/ai-settings";
import { apiErrorMessage } from "../copy/api";
import { aiSettingsCopy } from "../copy/ai-settings";
import { initialForm, type AiForm } from "./ai-settings-state";
import { AiSettingsView, isButton, keepFocus, type AiViewState } from "./AiSettingsView";

const noop = () => {};
const render = (state: AiViewState, access: "ok" | "forbidden" = "ok") =>
  renderToStaticMarkup(
    <AiSettingsView
      access={access}
      state={state}
      onRetry={noop}
      onProvider={noop}
      onModel={noop}
      onKey={noop}
      onKeyBlur={noop}
      onLoadModels={noop}
      onTest={noop}
      onSave={noop}
      onAskRemove={noop}
      onRemove={noop}
    />,
  );
const ready = (view: AiSettingView, patch: Partial<AiForm> = {}) =>
  render({ status: "ready", form: { ...initialForm(view), ...patch } });
const ON: AiSettingView = {
  provider: "anthropic",
  model: "claude-sonnet-4-5",
  configured: true,
  last4: "abcd",
  needs_reentry: false,
};

describe("AiSettingsView", () => {
  it("forbidden: no-access alert, no form", () => {
    const html = render({ status: "loading" }, "forbidden");
    expect(html).toContain(aiSettingsCopy.noAccess);
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<input");
  });

  it("load error: message and Retry", () => {
    const html = render({ status: "error", errorCode: "unavailable" });
    expect(html).toContain(apiErrorMessage("unavailable"));
    expect(html).toContain(aiSettingsCopy.retry);
  });

  it("not configured: Off, no saved key, no Remove", () => {
    const html = ready(EMPTY_AI_SETTING);
    expect(html).toContain(">Off<");
    expect(html).toContain(aiSettingsCopy.noKey);
    expect(html).not.toContain(aiSettingsCopy.remove);
  });

  it("configured: On, …abcd, key input empty and type=password, Remove shown", () => {
    const html = ready(ON);
    expect(html).toContain(">On<");
    expect(html).toContain("…abcd");
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="new-password"');
    expect(html).toContain('name="ai-provider-secret"');
    expect(html).toContain('data-1p-ignore="true"');
    expect(html).toContain('data-lpignore="true"');
    expect(html).toMatch(/<input[^>]*value=""/);
    expect(html).toContain(aiSettingsCopy.remove);
  });

  it("needs_reentry: exact copy and Off", () => {
    const html = ready({ ...ON, configured: false, needs_reentry: true });
    expect(html).toContain("API key needs re-entry");
    expect(html).toContain("(Off)");
    expect(html).toContain("…abcd");
  });

  it("form error code goes through apiErrorMessage", () => {
    const html = ready(ON, { status: "error", errorCode: "ai_keyring_unavailable" });
    expect(html).toContain(apiErrorMessage("ai_keyring_unavailable"));
  });

  it("provider source: labelled options, no defaults note", () => {
    const f = initialForm(ON);
    const html = ready(ON, {
      models: {
        ...f.models,
        source: "provider",
        options: [
          { id: "claude-x-1", label: "Claude X" },
          { id: "claude-y-1", label: "claude-y-1" },
        ],
      },
    });
    expect(html).toContain("Claude X (claude-x-1)");
    expect(html).toContain(">claude-y-1<");
    expect(html).toContain(aiSettingsCopy.modelsProvider);
    expect(html).not.toContain("built-in list");
  });

  it("curated without reason: built-in note; with reason: includes the message", () => {
    expect(ready(ON)).toContain(aiSettingsCopy.modelsCurated);
    const f = initialForm(ON);
    const html = ready(ON, { models: { ...f.models, reason: "ai_quota" } });
    expect(html).toContain(apiErrorMessage("ai_quota"));
    expect(html).toContain("built-in list");
  });

  it("test ok: status text; error: alert with message; testing: aria-busy", () => {
    expect(ready(ON, { test: { status: "ok", code: null } })).toContain(aiSettingsCopy.testOk);
    const err = ready(ON, { test: { status: "error", code: "ai_key_invalid" } });
    expect(err).toMatch(/role="alert"[^>]*>[^<]*The AI provider rejected/);
    const busy = ready(ON, { test: { status: "testing", code: null } });
    expect(busy).toContain('aria-busy="true"');
    expect(busy).toContain(aiSettingsCopy.testing);
  });

  it("models and test errors with ai_rate_limited show the api copy", () => {
    const f = initialForm(ON);
    const models = ready(ON, { models: { ...f.models, errorCode: "ai_rate_limited" } });
    expect(models).toContain(apiErrorMessage("ai_rate_limited"));
    const test = ready(ON, { test: { status: "error", code: "ai_rate_limited" } });
    expect(test).toContain(apiErrorMessage("ai_rate_limited"));
  });

  it("no usable key: Test and Load disabled, hint shown", () => {
    const html = ready(EMPTY_AI_SETTING);
    expect(html).toContain(aiSettingsCopy.noUsableKey);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Load models</);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Test connection</);
    const usable = ready(ON);
    expect(usable).not.toContain(aiSettingsCopy.noUsableKey);
    expect(usable).not.toMatch(/<button[^>]*disabled=""[^>]*>Test connection</);
  });

  it("busy: every control is disabled", () => {
    const f = initialForm(ON);
    const html = ready(ON, { apiKey: "x".repeat(24), models: { ...f.models, status: "loading" } });
    expect(html.match(/<select[^>]*disabled=""/g)).toHaveLength(2);
    expect(html).toMatch(/<input[^>]*disabled=""/);
    for (const label of ["Loading models…", "Test connection", "Save", "Remove key"]) {
      expect(html).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>${label}<`));
    }
  });
});

describe("key blur target", () => {
  it("a blur toward a button is flagged, a plain blur or another element is not", () => {
    expect(isButton({ tagName: "BUTTON" })).toBe(true);
    expect(isButton(null)).toBe(false);
    expect(isButton({ tagName: "INPUT" })).toBe(false);
  });
});

describe("keepFocus", () => {
  it("prevents the default mouse-down so the key field keeps focus", () => {
    let prevented = false;
    keepFocus({ preventDefault: () => (prevented = true) });
    expect(prevented).toBe(true);
  });
});
