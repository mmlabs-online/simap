import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createXidachApi } from "./xidach-api";

const VIEW = {
  enabled: true,
  pointsOn: true,
  eventRunning: false,
  tables: [{ roomCode: "C302", roomName: "Room C302", roomDisabled: false, small: true }],
};
const json = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const api = (...responses: (Response | Error)[]) => {
  const fetcher = vi.fn(async () => {
    const next = responses.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  return { api: createXidachApi(fetcher as unknown as ApiFetch), fetcher };
};

describe("createXidachApi", () => {
  it("reads the view and rejects a malformed one", async () => {
    expect(await api(json(VIEW)).api.get()).toEqual({ ok: true, value: VIEW });
    for (const bad of [
      { ...VIEW, tables: [{ roomCode: "C302" }] },
      { ...VIEW, pointsOn: "yes" },
      { ...VIEW, eventRunning: undefined },
    ]) {
      expect(await api(json(bad)).api.get()).toEqual({ ok: false, code: "internal" });
    }
  });

  it("a table without `small` (an older server) reads as not small", async () => {
    const old = { ...VIEW, tables: [{ roomCode: "C302", roomName: "A", roomDisabled: false }] };
    expect(await api(json(old)).api.get()).toEqual({
      ok: true,
      value: { ...VIEW, tables: [{ ...old.tables[0], small: false }] },
    });
  });

  it("maps the error code", async () => {
    const body = { error: { code: "not_allowed" } };
    expect(await api(json(body, 409)).api.put(true)).toEqual({ ok: false, code: "not_allowed" });
    expect(await api(json("nope", 500)).api.get()).toEqual({ ok: false, code: "internal" });
  });

  it("maps a network failure and a signed-out session", async () => {
    expect(await api(new TypeError("net")).api.get()).toEqual({ ok: false, code: "unavailable" });
    expect(await api(new ApiAccessError("signed_out" as never)).api.get()).toEqual({
      ok: false,
      code: "unauthenticated",
    });
  });

  it("PUT sends enabled only; a 2xx with an unreadable body re-reads", async () => {
    const { api: a, fetcher } = api(json("not json"), json(VIEW));
    expect(await a.put(true)).toEqual({ ok: true, value: VIEW });
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]![0]).toBe("/api/xidach/settings");
    expect(JSON.parse(calls[0]![1].body as string)).toEqual({ enabled: true });
    expect(calls[1]![1].method).toBe("GET");
  });
});
