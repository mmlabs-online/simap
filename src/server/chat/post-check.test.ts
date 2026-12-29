import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const verifyChatToken = vi.fn();
vi.mock("@/server/turnstile/verify", () => ({
  verifyChatToken: (...a: unknown[]) => verifyChatToken(...a),
}));

const { checkChatPost, createCheckLimiter } = await import("./post-check");

const req = (token?: string) =>
  new Request("http://x", { headers: token === undefined ? {} : { "x-turnstile-token": token } });
const configure = (site: string, secret: string) => {
  vi.stubEnv("TURNSTILE_CHAT_SITE_KEY", site);
  vi.stubEnv("TURNSTILE_CHAT_SECRET", secret);
};
const enforce = () => configure("0x4AAAAAAAsitekey000001", "0x4AAAAAAAsecret00000000000001");

beforeEach(() => {
  verifyChatToken.mockReset();
  verifyChatToken.mockResolvedValue("ok");
  vi.spyOn(console, "error").mockImplementation(() => {});
  globalThis.__simapChatCheckLimiter = undefined;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("checkChatPost", () => {
  it("off and collect make no call", async () => {
    configure("", "");
    expect(await checkChatPost(req(), "o1", "s1")).toBeNull();
    configure("0x4AAAAAAAsitekey000001", "");
    expect(await checkChatPost(req("tok"), "o1", "s1")).toBeNull();
    expect(verifyChatToken).not.toHaveBeenCalled();
  });
  it("missing, oversized and non-ASCII headers are chat_check_required without a call", async () => {
    enforce();
    for (const t of [undefined, "", "a".repeat(2049), "tök"]) {
      expect(await checkChatPost(req(t), "o1", "s1")).toEqual({
        status: 422,
        code: "chat_check_required",
      });
    }
    expect(verifyChatToken).not.toHaveBeenCalled();
    expect(await checkChatPost(req("a".repeat(2048)), "o1", "s1")).toBeNull();
  });
  it("broken is 503 without a call", async () => {
    configure("", "0x4AAAAAAAsecret00000000000001");
    expect(await checkChatPost(req("tok"), "o1", "s1")).toEqual({
      status: 503,
      code: "chat_check_unavailable",
    });
    expect(verifyChatToken).not.toHaveBeenCalled();
  });
  it("the 31st check in a minute is 429 with Retry-After and no call", async () => {
    enforce();
    vi.useFakeTimers({ now: 0 });
    for (let i = 0; i < 30; i++) expect(await checkChatPost(req("tok"), "o1", "s1")).toBeNull();
    vi.setSystemTime(10_000);
    expect(await checkChatPost(req("tok"), "o1", "s1")).toEqual({
      status: 429,
      code: "too_many_messages",
      retryAfterS: 50,
    });
    expect(verifyChatToken).toHaveBeenCalledTimes(30);
  });
  it("the limit is per org and member and frees after the window", () => {
    let t = 0;
    const l = createCheckLimiter(() => t);
    for (let i = 0; i < 30; i++) l.take("o1", "s1");
    expect(l.take("o1", "s1")).toBe(60);
    expect(l.take("o1", "s2")).toBe(0);
    expect(l.take("o2", "s1")).toBe(0);
    t = 60_000;
    l.prune();
    expect(l.take("o1", "s1")).toBe(0);
  });
  it("failed and unavailable map to 422 and 503", async () => {
    enforce();
    verifyChatToken.mockResolvedValueOnce("failed").mockResolvedValueOnce("unavailable");
    expect(await checkChatPost(req("tok"), "o1", "s1")).toEqual({
      status: 422,
      code: "chat_check_failed",
    });
    expect(await checkChatPost(req("tok"), "o1", "s1")).toEqual({
      status: 503,
      code: "chat_check_unavailable",
    });
  });
});
