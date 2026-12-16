import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createPlanImageApi } from "./plan-image-api";

type Call = [string, RequestInit | undefined];

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createPlanImageApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const meta = { width: 800, height: 600, opacity: 40, version: 2 };
const ROOM = "11111111-1111-4111-8111-111111111111";
const PATH = `/api/rooms/${ROOM}/plan-image`;

describe("plan-image-api", () => {
  it("put sends PUT with raw bytes and the mime content-type; 200 → meta", async () => {
    const a = fake(() => jsonRes(meta));
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await a.api.put(ROOM, bytes, "image/jpeg")).toEqual({ ok: true, value: meta });
    const [path, init] = a.calls[0];
    expect(path).toBe(PATH);
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await (init?.body as Blob).arrayBuffer())).toEqual(bytes);
  });
  it("put 422 image_too_large / image_invalid → codes; malformed 200 body → internal", async () => {
    for (const code of ["image_too_large", "image_invalid"]) {
      const a = fake(() => jsonRes({ error: { code } }, 422));
      expect(await a.api.put(ROOM, new Uint8Array(1), "image/png")).toEqual({ ok: false, code });
    }
    const bad = fake(() => jsonRes({ ...meta, opacity: 45 }));
    expect(await bad.api.put(ROOM, new Uint8Array(1), "image/png")).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("get 200 png/jpeg → blob; text/html → internal; 404 → not_found", async () => {
    for (const type of ["image/png", "image/jpeg"]) {
      const a = fake(
        () => new Response(new Uint8Array([1]), { headers: { "content-type": type } }),
      );
      const r = await a.api.get(ROOM);
      expect(r.ok && r.value.type).toBe(type);
      expect(a.calls[0][0]).toBe(PATH);
      expect(a.calls[0][1]?.method).toBe("GET");
    }
    const html = fake(() => new Response("x", { headers: { "content-type": "text/html" } }));
    expect(await html.api.get(ROOM)).toEqual({ ok: false, code: "internal" });
    const none = fake(() => jsonRes({ error: { code: "not_found" } }, 404));
    expect(await none.api.get(ROOM)).toEqual({ ok: false, code: "not_found" });
  });
  it("setOpacity PATCHes {opacity}; remove DELETE 204 → ok, 404 → not_found; network throw → unavailable", async () => {
    const a = fake(() => jsonRes({ ...meta, opacity: 70 }));
    expect(await a.api.setOpacity(ROOM, 70)).toEqual({ ok: true, value: { ...meta, opacity: 70 } });
    const [, init] = a.calls[0];
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ opacity: 70 });
    const del = fake(() => new Response(null, { status: 204 }));
    expect(await del.api.remove(ROOM)).toEqual({ ok: true, value: null });
    expect(del.calls[0][1]?.method).toBe("DELETE");
    const nf = fake(() => jsonRes({ error: { code: "not_found" } }, 404));
    expect(await nf.api.remove(ROOM)).toEqual({ ok: false, code: "not_found" });
    const down = createPlanImageApi((async () =>
      Promise.reject(new Error("net"))) as unknown as ApiFetch);
    expect(await down.remove(ROOM)).toEqual({ ok: false, code: "unavailable" });
    const out = createPlanImageApi((async () =>
      Promise.reject(new ApiAccessError("signed_out"))) as unknown as ApiFetch);
    expect(await out.remove(ROOM)).toEqual({ ok: false, code: "unauthenticated" });
  });
});
