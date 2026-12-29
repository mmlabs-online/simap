import { describe, expect, it, vi } from "vitest";
import { sendComposed, TEXT_AFTER_IMAGE_MS, type StepResult } from "./image-send";

function setup(
  over: { image?: StepResult[]; text?: StepResult[]; cancelled?: () => boolean } = {},
) {
  const log: string[] = [];
  const image = [...(over.image ?? [{ ok: true } as StepResult])];
  const text = [...(over.text ?? [{ ok: true } as StepResult])];
  let n = 0;
  const takeToken = vi.fn(async (): Promise<string | null> => `t${++n}`);
  const postImage = vi.fn(async (_token: string | null) => {
    log.push("image");
    return image.shift()!;
  });
  const postText = vi.fn(async (_token: string | null) => {
    log.push("text");
    return text.shift()!;
  });
  const sleep = vi.fn(async (ms: number) => {
    log.push(`sleep ${ms}`);
  });
  const onImagePosted = vi.fn(() => log.push("posted"));
  const run = (hasImage: boolean, hasText: boolean) =>
    sendComposed({
      hasImage,
      hasText,
      takeToken,
      postImage,
      postText,
      sleep,
      cancelled: over.cancelled ?? (() => false),
      onImagePosted,
    });
  return { run, log, takeToken, postImage, postText, sleep };
}

describe("sendComposed", () => {
  it("posts the image, then the text after the wait", async () => {
    const s = setup();
    const r = await s.run(true, true);
    expect(s.log).toEqual(["image", "posted", `sleep ${TEXT_AFTER_IMAGE_MS}`, "text"]);
    expect(r).toEqual({ imagePosted: true, text: "sent", error: null });
  });
  it("image only posts once", async () => {
    const s = setup();
    expect(await s.run(true, false)).toEqual({ imagePosted: true, text: "none", error: null });
    expect(s.postText).not.toHaveBeenCalled();
  });
  it("text only has no wait", async () => {
    const s = setup();
    await s.run(false, true);
    expect(s.sleep).not.toHaveBeenCalled();
  });
  it("a refused image sends no text", async () => {
    const s = setup({ image: [{ ok: false, code: "image_invalid" }] });
    expect(await s.run(true, true)).toEqual({
      imagePosted: false,
      text: "none",
      error: { stage: "image", code: "image_invalid" },
    });
    expect(s.postText).not.toHaveBeenCalled();
  });
  it("a refused text after the image reports stage text", async () => {
    const s = setup({ text: [{ ok: false, code: "room_disabled" }] });
    expect(await s.run(true, true)).toEqual({
      imagePosted: true,
      text: "failed",
      error: { stage: "text", code: "room_disabled" },
    });
  });
  it("one retry after a short 429", async () => {
    const s = setup({
      text: [{ ok: false, code: "too_many_messages", retryAfterS: 1 }, { ok: true }],
    });
    const r = await s.run(true, true);
    expect(s.sleep).toHaveBeenLastCalledWith(1100);
    expect(s.postText).toHaveBeenCalledTimes(2);
    expect(r.text).toBe("sent");
  });
  it("a second 429 is not retried again", async () => {
    const f: StepResult = { ok: false, code: "too_many_messages", retryAfterS: 1 };
    const s = setup({ text: [f, f] });
    const r = await s.run(true, true);
    expect(s.postText).toHaveBeenCalledTimes(2);
    expect(r.error).toEqual({ stage: "text", code: "too_many_messages", retryAfterS: 1 });
  });
  it("a long Retry-After is not retried", async () => {
    const s = setup({ text: [{ ok: false, code: "too_many_messages", retryAfterS: 3 }] });
    await s.run(true, true);
    expect(s.postText).toHaveBeenCalledTimes(1);
  });
  it("cancelled between steps sends no text", async () => {
    let c = false;
    const s = setup({ cancelled: () => c });
    s.postImage.mockImplementationOnce(async () => {
      c = true;
      return { ok: true };
    });
    const r = await s.run(true, true);
    expect(s.postText).not.toHaveBeenCalled();
    expect(r).toEqual({ imagePosted: true, text: "none", error: null });
  });
  it("image plus text takes two tokens", async () => {
    const s = setup();
    await s.run(true, true);
    expect(s.postImage).toHaveBeenCalledWith("t1");
    expect(s.postText).toHaveBeenCalledWith("t2");
  });
  it("the 429 retry takes a new token", async () => {
    const s = setup({
      text: [{ ok: false, code: "too_many_messages", retryAfterS: 1 }, { ok: true }],
    });
    await s.run(false, true);
    expect(s.postText.mock.calls).toEqual([["t1"], ["t2"]]);
  });
  it("chat_check_failed is not retried", async () => {
    const s = setup({ text: [{ ok: false, code: "chat_check_failed" }] });
    expect((await s.run(false, true)).text).toBe("failed");
    expect(s.takeToken).toHaveBeenCalledTimes(1);
    expect(s.postText).toHaveBeenCalledTimes(1);
  });
  it("cancelled while waiting for a token posts nothing", async () => {
    for (const hasImage of [true, false]) {
      let c = false;
      const s = setup({ cancelled: () => c });
      s.takeToken.mockImplementationOnce(async () => {
        c = true;
        return null;
      });
      await s.run(hasImage, true);
      expect(s.postImage).not.toHaveBeenCalled();
      expect(s.postText).not.toHaveBeenCalled();
    }
  });
});
