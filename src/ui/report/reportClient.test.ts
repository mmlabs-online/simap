import { describe, expect, it } from "vitest";
import { IDENTITY_BASE_PROD } from "@/lib/identity/config";
import { identityOriginFrom } from "@/lib/security/headers";
import { createReportClient } from "./reportClient";

const BASE = "https://id.example.invalid/api/v1";
const ACC = "7b0f6c1e-0000-4000-8000-000000000001";
const body = { account_id: ACC, description: "[Other] S" };

function fake(res: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push({ url, init: init ?? {} });
    return res();
  };
  return { calls, client: createReportClient({ baseUrl: BASE, app: "simap", fetchFn }) };
}
const json = (status: number, data: unknown, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers });

describe("reportClient", () => {
  it("create: one call to baseUrl + /auth/bug-reports with POST, credentials include, X-MM-App simap, JSON content type, cache no-store, a signal, no Authorization header", async () => {
    const { calls, client } = fake(() => json(201, { id: "i1", status: "open", created_at: "t" }));
    const out = await client.create(body);
    expect(out).toEqual({ ok: true, created: { id: "i1" } });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(`${BASE}/auth/bug-reports`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toEqual({ "Content-Type": "application/json", "X-MM-App": "simap" });
    expect(JSON.parse(init.body as string)).toEqual(body);
  });
  it("401 response: exactly one fetch call (no retry), error kind session", async () => {
    const { calls, client } = fake(() => json(401, { error: { code: "session_invalid" } }));
    expect(await client.create(body)).toEqual({ ok: false, error: { kind: "session" } });
    expect(calls).toHaveLength(1);
  });
  it("fetch rejects (network / timeout) → kind network, no second call", async () => {
    const { calls, client } = fake(() => Promise.reject(new TypeError("down")));
    expect(await client.create(body)).toEqual({ ok: false, error: { kind: "network" } });
    expect(calls).toHaveLength(1);
  });
  it("201 with an unreadable body → ok with a null id (never a failure that invites a resend)", async () => {
    const { client } = fake(() => new Response("<html>", { status: 201 }));
    expect(await client.create(body)).toEqual({ ok: true, created: { id: null } });
  });
  it("429 carries Retry-After into the error", async () => {
    const { client } = fake(() => json(429, null, { "Retry-After": "120" }));
    expect(await client.create(body)).toEqual({
      ok: false,
      error: { kind: "rate_limited", retryAfterSeconds: 120 },
    });
  });
  it("only calls the Identity base URL", async () => {
    const { calls, client } = fake(() => json(201, {}));
    await client.create(body);
    expect(new URL(calls[0].url).origin).toBe(identityOriginFrom(BASE));
  });
  it("report origin equals identityOriginFrom(base) for IDENTITY_BASE_PROD and http://localhost:4000/api/v1", async () => {
    for (const base of [IDENTITY_BASE_PROD, "http://localhost:4000/api/v1"]) {
      const urls: string[] = [];
      const client = createReportClient({
        baseUrl: base,
        app: "simap",
        fetchFn: async (u) => {
          urls.push(u);
          return json(201, {});
        },
      });
      await client.create(body);
      expect(new URL(urls[0]).origin).toBe(identityOriginFrom(base));
    }
  });
  it("upload: POST path with id, raw File body, Content-Type from file, credentials include, X-MM-App, no Content-Length, no Authorization", async () => {
    const { calls, client } = fake(() => json(201, { id: "a1" }));
    const file = new File(["abc"], "Ảnh.png", { type: "image/png" });
    expect(await client.upload("r/1", ACC, file)).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(`${BASE}/auth/bug-reports/r%2F1/attachments?account_id=${ACC}`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.body).toBe(file);
    expect(init.headers).toEqual({ "Content-Type": "image/png", "X-MM-App": "simap" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("upload: error statuses map, network failure gives network error, no retry", async () => {
    const file = new File(["abc"], "a.png", { type: "image/png" });
    const closed = fake(() => json(409, null));
    expect(await closed.client.upload("r1", ACC, file)).toEqual({
      ok: false,
      error: { kind: "window_closed" },
    });
    expect(closed.calls).toHaveLength(1);
    const down = fake(() => Promise.reject(new TypeError("down")));
    expect(await down.client.upload("r1", ACC, file)).toEqual({
      ok: false,
      error: { kind: "network" },
    });
    expect(down.calls).toHaveLength(1);
  });
});
