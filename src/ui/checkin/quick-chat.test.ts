import { describe, expect, it, vi } from "vitest";
import { composerMode } from "@/lib/chat/composer";
import { createPostTokenSource } from "@/lib/chat/post-token";
import { postToRoom, quickChat } from "./quick-chat";

const make = (over: Record<string, unknown> = {}, tab: "chat" | "whos" = "chat") => {
  const order: string[] = [];
  const source = createPostTokenSource();
  vi.spyOn(source, "take").mockImplementation(async () => (order.push("take"), "tok"));
  const post = vi.fn(async () => (order.push("post"), { ok: true as const, value: {} }));
  const q = quickChat({
    composer: {
      mode: "compose",
      sending: false,
      check: { siteKey: "key", source, open: false },
      ...over,
    },
    post,
    tab,
    setTab: (t) => order.push(`tab:${t}`),
  });
  return { q, post, order, source };
};
const NO_CHECK = { check: { siteKey: null, source: createPostTokenSource(), open: false } };

describe("quickChat", () => {
  it.each(["hidden", "readOnly", "needsCheckin", "muted"])("gives no row in %s", (mode) => {
    expect(make({ mode }).q).toBeNull();
  });

  it("gives no row while the member is muted, also when checked in", () => {
    const mode = composerMode({ status: "ready", canPost: true, access: "member", muted: true });
    expect(make({ mode }).q).toBeNull();
  });

  it("switches to the Chat tab before it takes a token", async () => {
    const { q, order } = make({}, "whos");
    expect(await q!.takeToken!()).toBe("tok");
    await q!.post("room-b", "Hên quá!", "tok");
    expect(order).toEqual(["tab:chat", "take", "post"]);
  });

  it("without a check takes no token, and switches to the tab at the post", async () => {
    const { q, order, post } = make(NO_CHECK, "whos");
    expect(q!.takeToken).toBeNull();
    expect(q!.warm).toBeNull();
    await q!.post("room-b", "Hên quá!", null);
    expect(order).toEqual(["tab:chat", "post"]);
    expect(post).toHaveBeenCalledWith("room-b", "Hên quá!", [], null);
  });

  it("warms only on the Chat tab", () => {
    expect(make({}, "whos").q!.warm).toBeNull();
    const { q, source } = make();
    const warm = vi.spyOn(source, "warm");
    q!.warm!();
    expect(warm).toHaveBeenCalledTimes(1);
  });

  it("is busy while the composer sends", () => {
    expect(make({ sending: true }).q!.busy).toBe(true);
  });
});

describe("postToRoom", () => {
  const OK = { ok: true as const };
  const run = async (shownAfter: string, answer: { ok: boolean } = OK) => {
    let shown = "room-a";
    const apply = vi.fn();
    const r = await postToRoom(
      "room-b",
      async () => {
        shown = shownAfter;
        return answer;
      },
      () => shown,
      apply,
      () => {},
    );
    expect(r).toBe(answer);
    return apply.mock.calls.length;
  };

  it.each([
    ["chat_muted", 1],
    ["room_disabled", 0],
  ])(
    "a refusal %s asks for the list again %i time(s), also for another room",
    async (code, times) => {
      const muted = vi.fn();
      await postToRoom(
        "room-b",
        async () => ({ ok: false as const, code }),
        () => "room-a",
        () => {},
        muted,
      );
      expect(muted).toHaveBeenCalledTimes(times);
    },
  );

  it("applies an answer only when its room is the shown one by then", async () => {
    expect(await run("room-b")).toBe(1);
    expect(await run("room-a")).toBe(0);
    expect(await run("room-b", { ok: false })).toBe(0);
  });
});
