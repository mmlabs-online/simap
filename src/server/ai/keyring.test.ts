import { afterEach, describe, expect, it, vi } from "vitest";

const { loadKeyring } = await import("./keyring");

const K1 = Buffer.alloc(32, 1).toString("base64");

afterEach(() => vi.restoreAllMocks());

describe("loadKeyring", () => {
  it("unset -> null, silently", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(loadKeyring({} as NodeJS.ProcessEnv)).toBeNull();
    expect(err).not.toHaveBeenCalled();
  });

  it("malformed -> null and one {event, code} log without key text", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const env = { SIMAP_AI_KEYRING: `v1:${K1}zz` } as unknown as NodeJS.ProcessEnv;
    expect(loadKeyring(env)).toBeNull();
    expect(loadKeyring(env)).toBeNull();
    expect(err).toHaveBeenCalledTimes(1);
    expect(err.mock.calls[0]![0]).toBe('{"event":"ai_keyring","code":"malformed"}');
  });

  it("valid -> keyring with first entry current", () => {
    const env = {
      SIMAP_AI_KEYRING: `v2:${K1},v1:${K1}`,
    } as unknown as NodeJS.ProcessEnv;
    expect(loadKeyring(env)?.current).toBe("v2");
  });
});
