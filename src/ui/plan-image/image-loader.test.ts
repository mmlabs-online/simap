import { describe, expect, it, vi } from "vitest";
import { createPlanImageLoader } from "./image-loader";

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(
  over: {
    load?: (id: string) => Promise<Blob | null>;
    decode?: (u: string) => Promise<CanvasImageSource | null>;
  } = {},
) {
  let n = 0;
  const revoked: string[] = [];
  const onChange = vi.fn();
  const load = vi.fn(over.load ?? (async () => new Blob(["x"])));
  const decode = vi.fn(
    over.decode ??
      (async () => ({ naturalWidth: 800, naturalHeight: 600 }) as unknown as CanvasImageSource),
  );
  const loader = createPlanImageLoader({
    load,
    create: () => `blob:${++n}`,
    revoke: (u) => void revoked.push(u),
    decode,
    onChange,
  });
  return { loader, revoked, onChange, load, decode };
}

describe("createPlanImageLoader", () => {
  it("loads once per (room, version), decodes, reports ready with natural size", async () => {
    const s = setup();
    s.loader.sync("r1", 1);
    expect(s.loader.state().status).toBe("loading");
    await flush();
    expect(s.loader.state()).toMatchObject({ status: "ready", width: 800, height: 600 });
    s.loader.sync("r1", 1);
    await flush();
    expect(s.load).toHaveBeenCalledTimes(1);
    expect(s.decode).toHaveBeenCalledWith("blob:1");
  });
  it("version change revokes the old URL and loads again; null version → none and revoke", async () => {
    const s = setup();
    s.loader.sync("r1", 1);
    await flush();
    s.loader.sync("r1", 2);
    expect(s.revoked).toEqual(["blob:1"]);
    await flush();
    expect(s.load).toHaveBeenCalledTimes(2);
    expect(s.loader.state().status).toBe("ready");
    s.loader.sync("r1", null);
    expect(s.revoked).toEqual(["blob:1", "blob:2"]);
    expect(s.loader.state().status).toBe("none");
  });
  it("a late response for an old version is revoked and ignored", async () => {
    const gates: (() => void)[] = [];
    const s = setup({
      decode: (u) =>
        new Promise((res) =>
          gates.push(() =>
            res({
              naturalWidth: u === "blob:1" ? 1 : 2,
              naturalHeight: 1,
            } as unknown as CanvasImageSource),
          ),
        ),
    });
    s.loader.sync("r1", 1);
    await flush();
    s.loader.sync("r1", 2);
    await flush();
    gates[1]();
    await flush();
    gates[0]();
    await flush();
    expect(s.revoked).toEqual(["blob:1"]);
    expect(s.loader.state()).toMatchObject({ status: "ready", width: 2 });
  });
  it("load or decode failure → error; retry loads again; dispose revokes", async () => {
    let fail = true;
    const s = setup({ load: async () => (fail ? null : new Blob(["x"])) });
    s.loader.sync("r1", 1);
    await flush();
    expect(s.loader.state().status).toBe("error");
    s.loader.sync("r1", 1);
    expect(s.load).toHaveBeenCalledTimes(1);
    fail = false;
    s.loader.retry();
    await flush();
    expect(s.loader.state().status).toBe("ready");
    s.loader.dispose();
    expect(s.revoked).toEqual(["blob:1"]);
    const d = setup({ decode: async () => null });
    d.loader.sync("r1", 1);
    await flush();
    expect(d.loader.state().status).toBe("error");
    expect(d.revoked).toEqual(["blob:1"]);
  });
});
