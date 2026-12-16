import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { FromPlanRequest } from "@/lib/rooms/plan-dialog";
import { createPlanRoomApi, readPlanRoomCreated } from "./plan-room-api";

const RUN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROOM = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const suggestBody = {
  runId: RUN,
  roomId: ROOM,
  imageSha256: "a".repeat(64),
  code: "C302",
  name: "Room",
  codeTaken: false,
  w: 12,
  h: 8,
  adjusted: false,
  reason: "r",
  sizeReason: "sr",
};
const createdBody = {
  room: { id: ROOM, code: "C302", name: "Room" },
  grid: { w: 12, h: 8 },
  planImage: null,
};
const image = { type: "image/png" as const, data: "QUJD" };
const req: FromPlanRequest = {
  runId: RUN,
  roomId: ROOM,
  code: "C302",
  name: "Room",
  w: 12,
  h: 8,
  image,
};

type Call = { path: string; init: RequestInit };
function fake(handler: (c: Call) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init: RequestInit) => {
    calls.push({ path, init });
    return handler({ path, init });
  }) as unknown as ApiFetch;
  return { calls, api: createPlanRoomApi(fetcher) };
}
const bodyOf = (c: Call) => JSON.parse(c.init.body as string);
const errBody = (code: string, extra: object = {}) => json({ error: { code, ...extra } }, 422);

describe("plan room api: suggest", () => {
  it("posts /api/rooms/plan-suggest with the exact body and parses the answer", async () => {
    const { api, calls } = fake(() => json(suggestBody));
    const r = await api.suggest("prompt", image);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe("/api/rooms/plan-suggest");
    expect(calls[0].init.method).toBe("POST");
    expect(bodyOf(calls[0])).toEqual({ prompt: "prompt", image });
    expect(r).toEqual({ ok: true, value: suggestBody });
  });
  it("an unreadable 2xx is bad_response", async () => {
    const { api } = fake(() => json({ nope: 1 }));
    expect(await api.suggest("p", image)).toMatchObject({ ok: false, code: "bad_response" });
  });
  it("an error body keeps its code and reason", async () => {
    const { api } = fake(() => errBody("ai_prompt_invalid", { reason: "not a plan" }));
    expect(await api.suggest("p", image)).toMatchObject({
      ok: false,
      code: "ai_prompt_invalid",
      reason: "not a plan",
    });
  });
  it("429 is ai_rate_limited", async () => {
    const { api } = fake(() => json({ error: { code: "ai_rate_limited" } }, 429));
    expect(await api.suggest("p", image)).toMatchObject({ ok: false, code: "ai_rate_limited" });
  });
  it("an abort is reported as aborted and a network error as network", async () => {
    const c = new AbortController();
    const slow = fake(
      (call) =>
        new Promise((_, reject) => {
          (call.init.signal as AbortSignal).addEventListener("abort", () => reject(new Error("x")));
        }),
    );
    const p = slow.api.suggest("p", image, c.signal);
    c.abort();
    expect(await p).toMatchObject({ ok: false, code: "aborted" });
    const down = fake(() => Promise.reject(new TypeError("down")));
    expect(await down.api.suggest("p", image)).toMatchObject({ ok: false, code: "network" });
  });
  it("an access error keeps its code", async () => {
    const { api } = fake(() => Promise.reject(new ApiAccessError("forbidden")));
    expect(await api.suggest("p", image)).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("plan room api: create", () => {
  it("posts /api/rooms/from-plan with the body as given; 201 and 200 are both ok", async () => {
    for (const status of [201, 200]) {
      const { api, calls } = fake(() => json(createdBody, status));
      const r = await api.create(req);
      expect(calls[0].path).toBe("/api/rooms/from-plan");
      expect(bodyOf(calls[0])).toEqual(req);
      expect(r).toEqual({ ok: true, value: { id: ROOM, code: "C302" } });
    }
  });
  it("409 room_code_taken and 422 ai_run_invalid are failures with their code", async () => {
    const a = fake(() => json({ error: { code: "room_code_taken" } }, 409));
    expect(await a.api.create(req)).toMatchObject({ ok: false, code: "room_code_taken" });
    const b = fake(() => errBody("ai_run_invalid"));
    expect(await b.api.create(req)).toMatchObject({ ok: false, code: "ai_run_invalid" });
  });
  it("a 400 keeps the field", async () => {
    const { api } = fake(() => json({ error: { code: "invalid_request", field: "name" } }, 400));
    expect(await api.create(req)).toMatchObject({
      ok: false,
      code: "invalid_request",
      field: "name",
    });
  });
  it("an unreadable 2xx is bad_response", async () => {
    const { api } = fake(() => json({ room: {} }));
    expect(await api.create(req)).toMatchObject({ ok: false, code: "bad_response" });
  });
});

describe("readPlanRoomCreated", () => {
  it("needs room id and code and the grid", () => {
    expect(readPlanRoomCreated(createdBody)).toEqual({ id: ROOM, code: "C302" });
    expect(readPlanRoomCreated(null)).toBeNull();
    expect(readPlanRoomCreated({ ...createdBody, grid: null })).toBeNull();
    expect(readPlanRoomCreated({ ...createdBody, room: { id: ROOM, code: "" } })).toBeNull();
  });
});
