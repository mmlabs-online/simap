import { afterEach, describe, expect, it, vi } from "vitest";
import { getChatCheckConfig, loadChatCheckConfig } from "./config";

const SITE = "0x4AAAAAAAsitekey000001";
const SECRET = "0x4AAAAAAAsecretcanary0000000000001";
const TEST_SITE = "3x00000000000000000000FF";
const TEST_SECRET = "1x0000000000000000000000000000000AA";

const load = (site?: string, secret?: string, NODE_ENV = "production") =>
  loadChatCheckConfig({ TURNSTILE_CHAT_SITE_KEY: site, TURNSTILE_CHAT_SECRET: secret, NODE_ENV });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  globalThis.__simapChatCheckConfigLogged = undefined;
});

describe("chat check config", () => {
  it("classifies every row of the env table", () => {
    expect(load().mode).toBe("off");
    expect(load("", "").invalid).toEqual([]);
    expect(load(SITE)).toEqual({ mode: "collect", siteKey: SITE, invalid: [] });
    expect(load(SITE, SECRET)).toEqual({
      mode: "enforce",
      siteKey: SITE,
      secret: SECRET,
      testSecret: false,
      invalid: [],
    });
    expect(load("bad key")).toMatchObject({ mode: "off", invalid: ["TURNSTILE_CHAT_SITE_KEY"] });
    expect(load(undefined, SECRET).mode).toBe("broken");
    expect(load("bad key", SECRET).mode).toBe("broken");
    expect(load(SITE, "short").mode).toBe("broken");
  });
  it("a Cloudflare test key is malformed in production and valid in development", () => {
    expect(load(TEST_SITE).mode).toBe("off");
    expect(load(TEST_SITE, SECRET).mode).toBe("broken");
    expect(load(SITE, TEST_SECRET).mode).toBe("broken");
    for (const k of ["1x00000000000000000000AA", "2x00000000000000000000AB"]) {
      expect(load(k).mode).toBe("off");
    }
    expect(load(TEST_SITE, TEST_SECRET, "development")).toMatchObject({
      mode: "enforce",
      testSecret: true,
    });
  });
  it("errors and the log name variables, never values", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("TURNSTILE_CHAT_SITE_KEY", "");
    vi.stubEnv("TURNSTILE_CHAT_SECRET", SECRET);
    expect(getChatCheckConfig().mode).toBe("broken");
    expect(log.mock.calls[0]![0]).toContain("TURNSTILE_CHAT_SITE_KEY");
    expect(String(log.mock.calls)).not.toContain(SECRET);
  });
  it("logs a bad config once", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("TURNSTILE_CHAT_SITE_KEY", "bad key");
    getChatCheckConfig();
    getChatCheckConfig();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
