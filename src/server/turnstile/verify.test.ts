import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyChatToken } from "./verify";

const SECRET = "secret-canary-value-000000";
const TOKEN = "token-canary-value";
const fetchMock = vi.fn<typeof fetch>();
const log = vi.fn();

const answer = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValue(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
const good = { success: true, action: "chat-post", hostname: "simap.mmlabs.online" };
const verify = (over: { testSecret?: boolean; production?: boolean } = {}) =>
  verifyChatToken({
    secret: SECRET,
    token: TOKEN,
    testSecret: false,
    production: true,
    ...over,
  });

beforeEach(() => {
  fetchMock.mockReset();
  log.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(log);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("verifyChatToken", () => {
  it("ok needs success, action chat-post and an allowed hostname", async () => {
    answer(good);
    expect(await verify()).toBe("ok");
  });
  it("wrong or missing action is failed", async () => {
    for (const action of ["sign-in", undefined]) {
      answer({ ...good, action });
      expect(await verify()).toBe("failed");
    }
  });
  it("wrong or missing hostname is failed", async () => {
    for (const hostname of ["evil.example", "simap.mmlabs.online.evil.example", undefined]) {
      answer({ ...good, hostname });
      expect(await verify()).toBe("failed");
    }
  });
  it("a test secret skips action and hostname", async () => {
    answer({ success: true, hostname: "example.com" });
    expect(await verify({ testSecret: true, production: false })).toBe("ok");
  });
  it("a test secret does not skip them in production", async () => {
    answer({ success: true, hostname: "example.com" });
    expect(await verify({ testSecret: true })).toBe("failed");
  });
  it("below 500 the error codes decide, not the status", async () => {
    for (const [body, status, result] of [
      [{ success: false, "error-codes": ["invalid-input-response"] }, 400, "failed"],
      [{ success: false, "error-codes": ["invalid-input-secret"] }, 400, "unavailable"],
      [{ success: false }, 400, "unavailable"],
      [good, 400, "unavailable"],
      [
        { success: false, "error-codes": ["invalid-input-response", "internal-error"] },
        200,
        "unavailable",
      ],
    ] as const) {
      answer(body, status);
      expect(await verify()).toBe(result);
    }
  });
  it("logs secret_refused for a refused secret only", async () => {
    for (const [codes, logged] of [
      [["invalid-input-secret"], "secret_refused"],
      [["missing-input-secret"], "secret_refused"],
      [["internal-error"], "refused"],
    ] as const) {
      log.mockReset();
      answer({ success: false, "error-codes": codes });
      await verify();
      expect(JSON.parse(log.mock.calls[0]![0])).toEqual({ event: "chat_check", code: logged });
    }
  });
  it("invalid-input-response and timeout-or-duplicate are failed", async () => {
    for (const c of ["invalid-input-response", "timeout-or-duplicate"]) {
      answer({ success: false, "error-codes": [c] });
      expect(await verify()).toBe("failed");
    }
  });
  it("network error, timeout, 5xx, non-JSON, internal-error and a refused secret are unavailable", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await verify()).toBe("unavailable");
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await verify()).toBe("unavailable");
    answer(good, 502);
    expect(await verify()).toBe("unavailable");
    answer("<html>");
    expect(await verify()).toBe("unavailable");
    answer("null");
    expect(await verify()).toBe("unavailable");
    for (const c of ["internal-error", "invalid-input-secret", "bad-request"]) {
      answer({ success: false, "error-codes": [c] });
      expect(await verify()).toBe("unavailable");
    }
    expect(fetchMock.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
  });
  it("posts the secret and token in the body, never in the URL", async () => {
    answer(good);
    await verify();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init).toMatchObject({ method: "POST", redirect: "error", cache: "no-store" });
    expect(String(init!.body)).toBe(`secret=${SECRET}&response=${TOKEN}`);
  });
  it("no log line holds the secret or token", async () => {
    fetchMock.mockRejectedValueOnce(new Error(`boom ${SECRET} ${TOKEN}`));
    await verify();
    answer({ success: false, "error-codes": ["invalid-input-secret"] });
    await verify();
    expect(log).toHaveBeenCalledTimes(2);
    expect(String(log.mock.calls)).not.toContain(SECRET);
    expect(String(log.mock.calls)).not.toContain(TOKEN);
  });
  it("localhost is allowed only outside production", async () => {
    for (const hostname of ["localhost", "127.0.0.1"]) {
      answer({ ...good, hostname });
      expect(await verify()).toBe("failed");
      answer({ ...good, hostname });
      expect(await verify({ production: false })).toBe("ok");
    }
  });
});
