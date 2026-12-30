import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PostTokenSource } from "@/lib/chat/post-token";
import { useChatComposer } from "./useChatComposer";

/** The hook as one render gives it: the node tests run no effects. */
function setup(muted: boolean) {
  const tokens = { warm: vi.fn(), take: vi.fn(async () => "tok") };
  const post = vi.fn(async () => ({ ok: true as const, value: {} }));
  let out!: ReturnType<typeof useChatComposer>;
  const Probe = () => {
    out = useChatComposer({
      roomId: "r1",
      post,
      postImage: post,
      onNotCheckedIn: () => {},
      tokens: tokens as unknown as PostTokenSource,
      muted,
    });
    return null;
  };
  renderToStaticMarkup(<Probe />);
  out.setDraft("hi");
  return { composer: out, tokens, post };
}

describe("useChatComposer muted (PRE-08)", () => {
  it("send() takes no security token and posts nothing", async () => {
    const { composer, tokens, post } = setup(true);
    await composer.send();
    expect(tokens.take).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });
  it("not muted: one token, one post", async () => {
    const { composer, tokens, post } = setup(false);
    await composer.send();
    expect(tokens.take).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
