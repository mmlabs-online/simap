import { describe, expect, it } from "vitest";
import type { AiGenerateResponse, AiSizeResponse, AiSizeSaveResponse } from "@/lib/layout-ai/api";
import {
  aiDialogReducer,
  initialAiDialog,
  isBusy,
  type AiDialogAction,
  type AiDialogState,
} from "@/lib/layout-editor/ai-dialog";
import { draftFromLayout } from "@/lib/layout-editor/draft";
import type { EditorAction, EditorState } from "@/lib/layout-editor/editor-state";
import { registrySpecs } from "@/lib/sprites/item-spec";
import {
  newAiRunLock,
  runClose,
  runConfirm,
  runDraw,
  runReload,
  runSelect,
  runStop,
  runSubmitPrompt,
  type AiRunDeps,
} from "./ai-run";
import type { LayoutAiApi, LayoutAiResult } from "./layout-ai-api";

const RUN = "11111111-1111-4111-8111-111111111111";
const RUN2 = "22222222-2222-4222-8222-222222222222";
const S1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const S2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROMPT = "phòng họp 12 chỗ";

const baseline = draftFromLayout(
  {
    w: 12,
    h: 8,
    floors: [],
    seats: [
      { id: S1, code: "Phòng-A-01", sprite: "desk.single", x: 2, y: 2, rotation: 0 },
      { id: S2, code: "Phòng-A-02", sprite: "desk.single", x: 6, y: 2, rotation: 0 },
    ],
    fixtures: [{ id: "", sprite: "plant.large", x: 9, y: 5, rotation: 0 }],
  },
  [],
);

const sizeRes: AiSizeResponse = {
  runId: RUN,
  w: 12,
  h: 8,
  adjusted: false,
  reason: "r",
  sizeReason: "sr",
  room: { w: 12, h: 8, saved: true, minW: 4, minH: 4, layoutVersion: 3 },
};
const saveRes: AiSizeSaveResponse = { w: 12, h: 8, layoutVersion: 4, changed: false };
const seatOf = (id: string, x: number) => ({
  seatId: id,
  code: null,
  setId: null,
  sprite: "desk.single",
  x,
  y: 2,
  rotation: 0 as const,
});
const genRes = (over: Partial<AiGenerateResponse> = {}, plantX = 10): AiGenerateResponse => ({
  runId: RUN2,
  baseVersion: 3,
  grid: { w: 12, h: 8 },
  repairRounds: 0,
  degraded: null,
  layout: {
    w: 12,
    h: 8,
    floors: [],
    fixtures: [{ sprite: "plant.large", x: plantX, y: 5, rotation: 0 }],
    seats: [seatOf(S1, 2), seatOf(S2, 6)],
    removedSeatIds: [],
    unplacedSeatIds: [],
    warnings: [],
    summary: "Phòng họp 12 chỗ",
  },
  ...over,
});

type Def<T> = { args: unknown[]; resolve: (v: LayoutAiResult<T>) => void };
function deferredList<T>() {
  const list: Def<T>[] = [];
  const call = (...args: unknown[]) =>
    new Promise<LayoutAiResult<T>>((resolve) => list.push({ args, resolve }));
  return { list, call };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

function harness(over: Partial<EditorState> = {}) {
  const size = deferredList<AiSizeResponse>();
  const save = deferredList<AiSizeSaveResponse>();
  const gen = deferredList<AiGenerateResponse>();
  const api = {
    suggestSize: size.call,
    saveSize: save.call,
    generate: gen.call,
  } as unknown as LayoutAiApi;
  const h = {
    s: { ...initialAiDialog, open: true, prompt: PROMPT } as AiDialogState,
    events: [] as AiDialogAction[],
    editorActions: [] as EditorAction[],
    reloads: 0,
    reloadResult: (): Promise<boolean> => Promise.resolve(true),
    editor: {
      baseline,
      baseVersion: 3,
      readOnly: false,
      save: { status: "idle" },
      seatSets: [],
      specs: registrySpecs,
      ...over,
    } as EditorState,
    size,
    save,
    gen,
    lock: newAiRunLock(),
    d: null as unknown as AiRunDeps,
  };
  h.d = {
    roomId: "r1",
    api,
    lock: h.lock,
    getDialog: () => h.s,
    getEditor: () => h.editor,
    dispatch: (a) => {
      h.events.push(a);
      h.s = aiDialogReducer(h.s, a);
    },
    dispatchEditor: (a) => h.editorActions.push(a),
    onReload: () => {
      h.reloads += 1;
      return h.reloadResult();
    },
  };
  return h;
}
type H = ReturnType<typeof harness>;

async function toSize(h: H) {
  const p = runSubmitPrompt(h.d);
  h.size.list[0].resolve({ ok: true, value: sizeRes });
  await p;
}
async function toReady(h: H) {
  await toSize(h);
  const p = runConfirm(h.d);
  h.save.list[0].resolve({ ok: true, value: saveRes });
  await p;
}
async function toResult(h: H) {
  await toReady(h);
  const p = runDraw(h.d);
  h.gen.list[0].resolve({ ok: true, value: genRes() });
  await p;
}

describe("ai-run sequencer", () => {
  it("sends the image version on size and generate when checked, omits it when not, and keeps the size run's snapshot", async () => {
    const h = harness();
    h.s = { ...h.s, image: { version: 5 }, useImage: true };
    await toReady(h);
    expect(h.size.list[0].args[3]).toBe(5);
    h.s = { ...h.s, useImage: false };
    const p = runDraw(h.d);
    expect(h.gen.list[0].args[1]).toMatchObject({ imageVersion: 5 });
    h.gen.list[0].resolve({ ok: true, value: genRes() });
    await p;
    const u = harness();
    u.s = { ...u.s, image: { version: 5 }, useImage: false };
    await toReady(u);
    expect(u.size.list[0].args[3]).toBeNull();
    const q = runDraw(u.d);
    expect(u.gen.list[0].args[1]).not.toHaveProperty("imageVersion");
    u.gen.list[0].resolve({ ok: true, value: genRes() });
    await q;
  });

  it("submitPrompt: submitPrompt{token:1}, suggestSize with the prompt unchanged, then sizeOk", async () => {
    const h = harness();
    const p = runSubmitPrompt(h.d);
    expect(h.events[0]).toEqual({ type: "submitPrompt", token: 1 });
    expect(h.size.list[0].args[0]).toBe("r1");
    expect(h.size.list[0].args[1]).toBe(PROMPT);
    expect(h.size.list[0].args[2]).toBeInstanceOf(AbortSignal);
    h.size.list[0].resolve({ ok: true, value: sizeRes });
    await p;
    expect(h.events[1]).toMatchObject({ type: "sizeOk", token: 1 });
    expect(h.s.step).toBe("size");
    expect(h.lock.inFlight).toBe(false);
  });

  it("submitPrompt failure: failed with aiErrorFor size; prompt_invalid keeps the reason", async () => {
    const h = harness();
    const p = runSubmitPrompt(h.d);
    h.size.list[0].resolve({ ok: false, code: "ai_prompt_invalid", reason: "not a room" });
    await p;
    expect(h.events[1]).toEqual({
      type: "failed",
      token: 1,
      error: { key: "prompt_invalid", reason: "not a room" },
    });
    expect(h.s.step).toBe("prompt");
  });

  it("double start while in flight: one API call, no second start event", async () => {
    const h = harness();
    const a = runSubmitPrompt(h.d);
    const b = runSubmitPrompt(h.d);
    await b;
    expect(h.size.list).toHaveLength(1);
    expect(h.events.filter((e) => e.type === "submitPrompt")).toHaveLength(1);
    h.size.list[0].resolve({ ok: true, value: sizeRes });
    await a;
  });

  it("stop aborts the signal, bumps the token, dispatches stop; the late result dispatches nothing", async () => {
    const h = harness();
    const p = runSubmitPrompt(h.d);
    const signal = h.size.list[0].args[2] as AbortSignal;
    runStop(h.d);
    expect(signal.aborted).toBe(true);
    expect(h.lock.token).toBe(2);
    expect(h.events.at(-1)).toEqual({ type: "stop" });
    expect(h.s.step).toBe("prompt");
    const n = h.events.length;
    h.size.list[0].resolve({ ok: true, value: sizeRes });
    await p;
    expect(h.events).toHaveLength(n);
    const q = runSubmitPrompt(h.d);
    h.size.list[1].resolve({ ok: false, code: "aborted" });
    await q;
  });

  it("a stale call's finally keeps the newer call's inFlight", async () => {
    const h = harness();
    const a = runSubmitPrompt(h.d);
    runStop(h.d);
    const b = runSubmitPrompt(h.d);
    expect(h.lock.inFlight).toBe(true);
    h.size.list[0].resolve({ ok: false, code: "aborted" });
    await a;
    expect(h.lock.inFlight).toBe(true);
    h.size.list[1].resolve({ ok: true, value: sizeRes });
    await b;
    expect(h.lock.inFlight).toBe(false);
    expect(h.s.step).toBe("size");
  });

  it("stop and close while confirming do nothing", async () => {
    const h = harness();
    await toSize(h);
    const p = runConfirm(h.d);
    expect(h.s.step).toBe("confirming");
    const n = h.events.length;
    const token = h.lock.token;
    runStop(h.d);
    runClose(h.d);
    expect(h.events).toHaveLength(n);
    expect(h.lock.token).toBe(token);
    expect(h.lock.abort?.signal.aborted).toBe(false);
    h.save.list[0].resolve({ ok: true, value: saveRes });
    await p;
    expect(h.s.step).toBe("ready");
  });

  it("confirm sends {w,h,baseVersion} read at call time and no signal", async () => {
    const h = harness();
    await toSize(h);
    h.s = { ...h.s, size: { w: " 14", h: "9 " } };
    h.editor = { ...h.editor, baseVersion: 7 };
    const p = runConfirm(h.d);
    expect(h.save.list[0].args).toEqual(["r1", { w: 14, h: 9, baseVersion: 7 }]);
    h.save.list[0].resolve({ ok: true, value: saveRes });
    await p;
  });

  it("confirm with an invalid size makes no call", async () => {
    const h = harness();
    await toSize(h);
    h.s = { ...h.s, size: { w: "1.5", h: "8" } };
    await runConfirm(h.d);
    expect(h.save.list).toHaveLength(0);
  });

  it("confirm: rebase dispatches aiResized before confirmOk; same does not", async () => {
    const h = harness();
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: { ...saveRes, w: 14, h: 9, changed: true } });
    await p;
    expect(h.editorActions).toHaveLength(1);
    expect(h.editorActions[0]).toMatchObject({ type: "aiResized", version: 4 });
    expect(h.events.at(-1)).toMatchObject({ type: "confirmOk" });

    const same = harness();
    await toReady(same);
    expect(same.editorActions).toEqual([]);
  });

  it("confirm: a size that cuts items reloads once and sends no confirmOk", async () => {
    const h = harness();
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: { ...saveRes, w: 4, h: 4, changed: true } });
    await p;
    expect(h.reloads).toBe(1);
    expect(h.editorActions).toEqual([]);
    expect(h.events.some((e) => e.type === "confirmOk")).toBe(false);
    expect(h.s.step).toBe("size");
    expect(h.s.error).toEqual({ key: "size_unknown" });
    expect(h.s.token).toBeNull();
    expect(h.lock.inFlight).toBe(false);
    expect(h.events.at(-1)).toMatchObject({ type: "failed" });
  });

  const CUTS = { ...saveRes, w: 4, h: 4, changed: true };

  it("confirm: reload plan, reload resolves false -> size_saved_reload_failed", async () => {
    const h = harness();
    h.reloadResult = () => Promise.resolve(false);
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: CUTS });
    await p;
    expect(h.s.step).toBe("size");
    expect(h.s.error).toEqual({ key: "size_saved_reload_failed" });
    expect(isBusy(h.s)).toBe(false);
    expect(h.lock.inFlight).toBe(false);
    expect(h.reloads).toBe(1);
    expect(h.events.some((e) => e.type === "confirmOk")).toBe(false);
    expect(h.editorActions).toEqual([]);
    expect(h.events.at(-1)).toMatchObject({ type: "failed" });
    runClose(h.d, { reload: false });
    expect(h.s.open).toBe(false);
    expect(h.reloads).toBe(1);
  });

  it("confirm: reload plan, reload rejects -> size_saved_reload_failed", async () => {
    const h = harness();
    h.reloadResult = () => Promise.reject(new Error("boom"));
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: CUTS });
    await p;
    expect(h.s.error).toEqual({ key: "size_saved_reload_failed" });
    expect(isBusy(h.s)).toBe(false);
    expect(h.lock.inFlight).toBe(false);
  });

  it("confirm: reload plan, reload resolves true keeps size_unknown", async () => {
    const h = harness();
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: CUTS });
    await p;
    expect(h.s.error).toEqual({ key: "size_unknown" });
    expect(h.reloads).toBe(1);
  });

  it("confirm: Close during a slow reload, a late false is ignored", async () => {
    const h = harness();
    let release: (ok: boolean) => void = () => {};
    h.reloadResult = () => new Promise<boolean>((r) => (release = r));
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: CUTS });
    await flush();
    expect(h.s.step).toBe("size");
    runClose(h.d, { reload: false });
    release(false);
    await p;
    expect(h.s.open).toBe(false);
    expect(h.s.step).toBe("prompt");
    expect(h.s.error).toBeNull();
  });

  it("confirm: editing the size before the reload fails, the late failure is ignored", async () => {
    const h = harness();
    let release: (ok: boolean) => void = () => {};
    h.reloadResult = () => new Promise<boolean>((r) => (release = r));
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: CUTS });
    await flush();
    h.d.dispatch({ type: "editSize", field: "w", text: "12" });
    expect(h.s.error).toBeNull();
    release(false);
    await p;
    expect(h.s.error).toBeNull();
  });

  it("confirm: a retired run's late reload failure is ignored even when the reducer would accept it", async () => {
    const h = harness();
    let release: (ok: boolean) => void = () => {};
    h.reloadResult = () => new Promise<boolean>((r) => (release = r));
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: CUTS });
    await flush();
    expect(h.s.step).toBe("size");
    expect(h.s.error).toEqual({ key: "size_unknown" });
    // What retire() does to the lock, without any dialog event: only the token check can stop the failure.
    h.lock.token += 1;
    release(false);
    await p;
    expect(h.s.error).toEqual({ key: "size_unknown" });
    expect(
      h.events.some((e) => e.type === "failed" && e.error.key === "size_saved_reload_failed"),
    ).toBe(false);
  });

  describe("runReload", () => {
    it("manual reload fails while the automatic reload is pending -> size_saved_reload_failed", async () => {
      const h = harness();
      let releaseAuto: (ok: boolean) => void = () => {};
      let calls = 0;
      h.reloadResult = () => {
        calls += 1;
        return calls === 1
          ? new Promise<boolean>((r) => (releaseAuto = r))
          : Promise.resolve(false);
      };
      await toSize(h);
      const p = runConfirm(h.d);
      h.save.list[0].resolve({ ok: true, value: CUTS });
      await flush();
      expect(h.s.error).toEqual({ key: "size_unknown" });
      await runReload(h.d);
      // The superseded automatic reload resolves true, as useRoomLayout does.
      releaseAuto(true);
      await p;
      expect(h.s.error).toEqual({ key: "size_saved_reload_failed" });
      expect(h.reloads).toBe(2);
      expect(h.lock.inFlight).toBe(false);
      expect(isBusy(h.s)).toBe(false);
    });

    it("manual reload fails after the automatic reload settled true -> size_saved_reload_failed", async () => {
      const h = harness();
      await toSize(h);
      const p = runConfirm(h.d);
      h.save.list[0].resolve({ ok: true, value: CUTS });
      await p;
      expect(h.s.error).toEqual({ key: "size_unknown" });
      h.reloadResult = () => Promise.resolve(false);
      await runReload(h.d);
      expect(h.s.error).toEqual({ key: "size_saved_reload_failed" });
      expect(h.reloads).toBe(2);
    });

    it("manual reload rejects after the automatic reload settled true -> size_saved_reload_failed", async () => {
      const h = harness();
      await toSize(h);
      const p = runConfirm(h.d);
      h.save.list[0].resolve({ ok: true, value: CUTS });
      await p;
      h.reloadResult = () => Promise.reject(new Error("boom"));
      await runReload(h.d);
      expect(h.s.error).toEqual({ key: "size_saved_reload_failed" });
    });

    it("success calls onReload once and leaves the dialog state unchanged", async () => {
      const h = harness();
      await toSize(h);
      const p = runConfirm(h.d);
      h.save.list[0].resolve({ ok: true, value: CUTS });
      await p;
      const before = h.s;
      const reloads = h.reloads;
      await runReload(h.d);
      expect(h.reloads).toBe(reloads + 1);
      expect(h.s).toBe(before);
      expect(h.s.error).toEqual({ key: "size_unknown" });
      expect(h.editorActions).toEqual([]);
    });

    it("Close before a failing manual reload settles is ignored", async () => {
      const h = harness();
      await toSize(h);
      const p = runConfirm(h.d);
      h.save.list[0].resolve({ ok: true, value: CUTS });
      await p;
      let release: (ok: boolean) => void = () => {};
      h.reloadResult = () => new Promise<boolean>((r) => (release = r));
      const m = runReload(h.d);
      runClose(h.d, { reload: false });
      release(false);
      await m;
      expect(h.s.open).toBe(false);
      expect(h.s.error).toBeNull();
    });

    it("a retired run's late manual reload failure is ignored even when the reducer would accept it", async () => {
      const h = harness();
      await toSize(h);
      const p = runConfirm(h.d);
      h.save.list[0].resolve({ ok: true, value: CUTS });
      await p;
      let release: (ok: boolean) => void = () => {};
      h.reloadResult = () => new Promise<boolean>((r) => (release = r));
      const m = runReload(h.d);
      // What retire() does to the lock, without any dialog event: only the token check can stop the failure.
      h.lock.token += 1;
      release(false);
      await m;
      expect(h.s.step).toBe("size");
      expect(h.s.error).toEqual({ key: "size_unknown" });
      expect(
        h.events.some((e) => e.type === "failed" && e.error.key === "size_saved_reload_failed"),
      ).toBe(false);
    });

    it("failure on a non-size step does not change the dialog", async () => {
      const h = harness();
      await toSize(h);
      h.s = { ...h.s, step: "ready", error: { key: "layout_stale" } };
      const before = h.s;
      h.reloadResult = () => Promise.resolve(false);
      await runReload(h.d);
      expect(h.s).toEqual(before);
    });
  });

  it("runClose reload: a rejecting onReload does not throw", async () => {
    const h = harness();
    h.reloadResult = () => Promise.reject(new Error("boom"));
    h.s = { ...h.s, sizeSaved: true };
    runClose(h.d);
    await flush();
    expect(h.reloads).toBe(1);
  });

  it("confirm: after a reload plan Close works and a retry is not blocked", async () => {
    const h = harness();
    await toSize(h);
    const p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: { ...saveRes, w: 4, h: 4, changed: true } });
    await p;
    expect(isBusy(h.s)).toBe(false);
    runClose(h.d, { reload: false });
    expect(h.s.open).toBe(false);
    expect(h.s.step).toBe("prompt");
    expect(h.reloads).toBe(1);
  });

  it("confirm failures: out_of_bounds keeps min; timeout and network read as size_unknown", async () => {
    const h = harness();
    await toSize(h);
    let p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: false, code: "layout_out_of_bounds", min: { w: 9, h: 7 } });
    await p;
    expect(h.s.error).toEqual({ key: "out_of_bounds", min: { w: 9, h: 7 } });
    p = runConfirm(h.d);
    h.save.list[1].resolve({ ok: false, code: "timeout" });
    await p;
    expect(h.s.error).toEqual({ key: "size_unknown" });
    p = runConfirm(h.d);
    h.save.list[2].resolve({ ok: false, code: "network" });
    await p;
    expect(h.s.error).toEqual({ key: "size_unknown" });
  });

  it("draw ok: generate with the size run id, aiDraft{replace:false} then drawOk; second draw replace:true with tried", async () => {
    const h = harness();
    await toReady(h);
    const p = runDraw(h.d);
    expect(h.gen.list[0].args.slice(0, 2)).toEqual(["r1", { runId: RUN, tried: [] }]);
    h.gen.list[0].resolve({ ok: true, value: genRes() });
    await p;
    expect(h.editorActions).toHaveLength(1);
    expect(h.editorActions[0]).toMatchObject({ type: "aiDraft", replace: false });
    expect(h.events.at(-1)).toMatchObject({ type: "drawOk" });
    expect(h.s.step).toBe("result");

    const q = runDraw(h.d);
    // Always the size run id, never the option's.
    expect(h.gen.list[1].args[1]).toEqual({ runId: RUN, tried: ["Phòng họp 12 chỗ"] });
    h.gen.list[1].resolve({ ok: true, value: genRes({}, 11) });
    await q;
    expect(h.editorActions[1]).toMatchObject({ type: "aiDraft", replace: true });
    expect(h.s.options).toHaveLength(2);
  });

  it("draw reads baseline and baseVersion after the await", async () => {
    const h = harness();
    await toReady(h);
    const p = runDraw(h.d);
    h.editor = { ...h.editor, baseVersion: 9 };
    h.gen.list[0].resolve({ ok: true, value: genRes() });
    await p;
    expect(h.editorActions).toEqual([]);
    expect(h.s.error).toEqual({ key: "layout_stale" });
  });

  it("editor read-only or saving at result: layout_stale, no aiDraft", async () => {
    for (const over of [{ readOnly: true }, { save: { status: "saving" as const } }]) {
      const h = harness();
      await toReady(h);
      const p = runDraw(h.d);
      h.editor = { ...h.editor, ...over };
      h.gen.list[0].resolve({ ok: true, value: genRes() });
      await p;
      expect(h.editorActions).toEqual([]);
      expect(h.s.error).toEqual({ key: "layout_stale" });
    }
  });

  it("seat list mismatch: seats_changed, no aiDraft; generate failure: failed, no editor action", async () => {
    const h = harness();
    await toReady(h);
    let p = runDraw(h.d);
    const res = genRes();
    res.layout.seats = [seatOf(S1, 2)];
    h.gen.list[0].resolve({ ok: true, value: res });
    await p;
    expect(h.editorActions).toEqual([]);
    expect(h.s.error?.key).toBe("seats_changed");
    p = runDraw(h.d);
    h.gen.list[1].resolve({ ok: false, code: "ai_quota" });
    await p;
    expect(h.editorActions).toEqual([]);
    expect(h.s.error).toEqual({ key: "quota" });
    expect(h.s.step).toBe("ready");
  });

  it("select applies the stored draft with no API call; ignored when busy, out of range or active", async () => {
    const h = harness();
    await toResult(h);
    const q = runDraw(h.d);
    h.gen.list[1].resolve({ ok: true, value: genRes({}, 11) });
    await q;
    const calls = h.gen.list.length;
    runSelect(h.d, 1);
    runSelect(h.d, 5);
    expect(h.editorActions).toHaveLength(2);
    runSelect(h.d, 0);
    expect(h.editorActions[2]).toEqual({
      type: "aiDraft",
      draft: h.s.options[0].draft,
      replace: true,
    });
    expect(h.s.active).toBe(0);
    expect(h.gen.list).toHaveLength(calls);
    const busy = runDraw(h.d);
    runSelect(h.d, 1);
    expect(h.s.active).toBe(0);
    expect(h.editorActions).toHaveLength(3);
    h.gen.list[2].resolve({ ok: false, code: "network" });
    await busy;
  });

  it("close aborts, bumps the token, dispatches close, then reloads when needed; reload:false skips", async () => {
    const h = harness();
    await toSize(h);
    let p = runConfirm(h.d);
    h.save.list[0].resolve({ ok: true, value: { ...saveRes, w: 14, h: 9, changed: true } });
    await p;
    expect(h.s.sizeSaved).toBe(true);
    runClose(h.d, { reload: false });
    expect(h.reloads).toBe(0);
    expect(h.s.open).toBe(false);

    const g = harness();
    await toSize(g);
    p = runConfirm(g.d);
    g.save.list[0].resolve({ ok: true, value: { ...saveRes, w: 14, h: 9, changed: true } });
    await p;
    const before = g.lock.token;
    runClose(g.d);
    expect(g.lock.token).toBe(before + 1);
    expect(g.events.at(-1)).toEqual({ type: "close" });
    expect(g.reloads).toBe(1);

    const r = harness();
    await toResult(r);
    runClose(r.d);
    expect(r.reloads).toBe(0);
  });
});

describe("ai-run after a floor plan hand-over (SIM-119.7c)", () => {
  it("draw after resume calls generate once with { runId, tried: [], imageVersion: 1 } and never suggestSize", async () => {
    const h = harness();
    h.s = initialAiDialog;
    h.d.dispatch({
      type: "resume",
      runId: RUN,
      imageVersion: 1,
      room: { w: 12, h: 8, minW: 3, minH: 4, layoutVersion: 3 },
    });
    const p = runDraw(h.d);
    expect(h.gen.list).toHaveLength(1);
    expect(h.gen.list[0].args[0]).toBe("r1");
    expect(h.gen.list[0].args[1]).toEqual({ runId: RUN, tried: [], imageVersion: 1 });
    h.gen.list[0].resolve({ ok: true, value: genRes() });
    await p;
    expect(h.size.list).toHaveLength(0);
    expect(h.s.step).toBe("result");
  });
});
