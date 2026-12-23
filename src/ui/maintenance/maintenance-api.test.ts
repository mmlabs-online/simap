import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createMaintenanceApi } from "./maintenance-api";

type Call = [string, RequestInit | undefined];

function fake(respond: () => Response) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createMaintenanceApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const throwing = (e: unknown) =>
  createMaintenanceApi((async () => Promise.reject(e)) as unknown as ApiFetch);

describe("maintenance-api", () => {
  it("get reads {enabled}; a body without a boolean is internal", async () => {
    const a = fake(() => jsonRes({ enabled: true }));
    expect(await a.api.get()).toEqual({ ok: true, value: true });
    expect(a.calls[0]![0]).toBe("/api/org/maintenance");
    expect(a.calls[0]![1]?.method).toBe("GET");
    for (const body of [{}, { enabled: "true" }, null])
      expect(await fake(() => jsonRes(body)).api.get()).toEqual({ ok: false, code: "internal" });
    expect(await fake(() => new Response("nope")).api.get()).toEqual({
      ok: false,
      code: "internal",
    });
  });

  it("put sends {enabled} as JSON; an unreadable 2xx returns the sent value; the server wins", async () => {
    const a = fake(() => jsonRes({ enabled: true }));
    await a.api.put(true);
    const [path, init] = a.calls[0]!;
    expect(path).toBe("/api/org/maintenance");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(init?.body).toBe('{"enabled":true}');
    expect(await fake(() => new Response("")).api.put(false)).toEqual({ ok: true, value: false });
    expect(await fake(() => jsonRes({ enabled: false })).api.put(true)).toEqual({
      ok: true,
      value: false,
    });
  });

  it("maps error codes and thrown errors", async () => {
    const forbidden = () => jsonRes({ error: { code: "forbidden" } }, 403);
    expect(await fake(forbidden).api.put(true)).toEqual({ ok: false, code: "forbidden" });
    expect(await fake(() => jsonRes({}, 500)).api.put(true)).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await throwing(new Error("net")).get()).toEqual({ ok: false, code: "unavailable" });
    expect(await throwing(new ApiAccessError("signed_out")).put(true)).toEqual({
      ok: false,
      code: "unauthenticated",
    });
  });
});
