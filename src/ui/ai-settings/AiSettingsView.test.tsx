import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMPTY_AI_SETTING, type AiSettingView } from "@/lib/ai-settings";
import { apiErrorMessage } from "../copy/api";
import { aiSettingsCopy } from "../copy/ai-settings";
import { initialForm, type AiForm } from "./ai-settings-state";
import { AiSettingsView, type AiViewState } from "./AiSettingsView";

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
});
