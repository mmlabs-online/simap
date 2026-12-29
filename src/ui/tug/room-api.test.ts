import { describe, expect, it } from "vitest";
import { ApiAccessError } from "@/lib/api/fetch";
import { createRoomTugApi } from "./room-api";

const player = { memberId: "m", name: "Lan", opponent: "cat", until: "u" };
const STATE = {
  serverNow: "2027-01-04T03:00:00.000Z",
  enabled: true,
  pointsOn: true,
  eventRunning: false,
  machines: [
    { x: 1, y: 2, player },
    { x: 3, y: 2, player: null },
  ],
  wins: [{ x: 3, y: 2, memberId: "n", name: "", opponent: "dragon", at: "a" }],
};
const api = (body: unknown, status = 200) => {
  const paths: string[] = [];
  let now = 0;
  const a = createRoomTugApi(
    async (path) => {
      paths.push(path);
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    },
    () => (now += 10),
  );
  return { a, paths };
};

describe("room tug api", () => {
  it("reads the room and keeps the timing", async () => {
    const { a, paths } = api(STATE);
    expect(await a.room("r 1")).toEqual({
      ok: true,
      value: { value: STATE, sentAtPerf: 10, receivedAtPerf: 20 },
    });
    expect(paths).toEqual(["/api/tug?roomId=r%201"]);
  });

  it.each([
    [
      "a bad shape",
      { ...STATE, machines: [{ x: 1, y: 2, player: { ...player, opponent: "ox" } }] },
    ],
    ["a missing list", { ...STATE, wins: undefined }],
    ["no JSON", "<html>"],
  ])("fails without throwing on %s", async (_, body) => {
    expect((await api(body).a.room("r")).ok).toBe(false);
  });

  it("fails without throwing on an error status or a thrown fetch", async () => {
    expect(await api(STATE, 503).a.room("r")).toMatchObject({ ok: false, status: 503 });
    const thrown = createRoomTugApi(async () => {
      throw new TypeError("offline");
    });
    expect(await thrown.room("r")).toEqual({ ok: false, code: "unavailable", status: null });
    const out = createRoomTugApi(async () => {
      throw new ApiAccessError("forbidden");
    });
    expect(await out.room("r")).toMatchObject({ ok: false, code: "forbidden" });
  });
});
