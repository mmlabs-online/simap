import { describe, expect, it } from "vitest";
import type { AiGenerateResponse, AiSizeResponse } from "@/lib/layout-ai/api";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import { draftFromLayout } from "./draft";
import {
  AI_ERROR_KEYS,
  AI_IMAGE_PROMPT,
  AI_OPTION_CAP,
  aiDialogReducer,
  aiErrorFor,
  fromPlanAfter,
  initialAiDialog,
  isBusy,
  needsReloadOnClose,
  planDraftApply,
  planSizeSaved,
  plainText,
  promptLength,
  reloadable,
  replaceNext,
  showFromPlanNotice,
  sizeFieldError,
  triedForRequest,
  type AiDialogAction,
  type AiDialogState,
  type AiOption,
} from "./ai-dialog";

const RUN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const S1 = "11111111-1111-4111-8111-111111111111";
const run = (s: AiDialogState, ...a: AiDialogAction[]) => a.reduce(aiDialogReducer, s);

const sizeRes = (over: Partial<AiSizeResponse> = {}): AiSizeResponse => ({
  runId: RUN,
  w: 14,
  h: 9,
  adjusted: false,
  reason: "ok",
  sizeReason: "fits 12",
  room: { w: 12, h: 8, saved: true, minW: 6, minH: 5, layoutVersion: 7 },
  ...over,
});
const option = (summary: string): AiOption => ({
  runId: RUN,
  summary,
  draft: draftFromLayout({ w: 12, h: 8, floors: [], seats: [], fixtures: [] }, []),
  notes: {
    reused: 0,
    newSeats: 0,
    removed: 0,
    unplaced: 0,
    dropped: 0,
    droppedRefs: [],
    tooFewDesks: false,
    wallsMissing: false,
  },
  repairRounds: 0,
  degraded: null,
});

const opened = () => run(initialAiDialog, { type: "open" }, { type: "editPrompt", text: "a room" });
const sizing = () => run(opened(), { type: "submitPrompt", token: 1 });
const sized = () => run(sizing(), { type: "sizeOk", token: 1, res: sizeRes() });
const ready = (changed = true) =>
  run(
    sized(),
    { type: "confirm", token: 2 },
    { type: "confirmOk", token: 2, res: { w: 14, h: 9, layoutVersion: 8, changed } },
  );
const drawn = (s = ready(), token = 3, summary = "one") =>
  run(s, { type: "draw", token }, { type: "drawOk", token, option: option(summary) });

describe("dialog flow", () => {
  it("open → prompt → size → confirm → ready → draw → result", () => {
    let s = opened();
    expect(s).toMatchObject({ open: true, step: "prompt", prompt: "a room" });
    s = run(s, { type: "submitPrompt", token: 1 });
    expect(s).toMatchObject({ step: "sizing", token: 1 });
    s = run(s, { type: "sizeOk", token: 1, res: sizeRes() });
    expect(s).toMatchObject({
      step: "size",
      runId: RUN,
      token: null,
      size: { w: "14", h: "9" },
      suggestion: { reason: "ok", sizeReason: "fits 12", adjusted: false },
      room: { w: 12, h: 8, minW: 6, minH: 5, layoutVersion: 7 },
    });
    s = run(s, { type: "confirm", token: 2 });
    expect(s).toMatchObject({ step: "confirming", token: 2 });
    s = run(s, {
      type: "confirmOk",
      token: 2,
      res: { w: 14, h: 9, layoutVersion: 8, changed: true },
    });
    expect(s).toMatchObject({ step: "ready", sizeSaved: true, applied: false, token: null });
    expect(s.room).toMatchObject({ w: 14, h: 9, layoutVersion: 8 });
    s = run(s, { type: "draw", token: 3 }, { type: "drawOk", token: 3, option: option("one") });
    expect(s).toMatchObject({ step: "result", applied: true, active: 0, tried: ["one"] });
    expect(replaceNext(s)).toBe(true);
    expect(needsReloadOnClose(s)).toBe(false);
  });

  it("submitPrompt refuses an empty or over-long prompt; length counts code points after NFC", () => {
    const at = (text: string) =>
      run(opened(), { type: "editPrompt", text }, { type: "submitPrompt", token: 1 });
    expect(at("   ").step).toBe("prompt");
    expect(at("a".repeat(2001)).step).toBe("prompt");
    expect(at("a".repeat(2000)).step).toBe("sizing");
    const decomposed = "ê".repeat(2000);
    expect(promptLength(decomposed)).toBe(2000);
    expect(at(decomposed).step).toBe("sizing");
  });

  it("an invalid prompt ends in step prompt with the reason and no size, room or runId", () => {
    const s = run(sizing(), {
      type: "failed",
      token: 1,
      error: aiErrorFor("size", { code: "ai_prompt_invalid", reason: "not a room", runId: RUN }),
    });
    expect(s).toMatchObject({
      step: "prompt",
      error: { key: "prompt_invalid", reason: "not a room" },
      suggestion: null,
      room: null,
      runId: null,
      token: null,
    });
  });

  it("out_of_bounds with min goes back to size; useMin fills the inputs; confirm needs valid sizes", () => {
    const failed = run(
      sized(),
      { type: "confirm", token: 2 },
      {
        type: "failed",
        token: 2,
        error: aiErrorFor("confirm", { code: "layout_out_of_bounds", min: { w: 10, h: 7 } }),
      },
    );
    expect(failed).toMatchObject({
      step: "size",
      error: { key: "out_of_bounds", min: { w: 10, h: 7 } },
    });
    expect(run(failed, { type: "useMin" })).toMatchObject({
      size: { w: "10", h: "7" },
      error: null,
    });
    const bad = run(
      sized(),
      { type: "editSize", field: "w", text: "2" },
      { type: "confirm", token: 2 },
    );
    expect(bad.step).toBe("size");
    const nan = run(
      sized(),
      { type: "editSize", field: "h", text: "" },
      { type: "confirm", token: 2 },
    );
    expect(nan.step).toBe("size");
  });

  it("sizeFieldError", () => {
    expect(sizeFieldError("", 3)).toBe("not_integer");
    expect(sizeFieldError("1.5", 3)).toBe("not_integer");
    expect(sizeFieldError("-4", 3)).toBe("not_integer");
    expect(sizeFieldError("2", 3)).toBe("below_min");
    expect(sizeFieldError("65", 3)).toBe("above_max");
    expect(sizeFieldError(" 64 ", 3)).toBeNull();
    expect(sizeFieldError("3", 3)).toBeNull();
  });

  it("confirm uses the larger of the room minimum and the frame minimum", () => {
    const tiny = run(
      sizing(),
      {
        type: "sizeOk",
        token: 1,
        res: sizeRes({ w: 3, h: 4, room: { ...sizeRes().room, minW: 1, minH: 1 } }),
      },
      { type: "editSize", field: "h", text: "3" },
      { type: "confirm", token: 2 },
    );
    expect(tiny.step).toBe("size");
    const fine = run(
      tiny,
      { type: "editSize", field: "h", text: "4" },
      { type: "confirm", token: 2 },
    );
    expect(fine.step).toBe("confirming");
  });

  it("confirmOk changed:true clears options and applied; changed:false keeps them", () => {
    const withOption = drawn();
    const back = run(withOption, { type: "changePrompt" });
    expect(back.options).toEqual([]);
    const again = run(
      withOption,
      { type: "draw", token: 4 },
      { type: "failed", token: 4, error: { key: "unavailable" } },
    );
    expect(again).toMatchObject({ step: "result", options: [expect.anything()] });
    // a second confirm on the same run is not offered from result, so exercise the reducer directly
    const confirming = { ...withOption, step: "confirming" as const, token: 9 };
    const same = aiDialogReducer(confirming, {
      type: "confirmOk",
      token: 9,
      res: { w: 14, h: 9, layoutVersion: 8, changed: false },
    });
    expect(same).toMatchObject({ step: "ready", applied: true, options: [expect.anything()] });
    const changed = aiDialogReducer(confirming, {
      type: "confirmOk",
      token: 9,
      res: { w: 15, h: 9, layoutVersion: 9, changed: true },
    });
    expect(changed).toMatchObject({ step: "ready", applied: false, options: [], tried: [] });
    expect(needsReloadOnClose(changed)).toBe(true);
  });
});

describe("draw failures and busy", () => {
  it("run_expired goes back to prompt, clears runId, keeps options", () => {
    const s = run(
      drawn(),
      { type: "draw", token: 4 },
      { type: "failed", token: 4, error: aiErrorFor("generate", { code: "ai_prompt_invalid" }) },
    );
    expect(s).toMatchObject({ step: "prompt", runId: null, error: { key: "run_expired" } });
    expect(s.options).toHaveLength(1);
  });

  it("failed(size_saved_reload_failed) replaces size_unknown only in step size", () => {
    const err = { key: "size_saved_reload_failed" } as const;
    const a = { type: "failed", token: 1, error: err } as const;
    const size = { ...initialAiDialog, open: true, step: "size", token: null } as AiDialogState;
    const withUnknown = { ...size, error: { key: "size_unknown" } } as AiDialogState;
    expect(aiDialogReducer(withUnknown, a).error).toEqual(err);
    expect(aiDialogReducer(size, a)).toBe(size);
    const other = { ...size, error: { key: "layout_stale" } } as AiDialogState;
    expect(aiDialogReducer(other, a)).toBe(other);
    for (const step of ["prompt", "ready"] as const) {
      const s = { ...withUnknown, step } as AiDialogState;
      expect(aiDialogReducer(s, a)).toBe(s);
    }
    expect(reloadable("size_saved_reload_failed")).toBe(true);
  });

  it("layout_stale / seats_changed / draft_invalid return to result with options, else ready; all reloadable except draft_invalid", () => {
    for (const key of ["layout_stale", "seats_changed", "draft_invalid"] as const) {
      const a = run(
        drawn(),
        { type: "draw", token: 4 },
        { type: "failed", token: 4, error: { key } },
      );
      expect(a.step).toBe("result");
      const b = run(
        ready(),
        { type: "draw", token: 4 },
        { type: "failed", token: 4, error: { key } },
      );
      expect(b.step).toBe("ready");
      expect(reloadable(key)).toBe(key !== "draft_invalid");
    }
  });

  it("busy blocks every start event, select, edits and changePrompt", () => {
    for (const s of [
      sizing(),
      run(sized(), { type: "confirm", token: 2 }),
      run(ready(), { type: "draw", token: 3 }),
    ]) {
      expect(isBusy(s)).toBe(true);
      const events: AiDialogAction[] = [
        { type: "submitPrompt", token: 9 },
        { type: "confirm", token: 9 },
        { type: "draw", token: 9 },
        { type: "select", index: 0 },
        { type: "editSize", field: "w", text: "5" },
        { type: "editPrompt", text: "x" },
        { type: "changePrompt" },
        { type: "useMin" },
      ];
      for (const e of events) expect(aiDialogReducer(s, e)).toBe(s);
    }
  });

  it("stop: sizing → prompt, drawing → result or ready; a late response is ignored; confirming ignores stop and close", () => {
    const s1 = run(sizing(), { type: "stop" });
    expect(s1).toMatchObject({ step: "prompt", token: null });
    expect(run(s1, { type: "sizeOk", token: 1, res: sizeRes() })).toBe(s1);

    const d1 = run(ready(), { type: "draw", token: 3 }, { type: "stop" });
    expect(d1.step).toBe("ready");
    expect(run(d1, { type: "drawOk", token: 3, option: option("late") })).toBe(d1);
    const d2 = run(drawn(), { type: "draw", token: 4 }, { type: "stop" });
    expect(d2.step).toBe("result");
    expect(run(d2, { type: "failed", token: 4, error: { key: "unknown" } })).toBe(d2);

    const c = run(sized(), { type: "confirm", token: 2 });
    expect(run(c, { type: "stop" })).toBe(c);
    expect(run(c, { type: "close" })).toBe(c);
  });

  it("a response with an old token after close and reopen changes nothing", () => {
    const s = run(sizing(), { type: "stop" }, { type: "close" }, { type: "open" });
    const next = run(s, { type: "submitPrompt", token: 2 });
    expect(run(next, { type: "sizeOk", token: 1, res: sizeRes() })).toBe(next);
    expect(run(next, { type: "failed", token: 1, error: { key: "unknown" } })).toBe(next);
  });
});

describe("options and close", () => {
  it("keeps 5 options (oldest dropped), active = newest, tried keeps every summary", () => {
    let s = ready();
    for (let n = 1; n <= 6; n++) s = drawn(s, 10 + n, `plan ${n}`);
    expect(s.options.map((o) => o.summary)).toEqual([
      "plan 2",
      "plan 3",
      "plan 4",
      "plan 5",
      "plan 6",
    ]);
    expect(s.options).toHaveLength(AI_OPTION_CAP);
    expect(s.active).toBe(4);
    expect(s.tried).toHaveLength(6);
  });

  it("triedForRequest: last 5 distinct non-empty, each at most 200 code points", () => {
    const tried = ["a", "", "b", "a", "c", "d", "e", "f", "x".repeat(300)];
    const out = triedForRequest({ tried });
    expect(out).toHaveLength(5);
    expect(out).toEqual(["c", "d", "e", "f", "x".repeat(200)]);
    expect(triedForRequest({ tried: ["a", "b", "a"] })).toEqual(["b", "a"]);
  });

  it("select sets active without a call; out of range is ignored", () => {
    const s = drawn(drawn(), 5, "two");
    expect(run(s, { type: "select", index: 0 })).toMatchObject({
      active: 0,
      step: "result",
      token: null,
    });
    expect(run(s, { type: "select", index: 7 })).toBe(s);
    expect(run(s, { type: "select", index: -1 })).toBe(s);
  });

  it("changePrompt clears runId, options and tried but keeps applied and sizeSaved", () => {
    const s = run(drawn(), { type: "changePrompt" });
    expect(s).toMatchObject({
      step: "prompt",
      runId: null,
      options: [],
      tried: [],
      applied: true,
      sizeSaved: true,
    });
  });

  it("close resets everything but the prompt; needsReloadOnClose = sizeSaved && !applied", () => {
    expect(needsReloadOnClose(ready())).toBe(true);
    expect(needsReloadOnClose(drawn())).toBe(false);
    expect(needsReloadOnClose(ready(false))).toBe(false);
    const closed = run(drawn(), { type: "close" });
    expect(closed).toEqual({ ...initialAiDialog, prompt: "a room" });
    expect(run(closed, { type: "open" })).toMatchObject({
      open: true,
      prompt: "a room",
      options: [],
    });
  });
});

describe("aiErrorFor", () => {
  it("maps every code per phase; unknown codes map to unknown", () => {
    const key = (phase: "size" | "confirm" | "generate", code: string) =>
      aiErrorFor(phase, { code }).key;
    const table: Record<string, string> = {
      ai_not_configured: "not_configured",
      ai_key_invalid: "key_invalid",
      invalid_model: "invalid_model",
      ai_quota: "quota",
      ai_unavailable: "unavailable",
      ai_bad_output: "bad_output",
      room_occupied: "room_occupied",
      ai_run_in_progress: "run_in_progress",
      ai_rate_limited: "rate_limited",
      layout_out_of_bounds: "out_of_bounds",
      layout_stale: "layout_stale",
      size_unknown: "size_unknown",
      invalid_request: "invalid_request",
      not_found: "not_found",
      network: "network",
      timeout: "timeout",
      unavailable: "server_unavailable",
      unauthenticated: "access",
      signed_out: "access",
      forbidden: "access",
      org_required: "access",
      member_deactivated: "access",
      org_maintenance: "access",
      internal: "unknown",
      bad_response: "unknown",
      "who knows": "unknown",
    };
    for (const phase of ["size", "confirm", "generate"] as const) {
      for (const [code, want] of Object.entries(table)) expect(key(phase, code), code).toBe(want);
    }
    for (const k of Object.values(table)) expect(AI_ERROR_KEYS).toContain(k);
  });

  it("ai_prompt_invalid: reason kept (cleaned) only in the size phase; elsewhere run_expired", () => {
    expect(aiErrorFor("size", { code: "ai_prompt_invalid", reason: "no\u0007 poem " })).toEqual({
      key: "prompt_invalid",
      reason: "no poem",
    });
    expect(aiErrorFor("size", { code: "ai_prompt_invalid" })).toEqual({ key: "prompt_invalid" });
    expect(aiErrorFor("generate", { code: "ai_prompt_invalid", reason: "x" })).toEqual({
      key: "run_expired",
    });
    expect(aiErrorFor("confirm", { code: "ai_prompt_invalid" })).toEqual({ key: "run_expired" });
  });

  it("out_of_bounds keeps min only when present", () => {
    expect(aiErrorFor("confirm", { code: "layout_out_of_bounds" })).toEqual({
      key: "out_of_bounds",
    });
  });
});

describe("plainText", () => {
  it("strips C0/C1 controls, collapses whitespace, keeps markup text and diacritics, cuts at 200 code points", () => {
    expect(plainText("a\u0000b\u0085c\n\td")).toBe("a b c d");
    expect(plainText("<script>alert(1)</script>")).toBe("<script>alert(1)</script>");
    expect(plainText("Phòng họp Việt Nam")).toBe("Phòng họp Việt Nam");
    expect(plainText("\u200bx\u202ey")).toBe("x y");
    expect(Array.from(plainText("ệ".repeat(300)))).toHaveLength(200);
    expect(plainText("ab", 1)).toBe("a");
  });
});

describe("planSizeSaved", () => {
  const baseline = draftFromLayout({ w: 12, h: 8, floors: [], seats: [], fixtures: [] }, []);
  it("rebase / same / reload", () => {
    const p = planSizeSaved({
      res: { w: 14, h: 9, layoutVersion: 8, changed: true },
      baseline,
      specs: registrySpecs,
    });
    expect(p.kind).toBe("rebase");
    if (p.kind === "rebase") expect(p).toMatchObject({ version: 8, draft: { w: 14, h: 9 } });
    expect(
      planSizeSaved({
        res: { w: 12, h: 8, layoutVersion: 7, changed: false },
        baseline,
        specs: registrySpecs,
      }),
    ).toEqual({ kind: "same" });
    const tall: RoomLayout = {
      w: 12,
      h: 8,
      floors: [],
      seats: [{ id: S1, code: "A", sprite: "desk.single", x: 2, y: 2, rotation: 0 }],
      fixtures: [],
    };
    expect(
      planSizeSaved({
        res: { w: 3, h: 8, layoutVersion: 8, changed: true },
        baseline: draftFromLayout(tall, []),
        specs: registrySpecs,
      }),
    ).toEqual({ kind: "reload" });
  });
});

describe("planDraftApply", () => {
  const baseline = draftFromLayout(
    {
      w: 12,
      h: 8,
      floors: [],
      seats: [{ id: S1, code: "A-01", sprite: "desk.single", x: 2, y: 2, rotation: 0 }],
      fixtures: [],
    },
    [],
  );
  const res = (
    over: Partial<AiGenerateResponse> = {},
    layout: Partial<AiGenerateResponse["layout"]> = {},
  ): AiGenerateResponse => ({
    runId: RUN,
    baseVersion: 7,
    grid: { w: 12, h: 8 },
    repairRounds: 1,
    degraded: "deadline",
    layout: {
      w: 12,
      h: 8,
      floors: [],
      fixtures: [],
      seats: [
        { seatId: S1, code: "A-01", setId: null, sprite: "desk.single", x: 2, y: 2, rotation: 0 },
      ],
      removedSeatIds: [],
      unplacedSeatIds: [],
      warnings: [],
      summary: "Open plan\u0007",
      ...layout,
    },
    ...over,
  });
  const apply = (
    r: AiGenerateResponse,
    over: { baseVersion?: number; baseline?: typeof baseline } = {},
  ) =>
    planDraftApply({
      res: r,
      baseline,
      baseVersion: 7,
      seatSets: [],
      specs: registrySpecs,
      ...over,
    });

  it("a different version or grid is layout_stale", () => {
    expect(apply(res({ baseVersion: 6 }))).toEqual({ ok: false, error: { key: "layout_stale" } });
    expect(apply(res({ grid: { w: 13, h: 8 } }))).toEqual({
      ok: false,
      error: { key: "layout_stale" },
    });
    expect(apply(res(), { baseVersion: 8 })).toEqual({ ok: false, error: { key: "layout_stale" } });
  });

  it("builder failures map to seats_changed and draft_invalid", () => {
    expect(apply(res({}, { seats: [] }))).toEqual({ ok: false, error: { key: "seats_changed" } });
    const onTop = {
      seatId: null,
      code: null,
      setId: "nope",
      sprite: "desk.single",
      x: 6,
      y: 2,
      rotation: 0 as const,
    };
    const bad = res({}, { seats: [...res().layout.seats, onTop] });
    expect(apply(bad)).toEqual({ ok: false, error: { key: "draft_invalid" } });
  });

  it("ok: option with plain summary and notes; no_door and unreachable_seat are left out", () => {
    const warnings = [
      { code: "dropped_item" as const, ref: "plant\u0001-1" },
      { code: "dropped_item" as const, ref: "lamp" },
      { code: "no_door" as const },
      { code: "unreachable_seat" as const, ref: "g1:0" },
      { code: "too_few_desks" as const },
      { code: "walls_missing" as const },
    ];
    const r = apply(res({}, { warnings }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.option).toMatchObject({
      runId: RUN,
      summary: "Open plan",
      repairRounds: 1,
      degraded: "deadline",
      notes: {
        reused: 1,
        newSeats: 0,
        removed: 0,
        unplaced: 0,
        dropped: 2,
        droppedRefs: ["plant -1", "lamp"],
        tooFewDesks: true,
        wallsMissing: true,
      },
    });
  });

  it("lists at most 5 dropped refs but counts them all", () => {
    const warnings = Array.from({ length: 8 }, (_, n) => ({
      code: "dropped_item" as const,
      ref: `i${n}`,
    }));
    const r = apply(res({}, { warnings }));
    expect(r.ok && r.option.notes).toMatchObject({
      dropped: 8,
      droppedRefs: ["i0", "i1", "i2", "i3", "i4"],
    });
  });
});

describe("floor plan image option (SIM-119.6e)", () => {
  const img = { version: 4 };
  const open = (image: { version: number } | null, prompt = "") =>
    aiDialogReducer({ ...initialAiDialog, prompt }, { type: "open", image });

  it("open stores the image, checks the box and prefills only an empty prompt", () => {
    const s = open(img);
    expect(s).toMatchObject({ image: img, useImage: true, prompt: AI_IMAGE_PROMPT });
    expect(open(img, "my text").prompt).toBe("my text");
    expect(open(null)).toMatchObject({ image: null, useImage: false, prompt: "" });
  });

  it("toggleImage prefills an empty prompt, never overwrites text, and is ignored outside the prompt step", () => {
    let s = run(open(img), { type: "editPrompt", text: "" }, { type: "toggleImage" });
    expect(s.useImage).toBe(false);
    s = run(s, { type: "toggleImage" });
    expect(s).toMatchObject({ useImage: true, prompt: AI_IMAGE_PROMPT });
    s = run(
      s,
      { type: "editPrompt", text: "typed" },
      { type: "toggleImage" },
      { type: "toggleImage" },
    );
    expect(s).toMatchObject({ useImage: true, prompt: "typed" });
    const sizing = run(s, { type: "submitPrompt", token: 1 });
    expect(aiDialogReducer(sizing, { type: "toggleImage" })).toBe(sizing);
    const none = open(null);
    expect(aiDialogReducer(none, { type: "toggleImage" })).toBe(none);
  });

  it("setImage shows a new image, prefills only an empty prompt, and is ignored outside the prompt step", () => {
    const none = open(null);
    expect(aiDialogReducer(none, { type: "setImage", image: img })).toMatchObject({
      image: img,
      useImage: true,
      prompt: AI_IMAGE_PROMPT,
    });
    const typed = open(null, "typed");
    expect(aiDialogReducer(typed, { type: "setImage", image: img }).prompt).toBe("typed");
    const sizing = run(open(img), { type: "submitPrompt", token: 1 });
    expect(aiDialogReducer(sizing, { type: "setImage", image: { version: 9 } })).toBe(sizing);
    expect(aiDialogReducer(initialAiDialog, { type: "setImage", image: img })).toBe(
      initialAiDialog,
    );
  });

  it("submitPrompt snapshots imageVersion (checked) or null (unchecked, no image)", () => {
    expect(run(open(img), { type: "submitPrompt", token: 1 }).imageVersion).toBe(4);
    expect(
      run(open(img), { type: "toggleImage" }, { type: "submitPrompt", token: 1 }).imageVersion,
    ).toBeNull();
    expect(run(open(null, "x"), { type: "submitPrompt", token: 1 }).imageVersion).toBeNull();
  });

  it("maps plan_image_changed and ai_image_unsupported in every phase; only the first is reloadable", () => {
    for (const phase of ["size", "confirm", "generate"] as const) {
      expect(aiErrorFor(phase, { code: "plan_image_changed" })).toEqual({
        key: "plan_image_changed",
      });
      expect(aiErrorFor(phase, { code: "ai_image_unsupported" })).toEqual({
        key: "image_unsupported",
      });
    }
    expect(reloadable("plan_image_changed")).toBe(true);
    expect(reloadable("image_unsupported")).toBe(false);
  });

  it("image_unsupported during generate returns to the prompt step and keeps the checkbox", () => {
    let s = run(
      open(img),
      { type: "submitPrompt", token: 1 },
      { type: "sizeOk", token: 1, res: sizeRes() },
    );
    s = run(
      s,
      { type: "confirm", token: 2 },
      { type: "confirmOk", token: 2, res: { w: 14, h: 9, layoutVersion: 8, changed: false } },
    );
    s = run(
      s,
      { type: "draw", token: 3 },
      { type: "failed", token: 3, error: { key: "image_unsupported" } },
    );
    expect(s).toMatchObject({
      step: "prompt",
      runId: null,
      useImage: true,
      error: { key: "image_unsupported" },
    });
  });

  it("close resets the image fields and keeps the prompt", () => {
    const s = run(open(img), { type: "close" });
    expect(s).toMatchObject({ open: false, image: null, useImage: false, prompt: AI_IMAGE_PROMPT });
  });
});

describe("resume from a floor plan analysis (SIM-119.7c)", () => {
  const room = { w: 12, h: 8, minW: 3, minH: 4, layoutVersion: 1 };
  const resume: AiDialogAction = { type: "resume", runId: RUN, imageVersion: 1, room };
  const resumed = () => run(initialAiDialog, resume);

  it("opens at ready with runId, image, useImage, imageVersion, room and the default prompt", () => {
    const s = resumed();
    expect(s).toMatchObject({
      open: true,
      step: "ready",
      runId: RUN,
      image: { version: 1 },
      useImage: true,
      imageVersion: 1,
      room,
      prompt: AI_IMAGE_PROMPT,
      applied: false,
    });
  });
  it("is ignored while the dialog is open", () => {
    const open = run(initialAiDialog, { type: "open" });
    expect(aiDialogReducer(open, resume)).toBe(open);
  });
  it("draw is allowed from the resumed state", () => {
    const s = run(resumed(), { type: "draw", token: 1 });
    expect(s.step).toBe("drawing");
    expect(run(s, { type: "drawOk", token: 1, option: option("one") }).step).toBe("result");
  });
  it("changePrompt goes to the prompt step with the image checked", () => {
    const s = run(resumed(), { type: "changePrompt" });
    expect(s).toMatchObject({ step: "prompt", runId: null, image: { version: 1 }, useImage: true });
  });
  it("fromPlanAfter: drafted once options exist; runId cleared on run_expired", () => {
    const fp = { runId: RUN, drafted: false };
    expect(fromPlanAfter(null, resumed())).toBeNull();
    expect(fromPlanAfter(fp, resumed())).toEqual(fp);
    expect(fromPlanAfter(fp, drawn(resumed()))).toEqual({ runId: RUN, drafted: true });
    const expired = run(
      resumed(),
      { type: "draw", token: 1 },
      { type: "failed", token: 1, error: { key: "run_expired" } },
    );
    expect(fromPlanAfter(fp, expired)).toEqual({ runId: null, drafted: false });
  });
  it("showFromPlanNotice only when not drafted and the dialog is closed", () => {
    const fp = { runId: RUN, drafted: false };
    expect(showFromPlanNotice(fp, initialAiDialog)).toBe(true);
    expect(showFromPlanNotice(fp, resumed())).toBe(false);
    expect(showFromPlanNotice({ ...fp, drafted: true }, initialAiDialog)).toBe(false);
    expect(showFromPlanNotice(null, initialAiDialog)).toBe(false);
  });
});
