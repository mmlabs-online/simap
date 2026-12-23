import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createPetBattleApi } from "./pet-battle-api";

const VIEW = {
  settings: { enabled: true, maxStake: 20, dailyStakeCap: 50 },
  pointsOn: true,
  arenas: [{ roomCode: "C302", roomName: "Room C302", roomDisabled: false }],
};
const json = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const api = (...responses: (Response | Error)[]) => {
  const fetcher = vi.fn(async () => {
    const next = responses.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  return { api: createPetBattleApi(fetcher as unknown as ApiFetch), fetcher };
};

describe("createPetBattleApi", () => {
  it("reads the view and rejects a malformed one", async () => {
    expect(await api(json(VIEW)).api.get()).toEqual({ ok: true, value: VIEW });
    for (const bad of [
      { ...VIEW, arenas: [{ roomCode: "C302" }] },
      { ...VIEW, pointsOn: "yes" },
      { ...VIEW, settings: { enabled: true } },
    ]) {
      expect(await api(json(bad)).api.get()).toEqual({ ok: false, code: "internal" });
    }
  });

  it("maps the error code and field", async () => {
    const body = { error: { code: "invalid_settings", field: "dailyStakeCap" } };
    expect(await api(json(body, 422)).api.put(VIEW.settings)).toEqual({
      ok: false,
      code: "invalid_settings",
      field: "dailyStakeCap",
    });
    expect(await api(json("nope", 500)).api.get()).toEqual({ ok: false, code: "internal" });
  });

  it("maps a network failure and a signed-out session", async () => {
    expect(await api(new TypeError("net")).api.get()).toEqual({ ok: false, code: "unavailable" });
    expect(await api(new ApiAccessError("signed_out" as never)).api.get()).toEqual({
      ok: false,
      code: "unauthenticated",
    });
  });

  it("PUT sends the three settings only; a 2xx with an unreadable body re-reads", async () => {
    const { api: a, fetcher } = api(json("not json"), json(VIEW));
    expect(await a.put({ ...VIEW.settings, extra: 1 } as never)).toEqual({
      ok: true,
      value: VIEW,
    });
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]![0]).toBe("/api/pet-battles/settings");
    expect(JSON.parse(calls[0]![1].body as string)).toEqual(VIEW.settings);
    expect(calls[1]![1].method).toBe("GET");
  });
});
