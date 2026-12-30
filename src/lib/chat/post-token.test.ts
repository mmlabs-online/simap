import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPostTokenSource } from "./post-token";

function setup() {
  const onChallenge = vi.fn();
  const source = createPostTokenSource({ onChallenge });
  const start = vi.fn();
  const detach = source.attach({ start });
  return { source, start, detach, onChallenge };
}
/** The value of a settled promise, or "pending". */
const peek = async (p: Promise<string | null>) => {
  await Promise.resolve();
  return Promise.race([p, Promise.resolve("pending")]);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createPostTokenSource", () => {
  it("take without a driver is null at once", async () => {
    expect(await createPostTokenSource().take()).toBeNull();
  });
  it("warm then take returns that token once", async () => {
    const s = setup();
    s.source.warm();
    s.source.warm();
    s.source.token("a");
    s.source.warm();
    expect(s.start).toHaveBeenCalledTimes(1);
    expect(await s.source.take()).toBe("a");
    const next = s.source.take();
    expect(await peek(next)).toBe("pending");
    expect(s.start).toHaveBeenCalledTimes(2);
  });
  it("two takes start two runs", async () => {
    const s = setup();
    const a = s.source.take();
    const b = s.source.take();
    s.source.token("a");
    s.source.token("b");
    expect([await a, await b]).toEqual(["a", "b"]);
    expect(s.start).toHaveBeenCalledTimes(2);
  });
  it("take while pending waits for that run", async () => {
    const s = setup();
    s.source.warm();
    const p = s.source.take();
    s.source.token("a");
    expect(await p).toBe("a");
    expect(s.start).toHaveBeenCalledTimes(1);
  });
  it("a token older than 240 s is not used", async () => {
    const s = setup();
    s.source.warm();
    s.source.token("old");
    vi.advanceTimersByTime(240_000);
    const p = s.source.take();
    s.source.token("new");
    expect(await p).toBe("new");
    expect(s.start).toHaveBeenCalledTimes(2);
  });
  it("an expired callback drops the token", async () => {
    const s = setup();
    s.source.warm();
    s.source.token("old");
    s.source.expired();
    const p = s.source.take();
    expect(await peek(p)).toBe("pending");
    expect(s.start).toHaveBeenCalledTimes(2);
  });
  it("10 s without a token is null; an open challenge extends it to 120 s", async () => {
    const s = setup();
    const a = s.source.take();
    vi.advanceTimersByTime(10_000);
    expect(await a).toBeNull();
    const b = s.source.take();
    s.source.challenge(true);
    expect(s.onChallenge).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(119_999);
    expect(await peek(b)).toBe("pending");
    vi.advanceTimersByTime(1);
    expect(await b).toBeNull();
    expect(s.onChallenge).toHaveBeenLastCalledWith(false);
  });
  it("failure is null and the next take starts again", async () => {
    const s = setup();
    const a = s.source.take();
    s.source.failed();
    expect(await a).toBeNull();
    s.source.take();
    expect(s.start).toHaveBeenCalledTimes(2);
  });
  it("detach resolves a waiting take with null", async () => {
    const s = setup();
    const p = s.source.take();
    s.detach();
    expect(await p).toBeNull();
    expect(await s.source.take()).toBeNull();
  });
});
