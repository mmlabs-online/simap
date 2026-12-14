import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createLayoutAiApi } from "./layout-ai-api";

const RUN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROOM = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SENTINEL = "PROMPT-SENTINEL phòng họp 12 chỗ";
const MODEL_SENTINEL = "MODEL-SENTINEL reason";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const sizeBody = {
  runId: RUN,
  w: 14,
  h: 9,
  adjusted: false,
  reason: "ok",
  sizeReason: "fits",
  room: { w: 12, h: 8, saved: true, minW: 6, minH: 5, layoutVersion: 7 },
};
const generateBody = {
  runId: RUN,
  baseVersion: 7,
  grid: { w: 12, h: 8 },
  repairRounds: 0,
  degraded: null,
  layout: {
    w: 12,
    h: 8,
    floors: [],
    fixtures: [],
    seats: [],
    removedSeatIds: [],
    unplacedSeatIds: [],
    warnings: [],
    summary: "s",
  },
};

type Call = { path: string; init: RequestInit };
function fake(handler: (c: Call) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init: RequestInit) => {
    calls.push({ path, init });
    return handler({ path, init });
  }) as unknown as ApiFetch;
  return { calls, api: createLayoutAiApi(fetcher, { size: 40, generate: 40 }) };
}
const bodyOf = (c: Call) => JSON.parse(c.init.body as string);

afterEach(() => vi.restoreAllMocks());

describe("layout AI client contract", () => {
  it("uses the right paths, methods and exact JSON bodies; tried is capped at 5", async () => {
    const { api, calls } = fake(({ init }) =>
      json(init.method === "PUT" ? { w: 14, h: 9, layoutVersion: 8, changed: true } : sizeBody),
    );
    await api.suggestSize(ROOM, "hello");
    await api.saveSize(ROOM, { w: 14, h: 9, baseVersion: 7 });
    const tried = ["1", "2", "3", "4", "5", "6", "7"];
    const g = fake(() => json(generateBody));
    await g.api.generate(ROOM, { runId: RUN, tried });
    expect(calls.map((c) => [c.path, c.init.method])).toEqual([
      [`/api/rooms/${ROOM}/layout/ai/size`, "POST"],
      [`/api/rooms/${ROOM}/layout/ai/size`, "PUT"],
    ]);
    expect(bodyOf(calls[0])).toEqual({ prompt: "hello" });
    expect(bodyOf(calls[1])).toEqual({ w: 14, h: 9, baseVersion: 7 });
    expect(g.calls[0].path).toBe(`/api/rooms/${ROOM}/layout/ai/generate`);
    expect(g.calls[0].init.method).toBe("POST");
    expect(bodyOf(g.calls[0])).toEqual({ runId: RUN, tried: ["3", "4", "5", "6", "7"] });
  });

  it("bodies carry imageVersion only when given; a 409 plan_image_changed is read as the code", async () => {
    const { api, calls } = fake(() => json(sizeBody));
    await api.suggestSize(ROOM, "hello", undefined, 3);
    await api.suggestSize(ROOM, "hello", undefined, null);
    expect(bodyOf(calls[0])).toEqual({ prompt: "hello", imageVersion: 3 });
    expect(bodyOf(calls[1])).toEqual({ prompt: "hello" });
    const g = fake(() => json(generateBody));
    await g.api.generate(ROOM, { runId: RUN, tried: [], imageVersion: 3 });
    await g.api.generate(ROOM, { runId: RUN, tried: [], imageVersion: null });
    expect(bodyOf(g.calls[0])).toEqual({ runId: RUN, tried: [], imageVersion: 3 });
    expect(bodyOf(g.calls[1])).toEqual({ runId: RUN, tried: [] });
    const e = fake(() => json({ error: { code: "plan_image_changed" } }, 409));
    expect(await e.api.suggestSize(ROOM, "x", undefined, 3)).toMatchObject({
      ok: false,
      code: "plan_image_changed",
    });
  });

  it("encodes the room id in the path", async () => {
    const { api, calls } = fake(() => json(sizeBody));
    await api.suggestSize("a/b c", "x");
    expect(calls[0].path).toBe("/api/rooms/a%2Fb%20c/layout/ai/size");
  });

  it("parses 2xx bodies with the shared readers", async () => {
    const s = await fake(() => json(sizeBody)).api.suggestSize(ROOM, "x");
    expect(s).toEqual({ ok: true, value: sizeBody });
    const p = await fake(() =>
      json({ w: 14, h: 9, layoutVersion: 8, changed: false }),
    ).api.saveSize(ROOM, {
      w: 14,
      h: 9,
      baseVersion: 7,
    });
    expect(p).toEqual({ ok: true, value: { w: 14, h: 9, layoutVersion: 8, changed: false } });
    const g = await fake(() => json(generateBody)).api.generate(ROOM, { runId: RUN, tried: [] });
    expect(g.ok && g.value.layout.summary).toBe("s");
  });

  it("an unreadable 2xx is bad_response on POSTs and size_unknown on the PUT", async () => {
    const bad = () => json({ nope: true });
    expect(await fake(bad).api.suggestSize(ROOM, "x")).toEqual({ ok: false, code: "bad_response" });
    expect(await fake(bad).api.generate(ROOM, { runId: RUN, tried: [] })).toEqual({
      ok: false,
      code: "bad_response",
    });
    expect(await fake(bad).api.saveSize(ROOM, { w: 1, h: 1, baseVersion: 0 })).toEqual({
      ok: false,
      code: "size_unknown",
    });
    const notJson = () => new Response("<html>", { status: 200 });
    expect(await fake(notJson).api.saveSize(ROOM, { w: 1, h: 1, baseVersion: 0 })).toMatchObject({
      code: "size_unknown",
    });
  });
});

describe("error bodies", () => {
  const err = (error: unknown, status = 422) => fake(() => json({ error }, status)).api;

  it("reads code, reason (cleaned, at most 200 code points), runId and min", async () => {
    const r = await err({
      code: "ai_prompt_invalid",
      reason: `no\u0007 ${"ệ".repeat(300)}`,
      runId: RUN,
    }).suggestSize(ROOM, "x");
    expect(r).toMatchObject({ ok: false, code: "ai_prompt_invalid", runId: RUN });
    expect(!r.ok && r.reason).toBe(`no ${"ệ".repeat(197)}`);
    expect(
      await err({ code: "layout_out_of_bounds", min: { w: 10, h: 7 } }, 409).saveSize(ROOM, {
        w: 1,
        h: 1,
        baseVersion: 0,
      }),
    ).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
      min: { w: 10, h: 7 },
    });
  });

  it("drops a min that is not two positive integers", async () => {
    for (const min of [{ w: 1.5, h: 7 }, { w: "9", h: 7 }, { w: 0, h: 7 }, null, 5]) {
      const r = await err({ code: "layout_out_of_bounds", min }, 409).saveSize(ROOM, {
        w: 1,
        h: 1,
        baseVersion: 0,
      });
      expect(r).toEqual({ ok: false, code: "layout_out_of_bounds" });
    }
  });

  it("a non-JSON or code-less error body is internal", async () => {
    expect(
      await fake(() => new Response("oops", { status: 500 })).api.suggestSize(ROOM, "x"),
    ).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await err({ message: "x" }, 500).suggestSize(ROOM, "x")).toEqual({
      ok: false,
      code: "internal",
    });
  });
});

describe("abort, timeout and network", () => {
  const hang = ({ init }: Call) =>
    new Promise<Response>((_, reject) => {
      init.signal!.addEventListener("abort", () =>
        reject(new DOMException("aborted", "AbortError")),
      );
    });

  it("a user abort is aborted; the passed signal reaches fetch", async () => {
    const { api, calls } = fake(hang);
    const ac = new AbortController();
    const p = api.generate(ROOM, { runId: RUN, tried: [] }, ac.signal);
    await Promise.resolve();
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    ac.abort();
    expect(await p).toEqual({ ok: false, code: "aborted" });
  });

  it("the client timeout is timeout", async () => {
    const { api } = fake(hang);
    expect(await api.suggestSize(ROOM, "x", new AbortController().signal)).toEqual({
      ok: false,
      code: "timeout",
    });
    expect(await api.saveSize(ROOM, { w: 1, h: 1, baseVersion: 0 })).toEqual({
      ok: false,
      code: "timeout",
    });
  });

  it("a thrown TypeError is network; an ApiAccessError gives its code", async () => {
    const net = fake(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await net.api.suggestSize(ROOM, "x")).toEqual({ ok: false, code: "network" });
    const access = fake(() => {
      throw new ApiAccessError("forbidden");
    });
    expect(await access.api.generate(ROOM, { runId: RUN, tried: [] })).toEqual({
      ok: false,
      code: "forbidden",
    });
    const out = fake(() => {
      throw new ApiAccessError("signed_out");
    });
    expect(await out.api.suggestSize(ROOM, "x")).toEqual({ ok: false, code: "signed_out" });
  });
});

describe("privacy", () => {
  it("the prompt and model text never reach console.*", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    await fake(() => json(sizeBody)).api.suggestSize(ROOM, SENTINEL);
    await fake(() =>
      json({ error: { code: "ai_prompt_invalid", reason: MODEL_SENTINEL, runId: RUN } }, 422),
    ).api.suggestSize(ROOM, SENTINEL);
    await fake(() => {
      throw new TypeError(SENTINEL);
    }).api.suggestSize(ROOM, SENTINEL);
    await fake(() => new Response(SENTINEL, { status: 500 })).api.suggestSize(ROOM, SENTINEL);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});
