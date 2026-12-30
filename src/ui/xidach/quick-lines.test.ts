import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ChatResult } from "../checkin/chat-api";
import { createQuickLines, type QuickChat } from "./quick-lines";

const OK: ChatResult<unknown> = { ok: true, value: {} };
type Stub = QuickChat & { post: Mock<QuickChat["post"]> };
const chat = (over: Partial<Stub> = {}): Stub => ({
  post: vi.fn<QuickChat["post"]>(async () => OK),
  takeToken: null,
  warm: null,
  challenge: false,
  busy: false,
  ...over,
});
const refused = (code: string, retryAfterS?: number) =>
  chat({ post: vi.fn(async () => ({ ok: false as const, code, retryAfterS })) });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const setup = () => {
  const q = createQuickLines(() => {});
  const press = (c: QuickChat, line = "Hên quá!") => q.press(() => c, "room-b", line);
  return { q, press };
};

describe("quick lines", () => {
  it("posts one line per press to the round's room, and takes no second press for 3 s", async () => {
    const { q, press } = setup();
    const c = chat();
    void press(c);
    void press(c, "Xui ghê!");
    await wait(2999);
    await press(c, "Xui ghê!");
    expect(c.post.mock.calls).toEqual([["room-b", "Hên quá!", null]]);
    expect(q.state()).toEqual({
      waiting: false,
      locked: true,
      notice: { kind: "sent", line: "Hên quá!" },
    });
    await wait(1);
    expect(q.state()).toEqual({ waiting: false, locked: false, notice: null });
    await press(c, "Xui ghê!");
    expect(c.post).toHaveBeenCalledTimes(2);
  });

  it("takes no second press while a slow one is on its way, then shows it as sent for a moment", async () => {
    const { q, press } = setup();
    let answer: (r: ChatResult<unknown>) => void = () => {};
    const c = chat({ post: vi.fn(() => new Promise<ChatResult<unknown>>((r) => (answer = r))) });
    const first = press(c);
    await wait(10_000);
    await press(c);
    expect(c.post).toHaveBeenCalledTimes(1);
    expect(q.state()).toMatchObject({ waiting: true, locked: true, notice: null });
    answer(OK);
    await first;
    expect(q.state()).toMatchObject({ locked: false, notice: { kind: "sent" } });
    await wait(3000);
    expect(q.state().notice).toBeNull();
  });

  it.each([
    [20, 20_000],
    [1, 3000],
  ])("waits after a 429 of %i s for %i ms", async (retryAfterS, ms) => {
    const { q, press } = setup();
    await press(refused("too_many_messages", retryAfterS));
    await wait(ms - 1);
    expect(q.state().locked).toBe(true);
    await wait(1);
    expect(q.state().locked).toBe(false);
  });

  it("waits the full Retry-After of a 429 that comes long after the press", async () => {
    const { q, press } = setup();
    const c = refused("too_many_messages", 10);
    c.takeToken = () => new Promise((r) => void setTimeout(() => r("t"), 60_000));
    void press(c);
    await wait(60_000);
    expect(c.post).toHaveBeenCalledTimes(1);
    await wait(9999);
    expect(q.state().locked).toBe(true);
    await wait(1);
    expect(q.state().locked).toBe(false);
  });

  it.each([
    ["room_disabled", { kind: "refused", code: "room_disabled" }],
    ["unavailable", { kind: "lost" }],
    ["internal", { kind: "lost" }],
  ])("says %s, waits 3 s and never sends again", async (code, notice) => {
    const { q, press } = setup();
    const c = refused(code);
    await press(c);
    expect(q.state()).toEqual({ waiting: false, locked: true, notice });
    await wait(600_000);
    expect(c.post).toHaveBeenCalledTimes(1);
    expect(q.state()).toEqual({ waiting: false, locked: false, notice });
    q.clear();
    expect(q.state().notice).toBeNull();
  });

  it("takes one token and sends it", async () => {
    const takeToken = vi.fn(async () => "tok");
    const c = chat({ takeToken });
    await setup().press(c);
    expect(takeToken).toHaveBeenCalledTimes(1);
    expect(c.post).toHaveBeenCalledWith("room-b", "Hên quá!", "tok");
  });

  it("sends nothing when the check gives no token", async () => {
    const { q, press } = setup();
    const c = chat({ takeToken: async () => null });
    await press(c);
    await wait(600_000);
    expect(c.post).not.toHaveBeenCalled();
    expect(q.state().notice).toEqual({ kind: "noToken" });
  });

  it("takes no press while the composer sends", async () => {
    const c = chat({ busy: true });
    await setup().press(c);
    expect(c.post).not.toHaveBeenCalled();
  });

  it("sends with the newest post after the wait for a token, or the first one if the chat is gone", async () => {
    for (const later of [chat(), null]) {
      let give: (t: string) => void = () => {};
      const first = chat({ takeToken: () => new Promise<string>((r) => (give = r)) });
      let current: QuickChat | null = first;
      const press = createQuickLines(() => {}).press(() => current, "room-b", "Hên quá!");
      current = later;
      give("tok");
      await press;
      expect((later ?? first).post).toHaveBeenCalledWith("room-b", "Hên quá!", "tok");
    }
  });
});
