import { describe, expect, it } from "vitest";
import { bytesToBase64 } from "@/lib/base64";
import type { AiPlanSuggestResponse } from "@/lib/layout-ai/api";
import {
  initialPlanDialog,
  planDialogReducer,
  type FromPlanRequest,
  type PlanDialogAction,
  type PlanDialogState,
} from "@/lib/rooms/plan-dialog";
import type { PreparedPlanImage } from "../plan-image/prepare";
import type { LayoutAiResult } from "../roomlayout/layout-ai-api";
import type { PlanRoomCreated } from "./plan-room-api";
import {
  newPlanRunLock,
  runAnalyse,
  runClose,
  runCreate,
  runPick,
  runStop,
  type PlanRunDeps,
} from "./plan-room-run";

const RUN = "11111111-1111-4111-8111-111111111111";
const ROOM = "22222222-2222-4222-8222-222222222222";
const BYTES = new Uint8Array([1, 2, 3, 4, 5]);
const B64 = bytesToBase64(BYTES);

const suggestRes: AiPlanSuggestResponse = {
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

type Def<T> = { args: unknown[]; resolve: (v: LayoutAiResult<T>) => void };
function deferredList<T>() {
  const list: Def<T>[] = [];
  const call = (...args: unknown[]) =>
    new Promise<LayoutAiResult<T>>((resolve) => list.push({ args, resolve }));
  return { list, call };
}

function harness() {
  const suggest = deferredList<AiPlanSuggestResponse>();
  const create = deferredList<PlanRoomCreated>();
  const h = {
    s: planDialogReducer(initialPlanDialog, { type: "open" }) as PlanDialogState,
    events: [] as PlanDialogAction[],
    suggest,
    create,
    lock: newPlanRunLock(),
    holder: { current: null } as PlanRunDeps["holder"],
    prepared: {
      ok: true,
      bytes: BYTES,
      mime: "image/png",
      width: 10,
      height: 10,
    } as PreparedPlanImage,
    d: null as unknown as PlanRunDeps,
  };
  h.d = {
    api: { suggest: suggest.call, create: create.call } as unknown as PlanRunDeps["api"],
    prepare: () => Promise.resolve(h.prepared),
    lock: h.lock,
    holder: h.holder,
    getState: () => h.s,
    dispatch: (a) => {
      h.events.push(a);
      h.s = planDialogReducer(h.s, a);
    },
  };
  return h;
}
type H = ReturnType<typeof harness>;
const file = new Blob(["x"], { type: "image/png" });

async function toAnalysing(h: H) {
  await runPick(h.d, file);
  return runAnalyse(h.d);
}
const flush = () => new Promise((r) => setTimeout(r, 0));
async function toReview(h: H) {
  const p = toAnalysing(h);
  await flush();
  h.suggest.list[0].resolve({ ok: true, value: suggestRes });
  await p;
}

describe("plan room run", () => {
  it("pick prepares the file and keeps the bytes in memory", async () => {
    const h = harness();
    await runPick(h.d, file);
    expect(h.s.image).toEqual({ status: "ready", mime: "image/png" });
    expect(h.holder.current?.bytes).toBe(BYTES);
    h.prepared = { ok: false, code: "image_invalid" };
    await runPick(h.d, file);
    expect(h.s).toMatchObject({ image: null, error: { key: "image_invalid" } });
    expect(h.holder.current).toBeNull();
  });

  it("analyse sends the base64 of the prepared bytes and the prompt", async () => {
    const h = harness();
    const p = toAnalysing(h);
    await flush();
    h.suggest.list[0].resolve({ ok: true, value: suggestRes });
    await p;
    expect(h.suggest.list).toHaveLength(1);
    expect(h.suggest.list[0].args[0]).toBe(h.s.prompt);
    expect(h.suggest.list[0].args[1]).toEqual({ type: "image/png", data: B64 });
    expect(h.suggest.list[0].args[2]).toBeInstanceOf(AbortSignal);
    expect(h.s.step).toBe("review");
    expect(h.lock.inFlight).toBe(false);
  });

  it("create sends the same runId, roomId and image data; a retry after a network failure reuses them", async () => {
    const h = harness();
    await toReview(h);
    const p = runCreate(h.d);
    const first = h.create.list[0].args[0] as FromPlanRequest;
    expect(first).toEqual({
      runId: RUN,
      roomId: ROOM,
      code: "C302",
      name: "Room",
      w: 12,
      h: 8,
      image: { type: "image/png", data: B64 },
    });
    h.create.list[0].resolve({ ok: false, code: "network" });
    await p;
    expect(h.s).toMatchObject({ step: "review", error: { key: "network" } });
    const q = runCreate(h.d);
    expect(h.create.list[1].args[0]).toEqual(first);
    h.create.list[1].resolve({ ok: true, value: { id: ROOM, code: "C302" } });
    await q;
    expect(h.s).toMatchObject({ step: "done", created: { code: "C302", runId: RUN } });
  });

  it("a double create makes one call", async () => {
    const h = harness();
    await toReview(h);
    const p = runCreate(h.d);
    const q = runCreate(h.d);
    expect(h.create.list).toHaveLength(1);
    h.create.list[0].resolve({ ok: true, value: { id: ROOM, code: "C302" } });
    await Promise.all([p, q]);
    expect(h.create.list).toHaveLength(1);
  });

  it("close during analysing aborts the signal and never calls create", async () => {
    const h = harness();
    const p = toAnalysing(h);
    await flush();
    const signal = h.suggest.list[0].args[2] as AbortSignal;
    expect(runClose(h.d)).toBe(true);
    expect(signal.aborted).toBe(true);
    h.suggest.list[0].resolve({ ok: true, value: suggestRes });
    await p;
    expect(h.s).toBe(initialPlanDialog);
    expect(h.create.list).toHaveLength(0);
  });

  it("stop while analysing returns to input and drops the late answer", async () => {
    const h = harness();
    const p = toAnalysing(h);
    await flush();
    runStop(h.d);
    expect(h.s.step).toBe("input");
    h.suggest.list[0].resolve({ ok: true, value: suggestRes });
    await p;
    expect(h.s.step).toBe("input");
  });

  it("close is refused while creating", async () => {
    const h = harness();
    await toReview(h);
    const p = runCreate(h.d);
    expect(runClose(h.d)).toBe(false);
    expect(h.s.step).toBe("creating");
    h.create.list[0].resolve({ ok: true, value: { id: ROOM, code: "C302" } });
    await p;
    expect(h.s.step).toBe("done");
  });

  it("a stale pick result is dropped after close", async () => {
    const h = harness();
    const p = runPick(h.d, file);
    runClose(h.d);
    await p;
    expect(h.holder.current).toBeNull();
    expect(h.s).toBe(initialPlanDialog);
  });
});
