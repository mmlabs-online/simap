import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createPlaybackStore, createRoomQueue } = await import("./playback-store");

describe("playback store", () => {
  it("keys by org and room: two orgs with the same room id stay apart", () => {
    const s = createPlaybackStore();
    s.set("o1", "r", { status: "stopped", resumeTrackId: "a" });
    expect(s.get("o2", "r")).toBeUndefined();
    expect(s.get("o1", "r")).toEqual({ status: "stopped", resumeTrackId: "a" });
    expect(s.delete("o1", "r")).toEqual({ status: "stopped", resumeTrackId: "a" });
    expect(s.size()).toBe(0);
  });
});

describe("room queue", () => {
  const gate = () => {
    let open!: () => void;
    const p = new Promise<void>((r) => (open = r));
    return { p, open };
  };
  it("runs one key serially and different keys concurrently", async () => {
    const q = createRoomQueue();
    const log: string[] = [];
    const g = gate();
    const a1 = q.run("k", async () => {
      log.push("a1 start");
      await g.p;
      log.push("a1 end");
    });
    const a2 = q.run("k", async () => void log.push("a2"));
    const b = q.run("other", async () => void log.push("b"));
    await b;
    expect(log).toEqual(["a1 start", "b"]);
    g.open();
    await Promise.all([a1, a2]);
    expect(log).toEqual(["a1 start", "b", "a1 end", "a2"]);
  });
  it("frees the map entry after the tail settles", async () => {
    const q = createRoomQueue();
    await q.run("k", async () => 1);
    await new Promise((r) => setTimeout(r, 0));
    expect(q.size()).toBe(0);
  });
  it("a rejected task does not block the next", async () => {
    const q = createRoomQueue();
    const bad = q.run("k", async () => {
      throw new Error("x");
    });
    await expect(bad).rejects.toThrow("x");
    await expect(q.run("k", async () => 7)).resolves.toBe(7);
  });
});
