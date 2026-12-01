import { describe, expect, it } from "vitest";
import { createSendGuard, draftAfterSend } from "./sender";

describe("createSendGuard", () => {
  it("two runs before the first resolves call fn once", async () => {
    const g = createSendGuard();
    let calls = 0;
    let release!: () => void;
    const fn = () => {
      calls++;
      return new Promise<string>((r) => (release = () => r("x")));
    };
    const first = g.run(fn);
    const second = await g.run(fn);
    expect(second).toBeNull();
    release();
    expect(await first).toBe("x");
    expect(calls).toBe(1);
  });
  it("runs again after it settled, ok or throw", async () => {
    const g = createSendGuard();
    await expect(g.run(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await g.run(async () => 1)).toBe(1);
    expect(await g.run(async () => 2)).toBe(2);
  });
});

describe("draftAfterSend", () => {
  it("clears only an unchanged draft after success", () => {
    expect(draftAfterSend({ current: "hi", sent: "hi", ok: true })).toBe("");
    expect(draftAfterSend({ current: "hi!", sent: "hi", ok: true })).toBe("hi!");
    expect(draftAfterSend({ current: "hi", sent: "hi", ok: false })).toBe("hi");
  });
});
