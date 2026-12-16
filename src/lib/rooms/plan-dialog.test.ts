import { describe, expect, it } from "vitest";
import type { AiPlanSuggestResponse } from "@/lib/layout-ai/api";
import { AI_IMAGE_PROMPT, type AiFailure } from "@/lib/layout-editor/ai-dialog";
import type { AiSettingState } from "@/lib/layout-editor/ai-gate";
import {
  buildFromPlanBody,
  canAnalyse,
  canCreate,
  initialPlanDialog,
  planDialogReducer,
  planEntryVisible,
  planErrorFor,
  planFormErrors,
  type PlanDialogAction,
  type PlanDialogState,
} from "./plan-dialog";

const RUN = "11111111-1111-4111-8111-111111111111";
const ROOM = "22222222-2222-4222-8222-222222222222";
const run = (s: PlanDialogState, ...a: PlanDialogAction[]) => a.reduce(planDialogReducer, s);

const res = (over: Partial<AiPlanSuggestResponse> = {}): AiPlanSuggestResponse => ({
  runId: RUN,
  roomId: ROOM,
  imageSha256: "a".repeat(64),
  code: "C302",
  name: "Meeting room",
  codeTaken: false,
  w: 12,
  h: 8,
  adjusted: false,
  reason: "A room",
  sizeReason: "Fits 12",
  ...over,
});

const opened = () => run(initialPlanDialog, { type: "open" });
const picked = () =>
  run(opened(), { type: "pickStart", token: 1 }, { type: "pickOk", token: 1, mime: "image/png" });
const analysing = () => run(picked(), { type: "analyse", token: 2 });
const reviewing = (over: Partial<AiPlanSuggestResponse> = {}) =>
  run(analysing(), { type: "suggestOk", token: 2, res: res(over) });
const creating = () => run(reviewing(), { type: "create", token: 3 });
const fail = (code: string, extra: Partial<AiFailure> = {}): AiFailure => ({ code, ...extra });

describe("plan dialog reducer", () => {
  it("initial state: step input, prompt = AI_IMAGE_PROMPT, no image", () => {
    const s = opened();
    expect(s).toMatchObject({ open: true, step: "input", prompt: AI_IMAGE_PROMPT, image: null });
    expect(canAnalyse(s)).toBe(false);
  });

  it("image prepare: preparing, ready; failed sets the error; a stale prepare token is ignored", () => {
    const p = run(opened(), { type: "pickStart", token: 1 });
    expect(p.image).toEqual({ status: "preparing" });
    expect(run(p, { type: "pickOk", token: 9, mime: "image/png" })).toBe(p);
    expect(run(p, { type: "pickOk", token: 1, mime: "image/jpeg" }).image).toEqual({
      status: "ready",
      mime: "image/jpeg",
    });
    expect(run(p, { type: "pickFailed", token: 1, code: "image_too_large" })).toMatchObject({
      image: null,
      error: { key: "image_too_large" },
    });
    expect(run(p, { type: "pickFailed", token: 9, code: "image_invalid" })).toBe(p);
  });

  it("canAnalyse needs a ready image and promptOk (empty, whitespace, 2,001 code points refused)", () => {
    expect(canAnalyse(picked())).toBe(true);
    expect(canAnalyse(run(picked(), { type: "editPrompt", text: "" }))).toBe(false);
    expect(canAnalyse(run(picked(), { type: "editPrompt", text: "   " }))).toBe(false);
    expect(canAnalyse(run(picked(), { type: "editPrompt", text: "x".repeat(2000) }))).toBe(true);
    expect(canAnalyse(run(picked(), { type: "editPrompt", text: "x".repeat(2001) }))).toBe(false);
    expect(canAnalyse(run(opened(), { type: "pickStart", token: 1 }))).toBe(false);
    expect(run(opened(), { type: "analyse", token: 1 }).step).toBe("input");
  });

  it("suggestOk prefills code/name/w/h, floor and description empty; codeTaken sets taken", () => {
    const s = reviewing();
    expect(s.step).toBe("review");
    expect(s.form).toEqual({
      code: "C302",
      name: "Meeting room",
      floor: "",
      description: "",
      w: "12",
      h: "8",
    });
    expect(s.suggestion).toMatchObject({ runId: RUN, roomId: ROOM, reason: "A room" });
    expect(s.taken).toBeNull();
    expect(canCreate(s)).toBe(true);
    const t = reviewing({ codeTaken: true });
    expect(t.taken).toBe("C302");
    expect(canCreate(t)).toBe(false);
  });

  it("suggestOk strips control characters from the model's reasons", () => {
    const s = reviewing({ reason: "a\u0000b\n\nc", sizeReason: "  x  " });
    expect(s.suggestion).toMatchObject({ reason: "a b c", sizeReason: "x" });
  });

  it("suggestOk with an empty code or name keeps Create disabled", () => {
    expect(canCreate(reviewing({ code: "" }))).toBe(false);
    expect(canCreate(reviewing({ name: "" }))).toBe(false);
    expect(planFormErrors(reviewing({ code: "" }).form, null).code).toBe("empty");
    expect(planFormErrors(reviewing({ name: "" }).form, null).name).toBe("empty");
  });

  it('a taken code blocks create until the trimmed uppercased code differs ("a1 " vs "A1")', () => {
    const t = reviewing({ code: "A1", codeTaken: true });
    expect(planFormErrors(t.form, t.taken).code).toBe("taken");
    const same = run(t, { type: "editForm", field: "code", text: "a1 " });
    expect(same.form.code).toBe("A1 ");
    expect(canCreate(same)).toBe(false);
    const other = run(t, { type: "editForm", field: "code", text: "a2" });
    expect(other.form.code).toBe("A2");
    expect(canCreate(other)).toBe(true);
  });

  it("size bounds: below min, above max and non-integers are refused; 3x4 and 64x64 are fine", () => {
    const form = reviewing().form;
    const e = (w: string, h: string) => planFormErrors({ ...form, w, h }, null);
    expect(e("2", "4").w).toBe("below_min");
    expect(e("3", "3").h).toBe("below_min");
    expect(e("65", "4").w).toBe("above_max");
    expect(e("3.5", "4").w).toBe("not_integer");
    expect(e("abc", "4").w).toBe("not_integer");
    expect(e("3", "4")).toMatchObject({ w: null, h: null });
    expect(e("64", "64")).toMatchObject({ w: null, h: null });
  });

  it("floor and description over their limits refuse Create", () => {
    const form = reviewing().form;
    expect(planFormErrors({ ...form, floor: "x".repeat(41) }, null).floor).toBe(true);
    expect(planFormErrors({ ...form, description: "x".repeat(501) }, null).description).toBe(true);
  });

  it("stop while analysing returns to input; a late suggestOk is ignored", () => {
    const s = run(analysing(), { type: "stop" });
    expect(s.step).toBe("input");
    expect(s.image?.status).toBe("ready");
    expect(run(s, { type: "suggestOk", token: 2, res: res() })).toBe(s);
    expect(run(s, { type: "failed", token: 2, phase: "suggest", failure: fail("network") })).toBe(
      s,
    );
  });

  it("a stale token is ignored on suggestOk and on create results", () => {
    const a = analysing();
    expect(run(a, { type: "suggestOk", token: 99, res: res() })).toBe(a);
    const c = creating();
    expect(run(c, { type: "created", token: 99, code: "X", runId: RUN })).toBe(c);
    expect(run(c, { type: "failed", token: 99, phase: "create", failure: fail("network") })).toBe(
      c,
    );
  });

  it("close resets from every step except creating; close is ignored while creating", () => {
    for (const s of [opened(), picked(), analysing(), reviewing()]) {
      expect(run(s, { type: "close" })).toBe(initialPlanDialog);
    }
    const c = creating();
    expect(run(c, { type: "close" })).toBe(c);
    expect(run(c, { type: "created", token: 3, code: "C302", runId: RUN })).toMatchObject({
      step: "done",
      created: { code: "C302", runId: RUN },
    });
  });

  it("back from review returns to input and keeps image, prompt, floor and description", () => {
    const r = run(reviewing(), { type: "editForm", field: "floor", text: "3" });
    const b = run(r, { type: "back" });
    expect(b).toMatchObject({ step: "input", suggestion: null, form: { floor: "3" } });
    expect(b.image?.status).toBe("ready");
    expect(b.prompt).toBe(AI_IMAGE_PROMPT);
    const again = run(
      b,
      { type: "analyse", token: 4 },
      { type: "suggestOk", token: 4, res: res({ code: "Z9" }) },
    );
    expect(again.form).toMatchObject({ code: "Z9", floor: "3" });
  });
});

describe("planErrorFor", () => {
  it("suggest and create codes map to keys", () => {
    const k = (phase: "suggest" | "create", code: string, extra: Partial<AiFailure> = {}) =>
      planErrorFor(phase, fail(code, extra));
    expect(k("suggest", "image_invalid")).toEqual({ key: "image_invalid" });
    expect(k("create", "image_too_large")).toEqual({ key: "image_too_large" });
    expect(k("suggest", "ai_prompt_invalid", { reason: "not a plan" })).toEqual({
      key: "prompt_invalid",
      reason: "not a plan",
    });
    expect(k("suggest", "ai_image_unsupported")).toEqual({ key: "image_unsupported" });
    expect(k("suggest", "ai_not_configured")).toEqual({ key: "not_configured" });
    expect(k("suggest", "ai_rate_limited")).toEqual({ key: "rate_limited" });
    expect(k("suggest", "invalid_request")).toEqual({ key: "invalid_request" });
    expect(k("create", "ai_run_invalid")).toEqual({ key: "analysis_expired" });
    expect(k("create", "plan_image_changed")).toEqual({ key: "image_changed" });
    expect(k("create", "room_code_taken")).toEqual({ key: "code_taken" });
    expect(k("create", "invalid_request", { field: "code" })).toEqual({
      key: "invalid_field",
      field: "code",
    });
    expect(k("create", "forbidden")).toEqual({ key: "access" });
    expect(k("create", "unauthenticated")).toEqual({ key: "access" });
    expect(k("suggest", "aborted")).toEqual({ key: "network" });
    expect(k("create", "timeout")).toEqual({ key: "timeout" });
    expect(k("create", "unavailable")).toEqual({ key: "server_unavailable" });
    expect(k("create", "something_else")).toEqual({ key: "unknown" });
  });
});

describe("failure transitions", () => {
  const afterSuggest = (failure: AiFailure) =>
    run(analysing(), { type: "failed", token: 2, phase: "suggest", failure });
  const afterCreate = (failure: AiFailure) =>
    run(creating(), { type: "failed", token: 3, phase: "create", failure });

  it("suggest failures go back to input and keep the input", () => {
    const p = afterSuggest(fail("ai_prompt_invalid", { reason: "nope" }));
    expect(p).toMatchObject({ step: "input", error: { key: "prompt_invalid", reason: "nope" } });
    expect(p.image?.status).toBe("ready");
    expect(afterSuggest(fail("ai_image_unsupported")).error?.key).toBe("image_unsupported");
    expect(afterSuggest(fail("ai_rate_limited"))).toMatchObject({
      step: "input",
      prompt: AI_IMAGE_PROMPT,
    });
    expect(afterSuggest(fail("network")).image?.status).toBe("ready");
  });

  it("a server image_invalid on suggest clears the image", () => {
    expect(afterSuggest(fail("image_invalid"))).toMatchObject({
      step: "input",
      image: null,
      error: { key: "image_invalid" },
    });
  });

  it("ai_run_invalid on create goes back to input and keeps image, prompt, floor and description", () => {
    const base = run(reviewing(), { type: "editForm", field: "description", text: "d" });
    const s = run(
      base,
      { type: "create", token: 3 },
      { type: "failed", token: 3, phase: "create", failure: fail("ai_run_invalid") },
    );
    expect(s).toMatchObject({
      step: "input",
      suggestion: null,
      error: { key: "analysis_expired" },
      form: { description: "d" },
      prompt: AI_IMAGE_PROMPT,
    });
    expect(s.image?.status).toBe("ready");
  });

  it("plan_image_changed on create goes back to input", () => {
    expect(afterCreate(fail("plan_image_changed"))).toMatchObject({
      step: "input",
      error: { key: "image_changed" },
    });
  });

  it("room_code_taken on create stays in review and marks the code taken", () => {
    const s = afterCreate(fail("room_code_taken"));
    expect(s).toMatchObject({ step: "review", taken: "C302", error: { key: "code_taken" } });
    expect(canCreate(s)).toBe(false);
  });

  it("invalid_request with a field stays in review", () => {
    expect(afterCreate(fail("invalid_request", { field: "name" }))).toMatchObject({
      step: "review",
      error: { key: "invalid_field", field: "name" },
    });
  });

  it("a network failure on create stays in review and Create can be retried", () => {
    const s = afterCreate(fail("network"));
    expect(s).toMatchObject({ step: "review", error: { key: "network" } });
    expect(canCreate(s)).toBe(true);
  });

  it("a server image_too_large on create clears the image and goes back to input", () => {
    expect(afterCreate(fail("image_too_large"))).toMatchObject({ step: "input", image: null });
  });
});

describe("buildFromPlanBody", () => {
  const image = { type: "image/png" as const, data: "QUJD" };

  it("has exact keys, cleaned code and name, numeric w and h, and omits blank floor and description", () => {
    const s = run(reviewing({ code: "c302", name: "  Meeting  " }), {
      type: "editForm",
      field: "floor",
      text: "  ",
    });
    const body = buildFromPlanBody(s, image);
    expect(body).toEqual({
      runId: RUN,
      roomId: ROOM,
      code: "C302",
      name: "Meeting",
      w: 12,
      h: 8,
      image,
    });
    expect(Object.keys(body!).sort()).toEqual(
      ["code", "h", "image", "name", "roomId", "runId", "w"].sort(),
    );
  });

  it("includes floor and description when filled", () => {
    const s = run(
      reviewing(),
      { type: "editForm", field: "floor", text: " 3 " },
      { type: "editForm", field: "description", text: "Big" },
    );
    expect(buildFromPlanBody(s, image)).toMatchObject({ floor: "3", description: "Big" });
  });

  it("is null when Create is not allowed", () => {
    expect(buildFromPlanBody(reviewing({ codeTaken: true }), image)).toBeNull();
    expect(buildFromPlanBody(analysing(), image)).toBeNull();
  });
});

describe("planEntryVisible", () => {
  const view = (over = {}): AiSettingState =>
    ({
      status: "ready",
      view: {
        provider: "gemini",
        model: "m",
        configured: true,
        last4: "1",
        needs_reentry: false,
        ...over,
      },
    }) as AiSettingState;
  const settings: [string, AiSettingState, boolean][] = [
    ["loading", { status: "loading" }, false],
    ["error", { status: "error" }, false],
    ["off", view({ configured: false }), false],
    ["needs_reentry", view({ needs_reentry: true }), false],
    ["ready", view(), true],
  ];
  it("needs an Admin, a desktop viewport and a working setting", () => {
    for (const canManage of [false, true]) {
      for (const isDesktop of [null, false, true]) {
        for (const [, setting, working] of settings) {
          expect(planEntryVisible({ canManage, isDesktop, setting })).toBe(
            canManage && isDesktop === true && working,
          );
        }
      }
    }
  });
});
