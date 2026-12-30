import { describe, expect, it, vi } from "vitest";
import type { TurnstileApi, TurnstileRenderOptions } from "../auth/turnstile";
import { createChatCheck } from "./chat-check";

function setup() {
  const log: string[] = [];
  let options: TurnstileRenderOptions | undefined;
  const api: TurnstileApi = {
    render: vi.fn((_el, o) => {
      options = o;
      log.push("render");
      return "w1";
    }),
    execute: vi.fn(() => void log.push("execute")),
    reset: vi.fn(() => void log.push("reset")),
    remove: vi.fn(() => void log.push("remove")),
  };
  const load = vi.fn(async () => api);
  const events = { token: vi.fn(), failed: vi.fn(), expired: vi.fn(), challenge: vi.fn() };
  const check = createChatCheck({
    siteKey: "site",
    element: {} as HTMLElement,
    events,
    theme: "light",
    load,
  });
  return { check, api, load, events, log, options: () => options! };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("createChatCheck", () => {
  it("renders once with action chat-post, execute and interaction-only", async () => {
    const s = setup();
    s.check.start();
    s.check.start(); // still loading
    await flush();
    expect(s.log).toEqual(["render", "execute"]);
    expect(s.options()).toMatchObject({
      sitekey: "site",
      action: "chat-post",
      execution: "execute",
      appearance: "interaction-only",
      retry: "never",
    });
    s.options().callback("tok");
    s.options()["before-interactive-callback"]!();
    s.options()["error-callback"]();
    expect(s.events.token).toHaveBeenCalledWith("tok");
    expect(s.events.challenge).toHaveBeenCalledWith(true);
    expect(s.events.failed).toHaveBeenCalled();
  });
  it("a second start resets, then executes", async () => {
    const s = setup();
    s.check.start();
    await flush();
    s.check.start();
    expect(s.log).toEqual(["render", "execute", "reset", "execute"]);
    expect(s.load).toHaveBeenCalledTimes(1);
  });
  it("a failed script load reports failure and the next start loads again", async () => {
    const s = setup();
    s.load.mockRejectedValueOnce(new Error("turnstile_load_failed"));
    s.check.start();
    await flush();
    expect(s.events.failed).toHaveBeenCalledTimes(1);
    s.check.start();
    await flush();
    expect(s.load).toHaveBeenCalledTimes(2);
    expect(s.log).toEqual(["render", "execute"]);
  });
  it("dispose removes the widget; a load that finishes later renders nothing", async () => {
    const s = setup();
    s.check.start();
    await flush();
    s.check.dispose();
    expect(s.api.remove).toHaveBeenCalledWith("w1");
    const late = setup();
    late.check.start();
    late.check.dispose();
    await flush();
    expect(late.api.render).not.toHaveBeenCalled();
  });
});
