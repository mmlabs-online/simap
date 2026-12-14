import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_FAILURE_CODES, aiFailureStatus } from "@/lib/ai/failure";
import { compilePlan } from "@/lib/layout-ai/compile";
import {
  COMPILE_CATALOG,
  group,
  SEAT_SETS,
  seat,
  testCtx,
  testPlan,
} from "@/lib/layout-ai/test-catalog";
import type { ExistingSeat, LayoutPlanV1, PlanItem } from "@/lib/layout-ai/types";
import { checkLayoutRulesSpec } from "@/lib/validate/layout";
import type { LayoutAi } from "@/server/ai/layout-ai";
import type { AiCredential, AiCredentialResult } from "@/server/ai/settings";
import type { OrgScope } from "@/server/http/org-scope";
import { loadAiRoomContext, type AiRoomContext } from "./context";
import { generateRoomLayout, type GenerateDeps } from "./generate";
import { acquireLease, releaseLease, renewLease } from "./lease";
import { readSizeRun, recordLayoutRun } from "./runs";
import { loadPlanImageForAi, type PlanImageForAi } from "@/server/layout/plan-image";

vi.mock("./context", () => ({ loadAiRoomContext: vi.fn() }));
vi.mock("./lease", () => ({
  acquireLease: vi.fn(),
  renewLease: vi.fn(),
  releaseLease: vi.fn(),
}));
vi.mock("./runs", () => ({ recordLayoutRun: vi.fn(), readSizeRun: vi.fn() }));
vi.mock("@/server/layout/plan-image", () => ({ loadPlanImageForAi: vi.fn() }));

const KEY = "sk-test-SENTINEL-0123";
const PROMPT = "PROMPT-SENTINEL phòng họp 12 chỗ";
const TRIED = "TRIED-SENTINEL bàn chữ U";
const RUN = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const SIZE_RUN = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const scope = { orgId: "o1" } as unknown as OrgScope;
const actor = { sub: "s1" };
const SECOND = 1000;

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
const ctx = (
  over: { seats?: ExistingSeat[]; w?: number; h?: number } & Partial<AiRoomContext> = {},
) =>
  ({
    room: { id: "r1", code: "C1", w: over.w ?? 12, h: over.h ?? 10, saved: true, layoutVersion: 4 },
    seats: over.seats ?? [],
    occupied: false,
    items: COMPILE_CATALOG,
    seatSets: SEAT_SETS,
    ...(over.occupied ? { occupied: true } : {}),
  }) as unknown as AiRoomContext;

const item = (id: string, key: string, x: number, y: number): PlanItem => ({
  id,
  item: key,
  x,
  y,
  facing: "s",
});
const goodPlan = (over: Partial<LayoutPlanV1> = {}) =>
  testPlan({
    summary: "Open plan",
    doors: [{ id: "door1", wall: "s", offset: 5, item: "door" }],
    deskGroups: [group("g1", { x: 2, y: 3, rows: 1, cols: 3 })],
    ...over,
  });
/** An item outside the room: dropped by the parser, so the round has errors. */
const badPlan = () => goodPlan({ furniture: [item("t1", "table.coffee", 90, 90)] });

type Res = Awaited<ReturnType<LayoutAi["generatePlan"]>>;
type Call = {
  input: Parameters<LayoutAi["generatePlan"]>[0];
  o: Parameters<LayoutAi["generatePlan"]>[1];
  open: number;
};
type Step = Res | { res: Res; advance?: number; abort?: boolean };
const fail = (code: (typeof AI_FAILURE_CODES)[number], reason?: string): Res =>
  ({ ok: false, code, ...(reason ? { reason } : {}) }) as Res;

let t = 0;
let logs: unknown[][];
function harness(steps: Step[], cr: AiCredentialResult = ok(), controller?: AbortController) {
  const calls: Call[] = [];
  const queue = [...steps];
  const generatePlan = vi.fn(async (input: Call["input"], o: Call["o"]) => {
    calls.push({ input, o, open });
    const next = queue.shift()!;
    const s = "res" in next ? next : { res: next as Res };
    t += s.advance ?? 0;
    if (s.abort) controller?.abort();
    return s.res;
  });
  const deps: GenerateDeps = {
    readCredential: async () => cr,
    layoutAi: () => ({ suggestSize: vi.fn(), generatePlan }),
    now: () => t,
  };
  return { calls, generatePlan, deps };
}
const planOk = (p: LayoutPlanV1): Res => ({ ok: true, value: p });
const run = (
  d: GenerateDeps,
  signal?: AbortSignal,
  tried: string[] = [TRIED],
  imageVersion: number | null = null,
) =>
  generateRoomLayout(
    pool as never,
    scope,
    actor,
    "r1",
    { runId: SIZE_RUN, tried, imageVersion },
    signal,
    d,
  );
const SHA = Buffer.alloc(32, 9);
const BYTES = Buffer.from("IMAGE-BYTES-SENTINEL");
const RUN_IMAGE = { sha256: SHA, width: 400, height: 300 };
const planImage = (over: Partial<PlanImageForAi> = {}): PlanImageForAi => ({
  version: 3,
  mediaType: "image/png",
  width: 400,
  height: 300,
  sha256: SHA,
  bytes: BYTES,
  ...over,
});
const recorded = () => vi.mocked(recordLayoutRun).mock.calls.map((c) => c[2]);

beforeEach(() => {
  open = 0;
  t = 0;
  logs = [];
  for (const m of ["log", "error", "warn", "info"] as const) {
    vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a));
  }
  vi.mocked(loadAiRoomContext).mockResolvedValue(ctx());
  vi.mocked(readSizeRun).mockResolvedValue({ prompt: PROMPT, image: null });
  vi.mocked(acquireLease).mockResolvedValue("lease-1");
  vi.mocked(renewLease).mockResolvedValue(true);
  vi.mocked(recordLayoutRun).mockResolvedValue({ runId: RUN, stale: false });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("generateRoomLayout refusals before the provider", () => {
  it.each([{ status: "not_configured" as const }, { status: "needs_reentry" as const }])(
    "$status -> 409 ai_not_configured, nothing else runs",
    async (cr) => {
      const h = harness([], cr);
      expect(await run(h.deps)).toEqual({ ok: false, status: 409, code: "ai_not_configured" });
      expect(readSizeRun).not.toHaveBeenCalled();
      expect(acquireLease).not.toHaveBeenCalled();
      expect(recordLayoutRun).not.toHaveBeenCalled();
    },
  );

  it("an unchecked run id -> 422 ai_prompt_invalid without reason, no lease, call or run", async () => {
    vi.mocked(readSizeRun).mockResolvedValue(null);
    const h = harness([]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 422, code: "ai_prompt_invalid" });
    expect(loadAiRoomContext).not.toHaveBeenCalled();
    expect(acquireLease).not.toHaveBeenCalled();
    expect(h.generatePlan).not.toHaveBeenCalled();
    expect(recordLayoutRun).not.toHaveBeenCalled();
  });

  it("a room not in the org -> 404", async () => {
    vi.mocked(loadAiRoomContext).mockResolvedValue(null);
    expect(await run(harness([]).deps)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(acquireLease).not.toHaveBeenCalled();
  });

  it("an occupant -> 409 room_occupied", async () => {
    vi.mocked(loadAiRoomContext).mockResolvedValue(ctx({ occupied: true }));
    const h = harness([]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 409, code: "room_occupied" });
    expect(acquireLease).not.toHaveBeenCalled();
    expect(h.generatePlan).not.toHaveBeenCalled();
  });

  it.each([
    [2, 10],
    [10, 3],
  ])("a %ix%i room -> 409 layout_out_of_bounds with min", async (w, h) => {
    vi.mocked(loadAiRoomContext).mockResolvedValue(ctx({ w, h }));
    const hh = harness([]);
    expect(await run(hh.deps)).toEqual({
      ok: false,
      status: 409,
      code: "layout_out_of_bounds",
      min: { w: 3, h: 4 },
    });
    expect(acquireLease).not.toHaveBeenCalled();
    expect(hh.generatePlan).not.toHaveBeenCalled();
    expect(recordLayoutRun).not.toHaveBeenCalled();
  });

  it("a held lease -> 409 ai_run_in_progress, no call, no run", async () => {
    vi.mocked(acquireLease).mockResolvedValue(null);
    const h = harness([]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 409, code: "ai_run_in_progress" });
    expect(h.generatePlan).not.toHaveBeenCalled();
    expect(recordLayoutRun).not.toHaveBeenCalled();
    expect(releaseLease).not.toHaveBeenCalled();
  });
});

describe("generateRoomLayout success paths", () => {
  it("a clean plan -> 200, round 0 only, layout passes the layout rules, one ok run", async () => {
    const h = harness([planOk(goodPlan())]);
    const r = await run(h.deps);
    expect(r).toMatchObject({
      ok: true,
      value: {
        runId: RUN,
        baseVersion: 4,
        grid: { w: 12, h: 10 },
        repairRounds: 0,
        degraded: null,
      },
    });
    if (!r.ok) throw new Error("unreachable");
    const l = r.value.layout;
    expect(l.warnings).toEqual([]);
    expect(l.summary).toBe("Open plan");
    const specs = testCtx(12, 10).specs;
    const body = {
      baseVersion: 0,
      w: l.w,
      h: l.h,
      floors: l.floors,
      fixtures: l.fixtures,
      seats: l.seats.map((s, i) => ({
        id: `00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`,
        sprite: s.sprite,
        x: s.x,
        y: s.y,
        rotation: s.rotation,
        shape: seat(1).set,
      })),
    };
    expect(checkLayoutRulesSpec(body, specs)).toEqual({ ok: true });
    expect(h.calls).toHaveLength(1);
    expect(recordLayoutRun).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordLayoutRun).mock.calls[0]![3]).toEqual({
      layoutVersion: 4,
      w: 12,
      h: 10,
    });
    expect(recorded()[0]).toMatchObject({
      step: "layout",
      outcome: "ok",
      reason: null,
      summary: "Open plan",
      provider: "anthropic",
      model: "claude-test",
      prompt: PROMPT,
    });
    expect(renewLease).not.toHaveBeenCalled();
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("an empty plan summary is recorded as 'no summary'", async () => {
    await run(harness([planOk(goodPlan({ summary: "" }))]).deps);
    expect(recorded()[0]).toMatchObject({ outcome: "ok", summary: "no summary" });
  });

  it("one repair fixes the plan: 2 calls, the second carries previous output and errors", async () => {
    const first = badPlan();
    const h = harness([planOk(first), planOk(goodPlan())]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 1, degraded: null } });
    expect(h.calls).toHaveLength(2);
    const repair = h.calls[1]!.input.repair!;
    expect(repair.previous).toEqual(first);
    expect(repair.errors).toContain("t1: outside_room");
    expect(h.calls[0]!.input.repair).toBeUndefined();
    expect(renewLease).toHaveBeenCalledTimes(1);
    expect(recorded()[0]).toMatchObject({ outcome: "ok", reason: null });
  });

  it("errors after 2 repairs: 3 calls, repairRounds 2, dropped_item warnings, not degraded", async () => {
    const h = harness([planOk(badPlan()), planOk(badPlan()), planOk(badPlan())]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 2, degraded: null } });
    if (!r.ok) throw new Error("unreachable");
    expect(h.calls).toHaveLength(3);
    expect(r.value.layout.warnings).toContainEqual(
      expect.objectContaining({ code: "dropped_item", ref: "t1" }),
    );
  });

  it("protected seats without slots after 2 repairs: unplaced ids and a too_few_desks warning", async () => {
    vi.mocked(loadAiRoomContext).mockResolvedValue(
      ctx({ seats: [seat(1, { hasDevice: true }), seat(2, { hasPendingRequest: true })] }),
    );
    const noDesks = () => planOk(goodPlan({ deskGroups: [] }));
    const h = harness([noDesks(), noDesks(), noDesks()]);
    const r = await run(h.deps);
    if (!r.ok) throw new Error("unreachable");
    expect(r.value.layout.unplacedSeatIds).toEqual(["seat-1", "seat-2"]);
    expect(r.value.layout.removedSeatIds).toEqual([]);
    expect(r.value.layout.warnings.some((w) => w.code === "too_few_desks")).toBe(true);
    expect(h.calls[0]!.input.minimum).toEqual({ desk: 2, chair: 0, total: 2 });
  });

  it("provider and model of the run come from the credential read at the start", async () => {
    await run(harness([planOk(goodPlan())]).deps);
    expect(recorded()[0]).toMatchObject({ provider: "anthropic", model: "claude-test" });
  });
});

describe("generateRoomLayout deadline", () => {
  it("105 s after round 0: no repair call, degraded deadline, last compile", async () => {
    const h = harness([{ res: planOk(badPlan()), advance: 105 * SECOND }]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 0, degraded: "deadline" } });
    expect(h.calls).toHaveLength(1);
    expect(recorded()[0]).toMatchObject({ outcome: "ok", reason: "deadline" });
  });

  it("clock at 105 s after round 1: the second repair is skipped", async () => {
    const h = harness([
      { res: planOk(badPlan()), advance: 30 * SECOND },
      { res: planOk(badPlan()), advance: 75 * SECOND },
    ]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 1, degraded: "deadline" } });
    expect(h.calls).toHaveLength(2);
  });

  it("timeoutMs is min(60000, remaining) on each call", async () => {
    const h = harness([{ res: planOk(badPlan()), advance: 75 * SECOND }, planOk(goodPlan())]);
    await run(h.deps);
    expect(h.calls.map((c) => c.o.timeoutMs)).toEqual([60_000, 45_000]);
  });

  it("round 0 is skipped when the deadline is already near: provider_error deadline, no call", async () => {
    const h = harness([]);
    const r = await run({ ...h.deps, totalMs: 15 * SECOND });
    expect(r).toEqual({ ok: false, status: 502, code: "ai_unavailable" });
    expect(h.calls).toHaveLength(0);
    expect(recorded()).toHaveLength(1);
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: "deadline" });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("renewLease false before a repair -> no call, degraded lease_lost, run reason lease_lost with reasonIsCode", async () => {
    vi.mocked(renewLease).mockResolvedValue(false);
    const h = harness([planOk(badPlan())]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 0, degraded: "lease_lost" } });
    expect(renewLease).toHaveBeenCalledTimes(1);
    expect(h.calls).toHaveLength(1);
    expect(recorded()[0]).toMatchObject({
      outcome: "ok",
      reason: "lease_lost",
      reasonIsCode: true,
    });
  });

  it("lease_lost still returns the last compile and releases the lease", async () => {
    vi.mocked(renewLease).mockResolvedValue(false);
    const h = harness([planOk(badPlan())]);
    const r = await run(h.deps);
    expect(r.ok).toBe(true);
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("time over and renewal would fail -> deadline wins, renewLease not called", async () => {
    vi.mocked(renewLease).mockResolvedValue(false);
    const h = harness([{ res: planOk(badPlan()), advance: 105 * SECOND }]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { degraded: "deadline" } });
    expect(renewLease).not.toHaveBeenCalled();
    expect(recorded()[0]).toMatchObject({ reason: "deadline", reasonIsCode: true });
  });
});

describe("generateRoomLayout repair failures", () => {
  it("a repair call failing with ai_quota -> 200 degraded repair_failed", async () => {
    const h = harness([planOk(badPlan()), fail("ai_quota")]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 1, degraded: "repair_failed" } });
    expect(recorded()[0]).toMatchObject({ outcome: "ok", reason: "repair_failed:ai_quota" });
  });

  it("a repair output that is not an object -> repair_failed:ai_bad_output", async () => {
    const h = harness([planOk(badPlan()), { ok: true, value: "not an object" }]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { degraded: "repair_failed" } });
    expect(recorded()[0]).toMatchObject({ reason: "repair_failed:ai_bad_output" });
  });
});

describe("generateRoomLayout round 0 failures", () => {
  it.each(AI_FAILURE_CODES)("%s -> aiFailureStatus and a provider_error run", async (code) => {
    const h = harness([fail(code)]);
    expect(await run(h.deps)).toEqual({ ok: false, status: aiFailureStatus(code), code });
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: code, summary: null });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("an output that is not an object -> 502 ai_bad_output, run bad_output field:root", async () => {
    const h = harness([{ ok: true, value: [] }]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 502, code: "ai_bad_output" });
    expect(recorded()[0]).toMatchObject({ outcome: "bad_output", reason: "field:root" });
  });
});

describe("generateRoomLayout enums fallback", () => {
  it("bad_request on round 0 -> second call with enums false, then a repair keeps enums false", async () => {
    const h = harness([
      fail("ai_unavailable", "bad_request"),
      planOk(badPlan()),
      planOk(goodPlan()),
    ]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { repairRounds: 1 } });
    expect(h.calls.map((c) => c.o.enums)).toEqual([true, false, false]);
    expect(renewLease).toHaveBeenCalledTimes(2);
  });

  it("the fallback failing again -> provider_error ai_unavailable, only one retry", async () => {
    const h = harness([
      fail("ai_unavailable", "bad_request"),
      fail("ai_unavailable", "bad_request"),
    ]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 502, code: "ai_unavailable" });
    expect(h.calls).toHaveLength(2);
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: "ai_unavailable" });
  });

  it("bad_request with 15 s left -> no retry", async () => {
    const h = harness([{ res: fail("ai_unavailable", "bad_request"), advance: 105 * SECOND }]);
    expect(await run(h.deps)).toMatchObject({ ok: false, code: "ai_unavailable" });
    expect(h.calls).toHaveLength(1);
    expect(renewLease).not.toHaveBeenCalled();
    expect(recorded()[0]).toMatchObject({ reason: "ai_unavailable" });
  });

  it("bad_request on round 0 and renewLease false -> no retry, run reason lease_lost, same 502 ai_unavailable", async () => {
    vi.mocked(renewLease).mockResolvedValue(false);
    const h = harness([fail("ai_unavailable", "bad_request")]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 502, code: "ai_unavailable" });
    expect(h.calls).toHaveLength(1);
    expect(renewLease).toHaveBeenCalledTimes(1);
    expect(recorded()[0]).toMatchObject({
      outcome: "provider_error",
      reason: "lease_lost",
      reasonIsCode: true,
    });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it.each(["timeout", "aborted", "rate_limit", undefined])(
    "reason %s -> no retry",
    async (reason) => {
      const h = harness([fail("ai_unavailable", reason)]);
      await run(h.deps);
      expect(h.calls).toHaveLength(1);
    },
  );

  it("a repair-round bad_request -> repair_failed:ai_unavailable, no fallback call", async () => {
    const h = harness([planOk(badPlan()), fail("ai_unavailable", "bad_request")]);
    const r = await run(h.deps);
    expect(r).toMatchObject({ ok: true, value: { degraded: "repair_failed" } });
    expect(h.calls).toHaveLength(2);
    expect(recorded()[0]).toMatchObject({ reason: "repair_failed:ai_unavailable" });
  });
});

describe("generateRoomLayout abort, recording and lease", () => {
  it("abort during a repair call -> provider_error client_aborted, lease released, no signal to the recorder", async () => {
    const c = new AbortController();
    const h = harness(
      [planOk(badPlan()), { res: fail("ai_unavailable", "aborted"), abort: true }],
      ok(),
      c,
    );
    const r = await run(h.deps, c.signal);
    expect(r).toEqual({ ok: false, status: 502, code: "ai_unavailable" });
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: "client_aborted" });
    expect(vi.mocked(recordLayoutRun).mock.calls[0]!.length).toBe(4);
    expect(JSON.stringify(vi.mocked(recordLayoutRun).mock.calls[0])).not.toContain("signal");
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("abort after a successful round with errors -> no further call, same recording", async () => {
    const c = new AbortController();
    const h = harness([{ res: planOk(badPlan()), abort: true }], ok(), c);
    const r = await run(h.deps, c.signal);
    expect(r).toEqual({ ok: false, status: 502, code: "ai_unavailable" });
    expect(h.calls).toHaveLength(1);
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: "client_aborted" });
  });

  it("abort after a clean compile still records client_aborted", async () => {
    const c = new AbortController();
    const h = harness([{ res: planOk(goodPlan()), abort: true }], ok(), c);
    expect(await run(h.deps, c.signal)).toMatchObject({ ok: false, code: "ai_unavailable" });
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: "client_aborted" });
  });

  it("a stale recording -> 409 layout_stale and the lease is released", async () => {
    vi.mocked(recordLayoutRun).mockResolvedValue({ runId: RUN, stale: true });
    const h = harness([planOk(goodPlan())]);
    expect(await run(h.deps)).toEqual({ ok: false, status: 409, code: "layout_stale" });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("a throwing recorder: the error propagates and the lease is released", async () => {
    vi.mocked(recordLayoutRun).mockRejectedValue(new Error("db down"));
    await expect(run(harness([planOk(goodPlan())]).deps)).rejects.toThrow("db down");
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("a throwing renewLease after a call: records provider_error internal, releases the lease, rethrows", async () => {
    vi.mocked(renewLease).mockRejectedValue(new Error("renew down"));
    const h = harness([planOk(badPlan())]);
    await expect(run(h.deps)).rejects.toThrow("renew down");
    expect(recorded()).toHaveLength(1);
    expect(recorded()[0]).toMatchObject({
      outcome: "provider_error",
      reason: "internal",
      reasonIsCode: true,
    });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("a throwing generatePlan: records provider_error internal even if that recording throws, error propagates", async () => {
    vi.mocked(recordLayoutRun).mockRejectedValue(new Error("rec down"));
    const deps: GenerateDeps = {
      readCredential: async () => ok(),
      layoutAi: () => ({
        suggestSize: vi.fn(),
        generatePlan: vi.fn(async () => {
          throw new Error("boom");
        }),
      }),
      now: () => t,
    };
    await expect(run(deps)).rejects.toThrow("boom");
    expect(recordLayoutRun).toHaveBeenCalledTimes(1);
    expect(recorded()[0]).toMatchObject({ outcome: "provider_error", reason: "internal" });
    expect(releaseLease).toHaveBeenCalledTimes(1);
  });

  it("no client is checked out during any generatePlan call", async () => {
    const h = harness([planOk(badPlan()), planOk(goodPlan())]);
    await run(h.deps);
    expect(h.calls.map((c) => c.open)).toEqual([0, 0]);
  });
});

describe("generateRoomLayout secrets", () => {
  it("key, prompt and tried text stay out of logs, refusals and the recorder's reason and summary", async () => {
    const seen: unknown[] = [];
    for (const steps of [
      [fail("ai_quota")],
      [{ ok: true as const, value: [] }],
      [planOk(badPlan()), fail("ai_unavailable")],
    ] as Step[][]) {
      const h = harness(steps);
      seen.push(await run(h.deps));
      expect(h.calls[0]!.input.tried).toEqual([TRIED]);
      expect(h.calls[0]!.input.prompt).toBe(PROMPT);
    }
    const out = JSON.stringify([seen, logs, recorded().map((r) => [r.reason, r.summary])]);
    for (const s of [KEY, "PROMPT-SENTINEL", "TRIED-SENTINEL"]) expect(out).not.toContain(s);
    expect(recorded().every((r) => r.prompt === PROMPT)).toBe(true);
  });
});

describe("generateRoomLayout plan image (LAY-08 phase 2)", () => {
  const withImage = () => {
    vi.mocked(readSizeRun).mockResolvedValue({ prompt: PROMPT, image: RUN_IMAGE });
    vi.mocked(loadPlanImageForAi).mockResolvedValue(planImage());
  };
  const refused409 = { ok: false, status: 409, code: "plan_image_changed" };

  it("round 0, the enums:false retry and both repair rounds carry the same image object", async () => {
    withImage();
    const h = harness([
      fail("ai_unavailable", "bad_request"),
      planOk(badPlan()),
      planOk(badPlan()),
      planOk(goodPlan()),
    ]);
    await run(h.deps, undefined, [TRIED], 3);
    expect(h.calls).toHaveLength(4);
    const first = h.calls[0]!.input.image;
    expect(first).toMatchObject({ mediaType: "image/png", width: 400, height: 300 });
    for (const c of h.calls) expect(c.input.image).toBe(first);
    expect(vi.mocked(loadPlanImageForAi).mock.calls[0]!.slice(2)).toEqual(["r1", 3]);
  });

  it("no image anywhere: no generatePlan input has an image and no load happens", async () => {
    const h = harness([planOk(badPlan()), planOk(goodPlan())]);
    await run(h.deps);
    expect(loadPlanImageForAi).not.toHaveBeenCalled();
    for (const c of h.calls) expect(Object.hasOwn(c.input, "image")).toBe(false);
    expect(recorded()[0]!.image).toBeNull();
  });

  it("size run with an image and a request without a version -> 409; no lease or call", async () => {
    vi.mocked(readSizeRun).mockResolvedValue({ prompt: PROMPT, image: RUN_IMAGE });
    const h = harness([]);
    expect(await run(h.deps)).toEqual(refused409);
    expect(loadPlanImageForAi).not.toHaveBeenCalled();
    expect(acquireLease).not.toHaveBeenCalled();
    expect(h.generatePlan).not.toHaveBeenCalled();
    expect(recordLayoutRun).not.toHaveBeenCalled();
  });

  it("size run without an image and a request with a version -> 409; no lease or call", async () => {
    const h = harness([]);
    expect(await run(h.deps, undefined, [TRIED], 3)).toEqual(refused409);
    expect(acquireLease).not.toHaveBeenCalled();
    expect(h.generatePlan).not.toHaveBeenCalled();
  });

  it("the image gone or another version -> 409; sha256 mismatch -> 409; no lease or call", async () => {
    vi.mocked(readSizeRun).mockResolvedValue({ prompt: PROMPT, image: RUN_IMAGE });
    for (const loaded of [null, planImage({ sha256: Buffer.alloc(32, 1) })]) {
      vi.mocked(loadPlanImageForAi).mockResolvedValue(loaded);
      const h = harness([]);
      expect(await run(h.deps, undefined, [TRIED], 3)).toEqual(refused409);
      expect(h.generatePlan).not.toHaveBeenCalled();
    }
    expect(acquireLease).not.toHaveBeenCalled();
    expect(recordLayoutRun).not.toHaveBeenCalled();
  });

  it("404 and room_occupied come before the image load", async () => {
    withImage();
    vi.mocked(loadAiRoomContext).mockResolvedValueOnce(null);
    await run(harness([]).deps, undefined, [TRIED], 3);
    vi.mocked(loadAiRoomContext).mockResolvedValueOnce(ctx({ occupied: true }));
    await run(harness([]).deps, undefined, [TRIED], 3);
    expect(loadPlanImageForAi).not.toHaveBeenCalled();
  });

  it("every recordLayoutRun call (ok, refuse, catch fallback) carries the image", async () => {
    withImage();
    await run(harness([planOk(goodPlan())]).deps, undefined, [TRIED], 3);
    await run(harness([fail("ai_quota")]).deps, undefined, [TRIED], 3);
    const throwing: GenerateDeps = {
      readCredential: async () => ok(),
      layoutAi: () => ({
        suggestSize: vi.fn(),
        generatePlan: vi.fn(async () => {
          throw new Error("boom");
        }),
      }),
      now: () => t,
    };
    await expect(run(throwing, undefined, [TRIED], 3)).rejects.toThrow("boom");
    const all = recorded();
    expect(all).toHaveLength(3);
    for (const r of all) expect(r.image).toEqual(RUN_IMAGE);
  });

  it("image bytes stay out of logs and the recorder input", async () => {
    withImage();
    const out = await run(harness([planOk(goodPlan())]).deps, undefined, [TRIED], 3);
    expect(JSON.stringify(out)).not.toContain("IMAGE-BYTES-SENTINEL");
    expect(JSON.stringify(logs)).not.toContain("IMAGE-BYTES-SENTINEL");
    expect(JSON.stringify(recorded())).not.toContain("IMAGE-BYTES-SENTINEL");
  });
});
