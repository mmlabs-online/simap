import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createWardrobeSheetApi } from "./wardrobe-sheet-api";

const make = (respond: () => Response | Promise<Response>) => {
  const calls: string[] = [];
  const api = createWardrobeSheetApi((async (path: string) => {
    calls.push(path);
    return respond();
  }) as unknown as ApiFetch);
  return { api, calls };
};

describe("wardrobe-sheet-api", () => {
  it("getSheet GETs the encoded id and returns the Blob", async () => {
    const { api, calls } = make(
      () => new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } }),
    );
    const r = await api.getSheet("a/b");
    expect(calls).toEqual(["/api/wardrobe-items/a%2Fb/sheet"]);
    expect(r.ok && r.value instanceof Blob).toBe(true);
  });

  it("non-PNG body gives internal", async () => {
    const { api } = make(() => new Response("x", { headers: { "content-type": "text/html" } }));
    expect(await api.getSheet("a")).toEqual({ ok: false, code: "internal" });
  });

  it("404 keeps its code", async () => {
    const { api } = make(
      () =>
        new Response(JSON.stringify({ error: { code: "not_found" } }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
    );
    expect(await api.getSheet("a")).toEqual({ ok: false, code: "not_found" });
  });

  it("never throws", async () => {
    const boom = (e: unknown) =>
      createWardrobeSheetApi((async () => Promise.reject(e)) as unknown as ApiFetch);
    expect(await boom(new Error("net")).getSheet("a")).toEqual({ ok: false, code: "unavailable" });
    expect(await boom(new ApiAccessError("signed_out")).getSheet("a")).toEqual({
      ok: false,
      code: "unauthenticated",
    });
  });
});
