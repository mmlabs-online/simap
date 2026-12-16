import type { AiPlanSuggestResponse } from "@/lib/layout-ai/api";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import {
  AI_IMAGE_PROMPT,
  aiErrorFor,
  plainText,
  promptOk,
  sizeFieldError,
  type AiErrorKey,
  type AiFailure,
} from "@/lib/layout-editor/ai-dialog";
import { aiSettingWorking, type AiSettingState } from "@/lib/layout-editor/ai-gate";
import { validateRoomCreate } from "@/lib/validate/room";
import type { PlanImageMime } from "@/lib/validate/plan-image";

/** Pure state of the "New room from floor plan" dialog (SIM-119.7c, LAY-08 phase 3). Image bytes live outside, in a ref. */
export type PlanStep = "input" | "analysing" | "review" | "creating" | "done";

export type PlanErrorKey =
  | AiErrorKey
  | "image_invalid"
  | "image_too_large"
  | "analysis_expired"
  | "image_changed"
  | "code_taken"
  | "invalid_field";

export type PlanError = { key: PlanErrorKey; reason?: string; field?: string };

export type PlanImage = null | { status: "preparing" } | { status: "ready"; mime: PlanImageMime };

export type PlanForm = {
  code: string;
  name: string;
  floor: string;
  description: string;
  w: string;
  h: string;
};

export type PlanSuggestion = {
  runId: string;
  roomId: string;
  reason: string;
  sizeReason: string;
  adjusted: boolean;
};

export type PlanDialogState = {
  open: boolean;
  step: PlanStep;
  prompt: string;
  image: PlanImage;
  suggestion: PlanSuggestion | null;
  form: PlanForm;
  /** The normalised code the server said is taken; Create stays off until the code differs. */
  taken: string | null;
  error: PlanError | null;
  /** Token of the running prepare or analyse, else null; results with another token are ignored. */
  token: number | null;
  created: { code: string; runId: string } | null;
};

const emptyForm: PlanForm = { code: "", name: "", floor: "", description: "", w: "", h: "" };

export const initialPlanDialog: PlanDialogState = {
  open: false,
  step: "input",
  prompt: AI_IMAGE_PROMPT,
  image: null,
  suggestion: null,
  form: emptyForm,
  taken: null,
  error: null,
  token: null,
  created: null,
};

export type PlanDialogAction =
  | { type: "open" }
  | { type: "close" }
  | { type: "editPrompt"; text: string }
  | { type: "pickStart"; token: number }
  | { type: "pickOk"; token: number; mime: PlanImageMime }
  | { type: "pickFailed"; token: number; code: "image_invalid" | "image_too_large" }
  | { type: "analyse"; token: number }
  | { type: "suggestOk"; token: number; res: AiPlanSuggestResponse }
  | { type: "failed"; token: number; phase: "suggest" | "create"; failure: AiFailure }
  | { type: "stop" }
  | { type: "back" }
  | { type: "editForm"; field: keyof PlanForm; text: string }
  | { type: "create"; token: number }
  | { type: "created"; token: number; code: string; runId: string };

/** The code as the server stores it (ROO-01: trim, uppercase). */
export const normalCode = (code: string): string => code.trim().toUpperCase();

export type PlanFormErrors = {
  code: "empty" | "invalid" | "taken" | null;
  name: "empty" | "invalid" | null;
  floor: boolean;
  description: boolean;
  w: "not_integer" | "below_min" | "above_max" | null;
  h: "not_integer" | "below_min" | "above_max" | null;
};

/** What is wrong with the review form. The ROO-01 validators decide the text fields. */
export function planFormErrors(form: PlanForm, taken: string | null): PlanFormErrors {
  const ok = (v: Record<string, unknown>) => validateRoomCreate({ code: "X", name: "x", ...v }).ok;
  const code =
    form.code.trim() === ""
      ? "empty"
      : !ok({ code: form.code })
        ? "invalid"
        : taken !== null && normalCode(form.code) === taken
          ? "taken"
          : null;
  const name = form.name.trim() === "" ? "empty" : !ok({ name: form.name }) ? "invalid" : null;
  return {
    code,
    name,
    floor: !ok({ floor: form.floor }),
    description: !ok({ description: form.description }),
    w: sizeFieldError(form.w, AI_MIN_GRID.w),
    h: sizeFieldError(form.h, AI_MIN_GRID.h),
  };
}

export const hasFormErrors = (e: PlanFormErrors): boolean =>
  e.code !== null || e.name !== null || e.floor || e.description || e.w !== null || e.h !== null;

export const canAnalyse = (s: PlanDialogState): boolean =>
  s.step === "input" && s.image?.status === "ready" && promptOk(s.prompt);

export const canCreate = (s: PlanDialogState): boolean =>
  s.step === "review" && s.suggestion !== null && !hasFormErrors(planFormErrors(s.form, s.taken));

/** An API or client failure as dialog copy. Model text (`reason`) goes through `plainText` in `aiErrorFor`. */
export function planErrorFor(phase: "suggest" | "create", f: AiFailure): PlanError {
  if (f.code === "image_invalid" || f.code === "image_too_large") return { key: f.code };
  if (phase === "create") {
    if (f.code === "ai_run_invalid") return { key: "analysis_expired" };
    if (f.code === "plan_image_changed") return { key: "image_changed" };
    if (f.code === "room_code_taken") return { key: "code_taken" };
    if (f.code === "invalid_request") {
      return f.field === undefined
        ? { key: "invalid_field" }
        : { key: "invalid_field", field: f.field };
    }
  }
  const e = aiErrorFor("size", f);
  return e.reason === undefined ? { key: e.key } : { key: e.key, reason: e.reason };
}

/** Errors that send the Admin back to step 1 on a create: the analysis no longer fits. */
const BACK_TO_INPUT: readonly PlanErrorKey[] = [
  "analysis_expired",
  "image_changed",
  "image_invalid",
  "image_too_large",
];

export function planDialogReducer(s: PlanDialogState, a: PlanDialogAction): PlanDialogState {
  switch (a.type) {
    case "open":
      return s.open ? s : { ...initialPlanDialog, open: true };
    case "close":
      return s.step === "creating" ? s : initialPlanDialog;
    case "editPrompt":
      return s.step === "input" ? { ...s, prompt: a.text, error: null } : s;
    case "pickStart":
      if (s.step !== "input") return s;
      return { ...s, image: { status: "preparing" }, token: a.token, error: null };
    case "pickOk":
      if (s.step !== "input" || a.token !== s.token) return s;
      return { ...s, image: { status: "ready", mime: a.mime }, token: null, error: null };
    case "pickFailed":
      if (s.step !== "input" || a.token !== s.token) return s;
      return { ...s, image: null, token: null, error: { key: a.code } };
    case "analyse":
      if (!canAnalyse(s)) return s;
      return { ...s, step: "analysing", token: a.token, error: null };
    case "suggestOk": {
      if (s.step !== "analysing" || a.token !== s.token) return s;
      const { res } = a;
      return {
        ...s,
        step: "review",
        suggestion: {
          runId: res.runId,
          roomId: res.roomId,
          reason: plainText(res.reason),
          sizeReason: plainText(res.sizeReason),
          adjusted: res.adjusted,
        },
        form: { ...s.form, code: res.code, name: res.name, w: String(res.w), h: String(res.h) },
        taken: res.codeTaken ? normalCode(res.code) : null,
        error: null,
        token: null,
      };
    }
    case "failed": {
      const busy = a.phase === "suggest" ? s.step === "analysing" : s.step === "creating";
      if (!busy || a.token !== s.token) return s;
      const error = planErrorFor(a.phase, a.failure);
      const base = { ...s, error, token: null };
      if (a.phase === "suggest") {
        const cleared = error.key === "image_invalid" || error.key === "image_too_large";
        return { ...base, step: "input", image: cleared ? null : s.image };
      }
      if (BACK_TO_INPUT.includes(error.key)) {
        const cleared = error.key === "image_invalid" || error.key === "image_too_large";
        return {
          ...base,
          step: "input",
          suggestion: null,
          taken: null,
          image: cleared ? null : s.image,
        };
      }
      if (error.key === "code_taken")
        return { ...base, step: "review", taken: normalCode(s.form.code) };
      return { ...base, step: "review" };
    }
    case "stop":
      return s.step === "analysing" ? { ...s, step: "input", token: null, error: null } : s;
    case "back":
      if (s.step !== "review") return s;
      return { ...s, step: "input", suggestion: null, taken: null, error: null };
    case "editForm":
      if (s.step !== "review") return s;
      return {
        ...s,
        form: { ...s.form, [a.field]: a.field === "code" ? a.text.toUpperCase() : a.text },
        error: null,
      };
    case "create":
      if (!canCreate(s)) return s;
      return { ...s, step: "creating", token: a.token, error: null };
    case "created":
      if (s.step !== "creating" || a.token !== s.token) return s;
      return { ...s, step: "done", token: null, created: { code: a.code, runId: a.runId } };
  }
}

export type FromPlanRequest = {
  runId: string;
  roomId: string;
  code: string;
  name: string;
  floor?: string;
  description?: string;
  w: number;
  h: number;
  image: { type: PlanImageMime; data: string };
};

/** The `POST /api/rooms/from-plan` body from the review form: ROO-01 cleaned values, blank floor and description left out. */
export function buildFromPlanBody(
  s: PlanDialogState,
  image: { type: PlanImageMime; data: string },
): FromPlanRequest | null {
  if (!s.suggestion || !canCreate(s)) return null;
  const room = validateRoomCreate({
    code: s.form.code,
    name: s.form.name,
    floor: s.form.floor,
    description: s.form.description,
  });
  if (!room.ok) return null;
  const { code, name, floor, description } = room.value;
  return {
    runId: s.suggestion.runId,
    roomId: s.suggestion.roomId,
    code,
    name,
    ...(floor !== null ? { floor } : {}),
    ...(description !== null ? { description } : {}),
    w: Number(s.form.w.trim()),
    h: Number(s.form.h.trim()),
    image,
  };
}

/** The "New room from floor plan" button: Admin, wide screen (not before hydration) and a working AI setting. */
export function planEntryVisible(i: {
  canManage: boolean;
  isDesktop: boolean | null;
  setting: AiSettingState;
}): boolean {
  return i.canManage && i.isDesktop === true && aiSettingWorking(i.setting);
}
