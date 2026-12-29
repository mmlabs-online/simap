import { describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import { createTugApi } from "./tug-api";

const ROOM = { roomCode: "C302", roomName: "Room C302", roomDisabled: false, machines: 3 };
const VIEW = { enabled: true, pointsOn: true, eventRunning: false, rooms: [ROOM] };
const api = (...bodies: unknown[]) => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(bodies.shift())));
  return { api: createTugApi(fetcher as unknown as ApiFetch), fetcher };
};

describe("createTugApi", () => {
  it("reads the view and rejects a malformed room", async () => {
    expect(await api(VIEW).api.get()).toEqual({ ok: true, value: VIEW });
    for (const machines of [undefined, "3"]) {
      expect(await api({ ...VIEW, rooms: [{ ...ROOM, machines }] }).api.get()).toEqual({
        ok: false,
        code: "internal",
      });
    }
  });

  it("PUT goes to /api/tug/settings with enabled only", async () => {
    const { api: a, fetcher } = api(VIEW);
    expect(await a.put(false)).toEqual({ ok: true, value: VIEW });
    const [path, init] = (fetcher.mock.calls as unknown as [string, RequestInit][])[0]!;
    expect(path).toBe("/api/tug/settings");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ enabled: false });
  });
});
