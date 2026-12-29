import { describe, expect, it, vi } from "vitest";
import { canCopyImage, copyImage, type ClipboardEnv } from "./clipboard";

class Item {
  constructor(readonly items: Record<string, Blob>) {}
}
const env = (o: { supports?: boolean; write?: () => Promise<void> } = {}): ClipboardEnv => ({
  ClipboardItem: Object.assign(
    class extends Item {},
    o.supports === undefined ? {} : { supports: () => o.supports! },
  ) as unknown as ClipboardEnv["ClipboardItem"],
  navigator: { clipboard: { write: o.write ?? (() => Promise.resolve()) } },
});

describe("copying a picture", () => {
  it("is hidden where the browser cannot copy images", () => {
    expect(canCopyImage(env())).toBe(true);
    expect(canCopyImage(env({ supports: true }))).toBe(true);
    expect(canCopyImage(env({ supports: false }))).toBe(false);
    expect(canCopyImage({ ...env(), ClipboardItem: undefined })).toBe(false);
    expect(canCopyImage({ ...env(), navigator: { clipboard: {} } })).toBe(false);
    expect(canCopyImage({})).toBe(false);
  });

  it("writes during the call and reports a refusal", async () => {
    const write = vi.fn(() => Promise.resolve());
    const done = copyImage(new Blob(["x"]), env({ write }));
    expect(write).toHaveBeenCalledTimes(1);
    expect(await done).toBe("ok");
    const refused = env({ write: () => Promise.reject(new Error("NotAllowedError")) });
    expect(await copyImage(new Blob(["x"]), refused)).toBe("failed");
    expect(await copyImage(new Blob(["x"]), {})).toBe("failed");
  });
});
