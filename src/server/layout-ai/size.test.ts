import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_FAILURE_CODES, aiFailureStatus } from "@/lib/ai/failure";
import type { LayoutAi } from "@/server/ai/layout-ai";
import type { AiCredential, AiCredentialResult } from "@/server/ai/settings";
import type { OrgScope } from "@/server/http/org-scope";
import { loadAiRoomContext, type AiRoomContext } from "./context";
import { acquireLease, releaseLease } from "./lease";
import { recordRun } from "./runs";
import { runSizeStep, suggestRoomSize } from "./size";
import { loadPlanImageForAi, type PlanImageForAi } from "@/server/layout/plan-image";

vi.mock("./context", () => ({ loadAiRoomContext: vi.fn() }));
vi.mock("./lease", () => ({ acquireLease: vi.fn(), releaseLease: vi.fn() }));
vi.mock("./runs", () => ({ recordRun: vi.fn() }));
vi.mock("@/server/layout/plan-image", () => ({ loadPlanImageForAi: vi.fn() }));

const KEY = "sk-test-SENTINEL-0123";
const PROMPT = "PROMPT-SENTINEL phòng họp 12 chỗ";
const RUN = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const scope = { orgId: "o1" } as unknown as OrgScope;
const actor = { sub: "s1" };

let open = 0;
const pool = {
  async connect() {
    open++;
    return { query: async () => ({ rows: [] }), release: () => void open-- };
  },
  query: async () => ({ rows: [] }),
};

const cred = (): AiCredential => {
  const c: Record<string, unknown> = { provider: "anthropic", model: "claude-test" };
  Object.defineProperty(c, "apiKey", { value: KEY, enumerable: false });
  return c as unknown as AiCredential;
};
const ok = (): AiCredentialResult => ({ status: "ok", credential: cred() });
const ctx = (over: Partial<AiRoomContext> = {}): AiRoomContext =>
  ({
    room: { id: "r1", code: "C1", w: 10, h: 8, saved: true, layoutVersion: 4 },
    seats: [],
    occupied: false,
    items: [],
    seatSets: [],
    min: { w: 5, h: 3 },
    ...over,
  }) as unknown as AiRoomContext;

type Res = Awaited<ReturnType<LayoutAi["suggestSize"]>>;
const deps = (res: Res | (() => Promise<Res>), cr: AiCredentialResult = ok()) => {
  const suggestSize = vi.fn(async () => (typeof res === "function" ? res() : res));
  return {
    suggestSize,
    deps: { readCredential: async () => cr, layoutAi: () => ({ suggestSize }) },
  };
};
const validRes: Res = {
  ok: true,
  value: { valid: true, reason: "A room", w: 2, h: 2, sizeReason: "Fits twelve" },
};
const run = (
  d: Parameters<typeof suggestRoomSize>[6],
  signal?: AbortSignal,
  imageVersion: number | null = null,
) =>
  suggestRoomSize(pool as never, scope, actor, "r1", { prompt: PROMPT, imageVersion }, signal, d);

const BYTES = Buffer.from("IMAGE-BYTES-SENTINEL");
const SHA = Buffer.alloc(32, 9);
const img = (): PlanImageForAi => ({
  version: 3,
  mediaType: "image/png",
  width: 400,
  height: 300,
  sha256: SHA,
  bytes: BYTES,
});

let logs: unknown[][];
beforeEach(() => {
  open = 0;
  logs = [];
  for (const m of ["log", "error", "warn", "info"] as const) {
    vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a));
  }
  vi.mocked(loadAiRoomContext).mockResolvedValue(ctx());
  vi.mocked(acquireLease).mockResolvedValue("lease-1");
  vi.mocked(recordRun).mockResolvedValue(RUN);
  vi.mocked(loadPlanImageForAi).mockResolvedValue(img());
});
afterEach(() => vi.restoreAllMocks());

describe("suggestRoomSize", () => {
  it.each([{ status: "not_configured" as const }, { status: "needs_reentry" as const }])(
    "$status -> 409 ai_not_configured with no lease, provider call or run",
    async (cr) => {
      const d = deps(validRes, cr);
      expect(await run(d.deps)).toEqual({ ok: false, status: 409, code: "ai_not_configured" });
      expect(acquireLease).not.toHaveBeenCalled();
      expect(d.suggestSize).not.toHaveBeenCalled();
      expect(recordRun).not.toHaveBeenCalled();
    },
  );

  it("a room not in the org -> 404 before the lease", async () => {
    vi.mocked(loadAiRoomContext).mockResolvedValue(null);
    const d = deps(validRes);
    expect(await run(d.deps)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(acquireLease).not.toHaveBeenCalled();
  });

  it("occupied -> 409 room_occupied; no lease, provider call or run", async () => {
    vi.mocked(loadAiRoomContext).mockResolvedValue(ctx({ occupied: true }));
    const d = deps(validRes);
    expect(await run(d.deps)).toEqual({ ok: false, status: 409, code: "room_occupied" });
    expect(acquireLease).not.toHaveBeenCalled();
    expect(d.suggestSize).not.toHaveBeenCalled();
    expect(recordRun).not.toHaveBeenCalled();
  });

  it("lease held -> 409 ai_run_in_progress; provider never called; no run", async () => {
    vi.mocked(acquireLease).mockResolvedValue(null);
    const d = deps(validRes);
    expect(await run(d.deps)).toEqual({ ok: false, status: 409, code: "ai_run_in_progress" });
    expect(d.suggestSize).not.toHaveBeenCalled();
    expect(recordRun).not.toHaveBeenCalled();
    expect(releaseLease).not.toHaveBeenCalled();
  });

  it("valid:false -> 422 with reason and runId; one prompt_invalid run; no room write", async () => {
    const d = deps({ ok: true, value: { valid: false, reason: "That is a poem" } });
    expect(await run(d.deps)).toEqual({
      ok: false,
      status: 422,
      code: "ai_prompt_invalid",
      reason: "That is a poem",
      runId: RUN,
    });
    expect(recordRun).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordRun).mock.calls[0][2]).toMatchObject({
      step: "size",
      outcome: "prompt_invalid",
      reason: "That is a poem",
      prompt: PROMPT,
      roomCode: "C1",
    });
  });

  it("valid:true -> 200 with the fitted size, the room minimum and version; run ok with the size reason", async () => {
    const d = deps(validRes);
    expect(await run(d.deps)).toEqual({
      ok: true,
      value: {
        runId: RUN,
        w: 5,
        h: 4,
        adjusted: true,
        reason: "A room",
        sizeReason: "Fits twelve",
        room: { w: 10, h: 8, saved: true, minW: 5, minH: 3, layoutVersion: 4 },
      },
    });
    expect(vi.mocked(recordRun).mock.calls[0][2]).toMatchObject({
      outcome: "ok",
      summary: "Fits twelve",
      provider: "anthropic",
      model: "claude-test",
    });
  });

  it.each(AI_FAILURE_CODES)(
    "port failure %s -> its status and a provider_error run",
    async (code) => {
      const d = deps({ ok: false, code });
      expect(await run(d.deps)).toEqual({ ok: false, status: aiFailureStatus(code), code });
      expect(vi.mocked(recordRun).mock.calls[0][2]).toMatchObject({
        outcome: "provider_error",
        reason: code,
      });
    },
  );

  it("an aborted request records client_aborted, still records and releases", async () => {
    const ac = new AbortController();
    ac.abort();
    const d = deps({ ok: false, code: "ai_unavailable" });
    expect(await run(d.deps, ac.signal)).toEqual({
      ok: false,
      status: 502,
      code: "ai_unavailable",
    });
    expect(vi.mocked(recordRun).mock.calls[0][2]).toMatchObject({ reason: "client_aborted" });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("unusable model output -> 502 ai_bad_output; run bad_output with the field", async () => {
    const d = deps({ ok: true, value: { valid: true, reason: "r", w: 65, h: 5, sizeReason: "s" } });
    expect(await run(d.deps)).toEqual({ ok: false, status: 502, code: "ai_bad_output" });
    expect(vi.mocked(recordRun).mock.calls[0][2]).toMatchObject({
      outcome: "bad_output",
      reason: "field:w",
    });
  });

  it("no client is checked out while the provider call runs", async () => {
    let during = -1;
    vi.mocked(loadAiRoomContext).mockImplementation(async (p) => {
      (await p.connect()).release();
      return ctx();
    });
    vi.mocked(recordRun).mockImplementation(async (p) => {
      (await p.connect()).release();
      return RUN;
    });
    const d = deps(async () => {
      during = open;
      return validRes;
    });
    await run(d.deps);
    expect(during).toBe(0);
    expect(open).toBe(0);
  });

  it("releases the lease on every path, also when recordRun throws; recordRun never gets the signal", async () => {
    const results: Res[] = [
      validRes,
      { ok: true, value: { valid: false, reason: "no" } },
      { ok: false, code: "ai_quota" },
      { ok: true, value: "junk" },
    ];
    for (const r of results) await run(deps(r).deps);
    expect(releaseLease).toHaveBeenCalledTimes(4);
    expect(vi.mocked(releaseLease).mock.calls.every((c) => c[3] === "lease-1")).toBe(true);

    vi.mocked(recordRun).mockRejectedValueOnce(new Error("db down"));
    const ac = new AbortController();
    await expect(run(deps(validRes).deps, ac.signal)).rejects.toThrow("db down");
    expect(releaseLease).toHaveBeenCalledTimes(5);
    for (const c of vi.mocked(recordRun).mock.calls) {
      expect(Object.values(c[2])).not.toContain(ac.signal);
    }
  });

  it("the run labels come from the credential read at the start", async () => {
    const first = cred();
    let n = 0;
    const d = {
      readCredential: async (): Promise<AiCredentialResult> => {
        n++;
        return { status: "ok", credential: first };
      },
      layoutAi: () => ({
        suggestSize: async () => {
          Object.assign(first, { provider: "gemini", model: "changed" });
          return validRes;
        },
      }),
    };
    // the service captures provider and model before the call, so a later change cannot leak in
    const snapshot = { provider: first.provider, model: first.model };
    await run(d);
    expect(n).toBe(1);
    expect(vi.mocked(recordRun).mock.calls[0][2]).toMatchObject(snapshot);
  });

  it("the key and the prompt never reach console, the response or (via recordRun input) anything but the run", async () => {
    for (const r of [validRes, { ok: false, code: "ai_key_invalid" } as Res]) {
      const out = await run(deps(r).deps);
      expect(JSON.stringify(out)).not.toContain(KEY);
      expect(JSON.stringify(out)).not.toContain("PROMPT-SENTINEL");
    }
    expect(JSON.stringify(logs)).not.toContain(KEY);
    expect(JSON.stringify(logs)).not.toContain("PROMPT-SENTINEL");
    expect(JSON.stringify(vi.mocked(recordRun).mock.calls)).not.toContain(KEY);
  });
});

describe("plan image (LAY-08 phase 2)", () => {
  it("imageVersion: loaded after the context and before the lease; suggestSize and the run get it", async () => {
    const order: string[] = [];
    vi.mocked(loadAiRoomContext).mockImplementation(async () => (order.push("ctx"), ctx()));
    vi.mocked(loadPlanImageForAi).mockImplementation(async () => (order.push("image"), img()));
    vi.mocked(acquireLease).mockImplementation(async () => (order.push("lease"), "lease-1"));
    const d = deps(validRes);
    const out = await run(d.deps, undefined, 3);
    expect(out.ok).toBe(true);
    expect(order).toEqual(["ctx", "image", "lease"]);
    expect(vi.mocked(loadPlanImageForAi).mock.calls[0]!.slice(2)).toEqual(["r1", 3]);
    const input = (d.suggestSize.mock.calls[0] as unknown[])[0] as Record<string, any>;
    expect(input.image).toMatchObject({ mediaType: "image/png", width: 400, height: 300 });
    expect(input.image.bytes).toBe(BYTES);
    expect(vi.mocked(recordRun).mock.calls[0]![2].image).toEqual({
      sha256: SHA,
      width: 400,
      height: 300,
    });
  });

  it("no image / another version -> 409 plan_image_changed; no lease, provider call or run", async () => {
    vi.mocked(loadPlanImageForAi).mockResolvedValue(null);
    const d = deps(validRes);
    expect(await run(d.deps, undefined, 9)).toEqual({
      ok: false,
      status: 409,
      code: "plan_image_changed",
    });
    expect(acquireLease).not.toHaveBeenCalled();
    expect(d.suggestSize).not.toHaveBeenCalled();
    expect(recordRun).not.toHaveBeenCalled();
  });

  it("404 and room_occupied come before the image load", async () => {
    vi.mocked(loadAiRoomContext).mockResolvedValueOnce(null);
    await run(deps(validRes).deps, undefined, 3);
    vi.mocked(loadAiRoomContext).mockResolvedValueOnce(ctx({ occupied: true }));
    await run(deps(validRes).deps, undefined, 3);
    expect(loadPlanImageForAi).not.toHaveBeenCalled();
  });

  it("no imageVersion: no load, no image in the input, no image on the run", async () => {
    const d = deps(validRes);
    await run(d.deps);
    expect(loadPlanImageForAi).not.toHaveBeenCalled();
    const input = (d.suggestSize.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(Object.hasOwn(input, "image")).toBe(false);
    expect(vi.mocked(recordRun).mock.calls[0]![2].image).toBeNull();
  });

  it("image + valid:false -> 422 ai_prompt_invalid with reason; the run records the image", async () => {
    const d = deps({ ok: true, value: { valid: false, reason: "Not a floor plan" } });
    expect(await run(d.deps, undefined, 3)).toEqual({
      ok: false,
      status: 422,
      code: "ai_prompt_invalid",
      reason: "Not a floor plan",
      runId: RUN,
    });
    expect(vi.mocked(recordRun).mock.calls[0]![2]).toMatchObject({
      outcome: "prompt_invalid",
      image: { sha256: SHA, width: 400, height: 300 },
    });
  });

  it("ai_image_unsupported -> 422; provider_error run with the code and the image", async () => {
    const d = deps({ ok: false, code: "ai_image_unsupported" });
    expect(await run(d.deps, undefined, 3)).toEqual({
      ok: false,
      status: 422,
      code: "ai_image_unsupported",
    });
    expect(vi.mocked(recordRun).mock.calls[0]![2]).toMatchObject({
      outcome: "provider_error",
      reason: "ai_image_unsupported",
      image: { width: 400, height: 300 },
    });
  });

  it("image bytes never reach console, the response or the recordRun input", async () => {
    const out = await run(deps(validRes).deps, undefined, 3);
    expect(JSON.stringify(out)).not.toContain("IMAGE-BYTES-SENTINEL");
    expect(JSON.stringify(logs)).not.toContain("IMAGE-BYTES-SENTINEL");
    for (const c of vi.mocked(recordRun).mock.calls) {
      expect(JSON.stringify(c)).not.toContain("IMAGE-BYTES-SENTINEL");
      expect(Object.values(c[2])).not.toContain(BYTES);
    }
  });

  it("runSizeStep works with no room context: roomId, brief and image only", async () => {
    const d = deps(validRes);
    const brief = { items: [], seatSets: [] } as never;
    const r = await runSizeStep(
      pool as never,
      scope,
      actor,
      { credential: cred(), layoutAi: { suggestSize: d.suggestSize } },
      { roomId: "new-room", roomCode: "N1", prompt: PROMPT, brief, image: { ...img() } },
      undefined,
    );
    expect(r).toEqual({
      ok: true,
      runId: RUN,
      suggestion: { valid: true, reason: "A room", w: 2, h: 2, sizeReason: "Fits twelve" },
    });
    expect(loadAiRoomContext).not.toHaveBeenCalled();
    expect(vi.mocked(acquireLease).mock.calls[0]![2]).toBe("new-room");
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });
});

describe("runSizeStep newRoom (LAY-08 phase 3)", () => {
  const brief = { items: [], seatSets: [] } as never;
  const go = (res: Res, roomId = "new-room") => {
    const d = deps(res);
    const p = runSizeStep(
      pool as never,
      scope,
      actor,
      { credential: cred(), layoutAi: { suggestSize: d.suggestSize } },
      { roomId, roomCode: null, newRoom: true, prompt: PROMPT, brief, image: img() },
      undefined,
    );
    return { d, p };
  };
  const newRes = (over: Record<string, unknown> = {}): Res => ({
    ok: true,
    value: {
      valid: true,
      reason: "A room",
      w: 12,
      h: 9,
      sizeReason: "Fits",
      code: " c-302 ",
      name: "Phòng họp",
      ...over,
    },
  });

  it("asks for the new-room variant, records the cleaned suggestion and returns it", async () => {
    const { d, p } = go(newRes());
    const r = await p;
    expect((d.suggestSize.mock.calls as unknown[][])[0]![0]).toMatchObject({
      newRoom: true,
      image: { width: 400 },
    });
    const rec = vi.mocked(recordRun).mock.calls[0]![2];
    expect(rec).toMatchObject({
      roomId: "new-room",
      roomCode: null,
      outcome: "ok",
      newRoom: { suggest: { code: "C-302", name: "Phòng họp", w: 12, h: 9 } },
    });
    expect(r).toMatchObject({
      ok: true,
      runId: RUN,
      newRoom: { code: "C-302", name: "Phòng họp", w: 12, h: 9, adjusted: false },
    });
    expect(loadAiRoomContext).not.toHaveBeenCalled();
  });

  it("w 2, h 2 is fitted to 3 x 4 (adjusted) and the run stores 3 x 4", async () => {
    const r = await go(newRes({ w: 2, h: 2 })).p;
    expect(r).toMatchObject({ ok: true, newRoom: { w: 3, h: 4, adjusted: true } });
    expect(vi.mocked(recordRun).mock.calls[0]![2].newRoom).toEqual({
      suggest: { code: "C-302", name: "Phòng họp", w: 3, h: 4 },
    });
  });

  it("valid:false -> prompt_invalid run with newRoom and no suggest", async () => {
    const r = await go({ ok: true, value: { valid: false, reason: "poem" } }).p;
    expect(r).toMatchObject({ ok: false, status: 422, code: "ai_prompt_invalid", runId: RUN });
    expect(vi.mocked(recordRun).mock.calls[0]![2]).toMatchObject({
      outcome: "prompt_invalid",
      newRoom: { suggest: null },
    });
  });

  it("a provider error records newRoom with no suggest; the lease is released", async () => {
    const r = await go({ ok: false, code: "ai_image_unsupported" }).p;
    expect(r).toEqual({ ok: false, status: 422, code: "ai_image_unsupported" });
    expect(vi.mocked(recordRun).mock.calls[0]![2]).toMatchObject({ newRoom: { suggest: null } });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("existing-room calls carry no newRoom key to the provider input or the run", async () => {
    const d = deps(validRes);
    await runSizeStep(
      pool as never,
      scope,
      actor,
      { credential: cred(), layoutAi: { suggestSize: d.suggestSize } },
      { roomId: "r1", roomCode: "C1", prompt: PROMPT, brief, image: img() },
      undefined,
    );
    expect(
      Object.hasOwn((d.suggestSize.mock.calls as unknown[][])[0]![0] as object, "newRoom"),
    ).toBe(false);
    expect(Object.hasOwn(vi.mocked(recordRun).mock.calls[0]![2], "newRoom")).toBe(false);
  });
});
