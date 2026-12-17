import { describe, expect, it } from "vitest";
import { presentCells } from "@/lib/sprites/wardrobe-sheet-frames";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { createWardrobeSheets, type SheetPixels } from "./wardrobe-sheets";

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function pixelsOf(slot: "top" | "face" | "pet", opaque = true): SheetPixels {
  const t = wardrobeTemplate(slot);
  const data = new Uint8ClampedArray(t.width * t.height * 4);
  if (opaque) {
    const [x, y] = t.cells[0].rect;
    data[(y * t.width + x) * 4 + 3] = 255;
  }
  return { width: t.width, height: t.height, data };
}

function setup(over: { decodePixels?: (b: Blob) => Promise<SheetPixels | null> } = {}) {
  const loads: { id: string; resolve: (b: Blob | null) => void; reject: (e: unknown) => void }[] =
    [];
  const log = { created: [] as string[], revoked: [] as string[], changes: 0, active: 0, peak: 0 };
  const sheets = createWardrobeSheets({
    load: (id) => {
      log.active++;
      log.peak = Math.max(log.peak, log.active);
      return new Promise((resolve, reject) => loads.push({ id, resolve, reject })).finally(
        () => log.active--,
      ) as Promise<Blob | null>;
    },
    create: () => {
      const u = `blob:${log.created.length}`;
      log.created.push(u);
      return u;
    },
    revoke: (u) => log.revoked.push(u),
    loadImage: async () => ({}) as CanvasImageSource,
    decodePixels: over.decodePixels ?? (async () => pixelsOf("face")),
    onChange: () => log.changes++,
  });
  return { sheets, loads, log };
}
const e = (id: string, version = 0, slot: "top" | "face" | "pet" = "face") => ({
  id,
  version,
  slot,
});
const blob = () => new Blob(["x"]);

describe("wardrobe-sheets", () => {
  it("one request per {id, version}: repeated and concurrent want share one load", async () => {
    const { sheets, loads } = setup();
    sheets.want([e("a")]);
    sheets.want([e("a"), e("a")]);
    await flush();
    expect(loads).toHaveLength(1);
    loads[0].resolve(blob());
    await flush();
    sheets.want([e("a")]);
    await flush();
    expect(loads).toHaveLength(1);
  });

  it("at most 4 loads in flight; the queue drains as they settle", async () => {
    const { sheets, loads, log } = setup();
    sheets.want(["a", "b", "c", "d", "e", "f"].map((id) => e(id)));
    await flush();
    expect(loads).toHaveLength(4);
    loads[0].resolve(blob());
    await flush();
    expect(loads).toHaveLength(5);
    for (const l of loads.slice(1)) l.resolve(blob());
    await flush();
    loads[5].resolve(blob());
    await flush();
    expect(log.peak).toBeLessThanOrEqual(4);
    expect(sheets.get("f", 0)).toMatchObject({ present: expect.any(Set) });
  });

  it("get(id, otherVersion) is null until that version is ready", async () => {
    const { sheets, loads } = setup();
    sheets.want([e("a", 1)]);
    await flush();
    loads[0].resolve(blob());
    await flush();
    expect(sheets.get("a", 1)).not.toBeNull();
    expect(sheets.get("a", 2)).toBeNull();
    expect(sheets.get("a", 0)).toBeNull();
  });

  it("a new version loads again and the old object URL is revoked", async () => {
    const { sheets, loads, log } = setup();
    sheets.want([e("a", 0)]);
    await flush();
    loads[0].resolve(blob());
    await flush();
    sheets.want([e("a", 1)]);
    await flush();
    expect(loads).toHaveLength(2);
    expect(log.revoked).toEqual(["blob:0"]);
    expect(sheets.get("a", 0)).toBeNull();
    expect(sheets.get("a", 1)).toBe("loading");
  });

  it("a late result of a replaced version is ignored and its URL revoked", async () => {
    const { sheets, loads, log } = setup();
    sheets.want([e("a", 0)]);
    sheets.want([e("a", 1)]);
    await flush();
    loads[1].resolve(blob());
    await flush();
    loads[0].resolve(blob());
    await flush();
    expect(sheets.get("a", 0)).toBeNull();
    expect(sheets.get("a", 1)).toMatchObject({ present: expect.any(Set) });
    expect(log.revoked).toEqual(["blob:1"]);
  });

  it("load, loadImage or decodePixels failure gives failed; a blob that is not a decodable PNG gives failed", async () => {
    const a = setup();
    a.sheets.want([e("a"), e("b")]);
    await flush();
    a.loads[0].resolve(null);
    a.loads[1].reject(new Error("net"));
    await flush();
    expect(a.sheets.get("a", 0)).toBe("failed");
    expect(a.sheets.get("b", 0)).toBe("failed");

    const bad = setup({
      decodePixels: async () => {
        throw new Error("not a png");
      },
    });
    bad.sheets.want([e("a")]);
    await flush();
    bad.loads[0].resolve(blob());
    await flush();
    expect(bad.sheets.get("a", 0)).toBe("failed");

    const unreadable = setup({ decodePixels: async () => null });
    unreadable.sheets.want([e("a")]);
    await flush();
    unreadable.loads[0].resolve(blob());
    await flush();
    expect(unreadable.sheets.get("a", 0)).toBe("failed");
  });

  it("a failed key stays failed on later want calls; drop(id) or a new version clears it", async () => {
    const { sheets, loads } = setup();
    sheets.want([e("a")]);
    await flush();
    loads[0].resolve(null);
    await flush();
    sheets.want([e("a")]);
    await flush();
    expect(loads).toHaveLength(1);
    expect(sheets.get("a", 0)).toBe("failed");
    sheets.drop("a");
    expect(sheets.get("a", 0)).toBeNull();
    sheets.want([e("a")]);
    await flush();
    expect(loads).toHaveLength(2);
    loads[1].resolve(null);
    await flush();
    sheets.want([e("a", 1)]);
    await flush();
    expect(sheets.get("a", 0)).toBeNull();
    expect(sheets.get("a", 1)).toBe("loading");
  });

  it("decoded size different from wardrobeTemplate(slot) is a failure", async () => {
    const { sheets, loads } = setup({ decodePixels: async () => pixelsOf("top") });
    sheets.want([e("a", 0, "face")]);
    await flush();
    loads[0].resolve(blob());
    await flush();
    expect(sheets.get("a", 0)).toBe("failed");
  });

  it("a pet entry is checked against the pet template size", async () => {
    const ok = setup({ decodePixels: async () => pixelsOf("pet") });
    ok.sheets.want([e("a", 0, "pet")]);
    await flush();
    ok.loads[0].resolve(blob());
    await flush();
    expect(ok.sheets.get("a", 0)).toMatchObject({ present: expect.anything() });
    const bad = setup({ decodePixels: async () => pixelsOf("top") });
    bad.sheets.want([e("b", 0, "pet")]);
    await flush();
    bad.loads[0].resolve(blob());
    await flush();
    expect(bad.sheets.get("b", 0)).toBe("failed");
  });

  it("image and present publish together: get is loading until both are set; one onChange per key", async () => {
    const { sheets, loads, log } = setup();
    sheets.want([e("a")]);
    await flush();
    expect(sheets.get("a", 0)).toBe("loading");
    loads[0].resolve(blob());
    await flush();
    const ready = sheets.get("a", 0);
    expect(ready).toMatchObject({ image: {}, present: expect.any(Set) });
    expect(log.changes).toBe(1);
  });

  it("present equals presentCells(slot, pixels)", async () => {
    const { sheets, loads } = setup();
    sheets.want([e("a")]);
    await flush();
    loads[0].resolve(blob());
    await flush();
    const ready = sheets.get("a", 0) as unknown as { present: Set<string> };
    expect([...ready.present]).toEqual([...presentCells("face", pixelsOf("face"))]);
    expect(ready.present.size).toBe(1);
  });

  it("dispose revokes URLs and ignores late results", async () => {
    const { sheets, loads, log } = setup();
    sheets.want([e("a"), e("b")]);
    await flush();
    loads[0].resolve(blob());
    await flush();
    sheets.dispose();
    expect(log.revoked).toEqual(["blob:0"]);
    loads[1].resolve(blob());
    await flush();
    expect(log.revoked).toEqual(["blob:0", "blob:1"]);
    expect(log.changes).toBe(1);
    expect(sheets.get("b", 0)).toBeNull();
  });
});
