import type { AiGenerateResponse, AiSizeResponse, AiSizeSaveResponse } from "@/lib/layout-ai/api";
import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { ItemSpecLookup } from "@/lib/sprites/item-spec";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import { AI_TRIED_MAX } from "@/lib/validate/layout-ai-run";
import { draftFromAiResult, rebasedToSize, type AiDraftCounts } from "./ai-draft";
import type { Draft } from "./types";

/** Pure state of the "Generate with AI" dialog (SIM-119.5, LAY-08). The hook owns tokens, calls and the editor. */
export const AI_OPTION_CAP = 5;
export const AI_TEXT_MAX = 200;

/** Prompt that is filled in when the room has a floor plan image and the box is empty (LAY-08 phase 2). */
export const AI_IMAGE_PROMPT = "Lay out this room following the floor plan image.";

export type AiStep = "prompt" | "sizing" | "size" | "confirming" | "ready" | "drawing" | "result";

export const AI_ERROR_KEYS = [
  "prompt_invalid",
  "run_expired",
  "not_configured",
  "key_invalid",
  "invalid_model",
  "quota",
  "unavailable",
  "bad_output",
  "room_occupied",
  "run_in_progress",
  "rate_limited",
  "out_of_bounds",
  "layout_stale",
  "plan_image_changed",
  "image_unsupported",
  "size_unknown",
  "size_saved_reload_failed",
  "seats_changed",
  "draft_invalid",
  "invalid_request",
  "not_found",
  "network",
  "timeout",
  "server_unavailable",
  "access",
  "unknown",
] as const;
export type AiErrorKey = (typeof AI_ERROR_KEYS)[number];

/** What the API client reports for a failed call (`code` is an API error code or a client code). */
export type AiFailure = {
  code: string;
  reason?: string;
  runId?: string;
  /** The offending body field of a 400 `invalid_request` (floor plan create). */
  field?: string;
  min?: { w: number; h: number };
};

export type AiUiError = { key: AiErrorKey; reason?: string; min?: { w: number; h: number } };

export type AiResultNotes = AiDraftCounts & {
  dropped: number;
  /** Up to 5 plain-text refs of dropped items. */
  droppedRefs: string[];
  tooFewDesks: boolean;
  wallsMissing: boolean;
};

export type AiOption = {
  runId: string;
  summary: string;
  draft: Draft;
  notes: AiResultNotes;
  repairRounds: 0 | 1 | 2;
  degraded: AiGenerateResponse["degraded"];
};

export type AiDialogState = {
  open: boolean;
  step: AiStep;
  prompt: string;
  /** The room's floor plan image when the dialog opened (its version), else null. */
  image: { version: number } | null;
  /** The "Use the floor plan image" box (checked by default when there is an image). */
  useImage: boolean;
  /** The image version the size run was made with; Draw sends the same one. Null: no image. */
  imageVersion: number | null;
  /** The size run's id; reused by every Draw (the server keeps it for 24 h). */
  runId: string | null;
  suggestion: { reason: string; sizeReason: string; adjusted: boolean } | null;
  room: { w: number; h: number; minW: number; minH: number; layoutVersion: number } | null;
  size: { w: string; h: string };
  /** A size was saved to the room in this session. */
  sizeSaved: boolean;
  /** A generated draft was loaded into the editor since the size was last saved. */
  applied: boolean;
  options: AiOption[];
  active: number;
  /** Summaries of every option made, oldest first (survives the option cap). */
  tried: string[];
  error: AiUiError | null;
  /** Token of the running call, else null; results with another token are ignored. */
  token: number | null;
};

export const initialAiDialog: AiDialogState = {
  open: false,
  step: "prompt",
  prompt: "",
  image: null,
  useImage: false,
  imageVersion: null,
  runId: null,
  suggestion: null,
  room: null,
  size: { w: "", h: "" },
  sizeSaved: false,
  applied: false,
  options: [],
  active: 0,
  tried: [],
  error: null,
  token: null,
};

export type AiDialogAction =
  | { type: "open"; image?: { version: number } | null }
  | {
      type: "resume";
      runId: string;
      imageVersion: number;
      room: { w: number; h: number; minW: number; minH: number; layoutVersion: number };
    }
  | { type: "toggleImage" }
  | { type: "setImage"; image: { version: number } | null }
  | { type: "close" }
  | { type: "editPrompt"; text: string }
  | { type: "submitPrompt"; token: number }
  | { type: "sizeOk"; token: number; res: AiSizeResponse }
  | { type: "editSize"; field: "w" | "h"; text: string }
  | { type: "useMin" }
  | { type: "confirm"; token: number }
  | { type: "confirmOk"; token: number; res: AiSizeSaveResponse }
  | { type: "draw"; token: number }
  | { type: "drawOk"; token: number; option: AiOption }
  | { type: "failed"; token: number; error: AiUiError }
  | { type: "select"; index: number }
  | { type: "stop" }
  | { type: "changePrompt" };

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** Model text as plain text: controls and format characters become spaces, collapsed, NFC, cut to `max` code points. */
export function plainText(s: string, max: number = AI_TEXT_MAX): string {
  const t = s.replace(CONTROL, " ").replace(/\s+/g, " ").trim().normalize("NFC");
  return Array.from(t).slice(0, max).join("").trim();
}

/** Code points after NFC, as the server counts them. */
export const promptLength = (s: string): number => Array.from(s.normalize("NFC")).length;

export function promptOk(text: string): boolean {
  const n = promptLength(text.trim());
  return n >= 1 && n <= AI_PROMPT_MAX;
}

export const isBusy = (s: AiDialogState): boolean =>
  s.step === "sizing" || s.step === "confirming" || s.step === "drawing";

/** The editor's next `aiDraft` swaps the present (a draft of this session is already on the canvas). */
export const replaceNext = (s: AiDialogState): boolean => s.applied;

/** A saved size that no draft followed: the editor must resync with the room on close. */
export const needsReloadOnClose = (s: AiDialogState): boolean => s.sizeSaved && !s.applied;

/** Smallest allowed size: the room's saved-layout minimum, never below the frame minimum. */
export const sizeMinOf = (room: { minW: number; minH: number }): { w: number; h: number } => ({
  w: Math.max(room.minW, AI_MIN_GRID.w),
  h: Math.max(room.minH, AI_MIN_GRID.h),
});

export function sizeFieldError(
  text: string,
  min: number,
  max: number = LAYOUT_LIMITS.grid,
): "not_integer" | "below_min" | "above_max" | null {
  if (!/^\d{1,9}$/.test(text.trim())) return "not_integer";
  const n = Number(text.trim());
  if (n < min) return "below_min";
  if (n > max) return "above_max";
  return null;
}

function sizeValid(s: AiDialogState): boolean {
  if (!s.room) return false;
  const min = sizeMinOf(s.room);
  return sizeFieldError(s.size.w, min.w) === null && sizeFieldError(s.size.h, min.h) === null;
}

/** The last 5 distinct non-empty summaries, oldest first, each cut to 200 code points. */
export function triedForRequest(s: Pick<AiDialogState, "tried">): string[] {
  const out: string[] = [];
  for (let i = s.tried.length - 1; i >= 0 && out.length < AI_TRIED_MAX; i--) {
    const t = plainText(s.tried[i]);
    if (t !== "" && !out.includes(t)) out.push(t);
  }
  return out.reverse();
}

const ACCESS = [
  "unauthenticated",
  "signed_out",
  "forbidden",
  "org_required",
  "member_deactivated",
  "org_maintenance",
];
const SIMPLE: Record<string, AiErrorKey> = {
  ai_not_configured: "not_configured",
  ai_key_invalid: "key_invalid",
  ai_keyring_unavailable: "key_invalid",
  invalid_model: "invalid_model",
  ai_quota: "quota",
  ai_unavailable: "unavailable",
  ai_bad_output: "bad_output",
  room_occupied: "room_occupied",
  ai_run_in_progress: "run_in_progress",
  ai_rate_limited: "rate_limited",
  layout_stale: "layout_stale",
  plan_image_changed: "plan_image_changed",
  ai_image_unsupported: "image_unsupported",
  size_unknown: "size_unknown",
  invalid_request: "invalid_request",
  not_found: "not_found",
  network: "network",
  aborted: "network",
  timeout: "timeout",
  unavailable: "server_unavailable",
};

/** An API or client failure as dialog copy. `reason` is kept only for an invalid prompt (size phase). */
export function aiErrorFor(phase: "size" | "confirm" | "generate", f: AiFailure): AiUiError {
  if (f.code === "ai_prompt_invalid") {
    if (phase !== "size") return { key: "run_expired" };
    const reason = f.reason === undefined ? "" : plainText(f.reason);
    return reason === "" ? { key: "prompt_invalid" } : { key: "prompt_invalid", reason };
  }
  if (f.code === "layout_out_of_bounds") {
    return f.min ? { key: "out_of_bounds", min: { ...f.min } } : { key: "out_of_bounds" };
  }
  if (ACCESS.includes(f.code)) return { key: "access" };
  return { key: SIMPLE[f.code] ?? "unknown" };
}

/** Errors that a reload of the room fixes. */
export const reloadable = (key: AiErrorKey): boolean =>
  key === "layout_stale" ||
  key === "plan_image_changed" ||
  key === "size_unknown" ||
  key === "size_saved_reload_failed" ||
  key === "seats_changed" ||
  key === "room_occupied";

function withOption(s: AiDialogState, option: AiOption): AiDialogState {
  const options = [...s.options, option].slice(-AI_OPTION_CAP);
  return {
    ...s,
    step: "result",
    options,
    active: options.length - 1,
    tried: [...s.tried, option.summary],
    applied: true,
    error: null,
    token: null,
  };
}

function failedStep(s: AiDialogState, error: AiUiError): AiDialogState {
  const base = { ...s, error, token: null };
  if (s.step === "sizing") {
    return { ...base, step: "prompt", runId: null, suggestion: null, room: null };
  }
  if (s.step === "confirming") return { ...base, step: "size" };
  if (error.key === "run_expired" || error.key === "image_unsupported") {
    return { ...base, step: "prompt", runId: null, suggestion: null, room: null };
  }
  return { ...base, step: s.options.length > 0 ? "result" : "ready" };
}

export function aiDialogReducer(s: AiDialogState, a: AiDialogAction): AiDialogState {
  const busy = isBusy(s);
  switch (a.type) {
    case "open": {
      if (s.open) return s;
      const image = a.image ?? null;
      const prompt = image && s.prompt.trim() === "" ? AI_IMAGE_PROMPT : s.prompt;
      return { ...initialAiDialog, prompt, image, useImage: image !== null, open: true };
    }
    case "resume":
      // A floor plan suggest run made before the room existed (SIM-119.7c): continue at step 2, the size is saved.
      if (s.open) return s;
      return {
        ...initialAiDialog,
        open: true,
        step: "ready",
        prompt: AI_IMAGE_PROMPT,
        image: { version: a.imageVersion },
        useImage: true,
        imageVersion: a.imageVersion,
        runId: a.runId,
        room: { ...a.room },
      };
    case "toggleImage": {
      if (s.step !== "prompt" || !s.image) return s;
      const useImage = !s.useImage;
      const prompt = useImage && s.prompt.trim() === "" ? AI_IMAGE_PROMPT : s.prompt;
      return { ...s, useImage, prompt, error: null };
    }
    case "setImage": {
      if (!s.open || s.step !== "prompt") return s;
      const prompt = a.image && s.prompt.trim() === "" ? AI_IMAGE_PROMPT : s.prompt;
      return { ...s, image: a.image, useImage: a.image !== null, prompt, error: null };
    }
    case "close":
      return s.step === "confirming" ? s : { ...initialAiDialog, prompt: s.prompt };
    case "editPrompt":
      return s.step === "prompt" ? { ...s, prompt: a.text, error: null } : s;
    case "submitPrompt":
      if (busy || s.step !== "prompt" || !promptOk(s.prompt)) return s;
      const imageVersion = s.useImage && s.image ? s.image.version : null;
      return { ...s, step: "sizing", imageVersion, token: a.token, error: null };
    case "sizeOk": {
      if (s.step !== "sizing" || a.token !== s.token) return s;
      const { res } = a;
      return {
        ...s,
        step: "size",
        runId: res.runId,
        suggestion: {
          reason: plainText(res.reason),
          sizeReason: plainText(res.sizeReason),
          adjusted: res.adjusted,
        },
        room: {
          w: res.room.w,
          h: res.room.h,
          minW: res.room.minW,
          minH: res.room.minH,
          layoutVersion: res.room.layoutVersion,
        },
        size: { w: String(res.w), h: String(res.h) },
        error: null,
        token: null,
      };
    }
    case "editSize":
      return s.step === "size" ? { ...s, size: { ...s.size, [a.field]: a.text }, error: null } : s;
    case "useMin": {
      if (s.step !== "size" || !s.room) return s;
      const min = s.error?.min ?? sizeMinOf(s.room);
      return { ...s, size: { w: String(min.w), h: String(min.h) }, error: null };
    }
    case "confirm":
      if (busy || s.step !== "size" || !sizeValid(s)) return s;
      return { ...s, step: "confirming", token: a.token, error: null };
    case "confirmOk": {
      if (s.step !== "confirming" || a.token !== s.token || !s.room) return s;
      const { res } = a;
      const room = { ...s.room, w: res.w, h: res.h, layoutVersion: res.layoutVersion };
      const fresh = res.changed
        ? { sizeSaved: true, options: [], active: 0, tried: [], applied: false }
        : {};
      return { ...s, ...fresh, room, step: "ready", error: null, token: null };
    }
    case "draw":
      if (busy || (s.step !== "ready" && s.step !== "result") || s.runId === null) return s;
      return { ...s, step: "drawing", token: a.token, error: null };
    case "drawOk":
      return s.step === "drawing" && a.token === s.token ? withOption(s, a.option) : s;
    case "failed":
      // The reload after a saved size failed: replaces the interim size_unknown notice (SIM-208).
      if (
        a.error.key === "size_saved_reload_failed" &&
        s.step === "size" &&
        s.error?.key === "size_unknown"
      ) {
        return { ...s, error: a.error };
      }
      return busy && a.token === s.token ? failedStep(s, a.error) : s;
    case "select":
      if (busy || s.step !== "result" || !s.options[a.index]) return s;
      return { ...s, active: a.index, error: null };
    case "stop": {
      if (s.step === "sizing") return { ...s, step: "prompt", token: null, error: null };
      if (s.step === "drawing") {
        return { ...s, step: s.options.length > 0 ? "result" : "ready", token: null, error: null };
      }
      return s;
    }
    case "changePrompt":
      if (busy || !["size", "ready", "result"].includes(s.step)) return s;
      return {
        ...s,
        step: "prompt",
        runId: null,
        suggestion: null,
        room: null,
        options: [],
        active: 0,
        tried: [],
        error: null,
      };
  }
}

/** What the hook does after a size save (D116): rebase the editor, nothing, or reload the room. */
export type SizeSavedPlan =
  | { kind: "rebase"; draft: Draft; version: number }
  | { kind: "same" }
  | { kind: "reload" };

export function planSizeSaved(i: {
  res: AiSizeSaveResponse;
  baseline: Draft;
  specs: ItemSpecLookup;
}): SizeSavedPlan {
  if (!i.res.changed) return { kind: "same" };
  const draft = rebasedToSize(i.baseline, i.res.w, i.res.h, i.specs);
  return draft ? { kind: "rebase", draft, version: i.res.layoutVersion } : { kind: "reload" };
}

/** A generated result as an option, or why it cannot be loaded into this editor. */
export function planDraftApply(i: {
  res: AiGenerateResponse;
  baseline: Draft;
  baseVersion: number;
  seatSets: readonly SeatSetDto[];
  specs: ItemSpecLookup;
}): { ok: true; option: AiOption } | { ok: false; error: AiUiError } {
  const { res, baseline } = i;
  if (res.baseVersion !== i.baseVersion || res.grid.w !== baseline.w || res.grid.h !== baseline.h) {
    return { ok: false, error: { key: "layout_stale" } };
  }
  const built = draftFromAiResult(res.layout, baseline, i.seatSets, i.specs);
  if (!built.ok) {
    const key = built.reason === "stale" ? "layout_stale" : built.reason;
    return { ok: false, error: { key: key === "invalid" ? "draft_invalid" : key } };
  }
  const warns = res.layout.warnings;
  const dropped = warns.filter((w) => w.code === "dropped_item");
  const refs = dropped.map((w) => plainText(w.ref ?? "", 80)).filter((r) => r !== "");
  return {
    ok: true,
    option: {
      runId: res.runId,
      summary: plainText(res.layout.summary),
      draft: built.draft,
      notes: {
        ...built.counts,
        dropped: dropped.length,
        droppedRefs: refs.slice(0, 5),
        tooFewDesks: warns.some((w) => w.code === "too_few_desks"),
        wallsMissing: warns.some((w) => w.code === "walls_missing"),
      },
      repairRounds: res.repairRounds,
      degraded: res.degraded,
    },
  };
}

/** The editor opened from a new room's floor plan analysis (SIM-119.7c): the run to retry and whether a draft came. */
export type FromPlan = { runId: string | null; drafted: boolean };

/** Next `FromPlan` after the dialog state changed: drafted once an option exists; the run is dropped once it expired. */
export function fromPlanAfter(prev: FromPlan | null, s: AiDialogState): FromPlan | null {
  if (prev === null) return null;
  const runId = s.error?.key === "run_expired" ? null : prev.runId;
  const drafted = prev.drafted || s.options.length > 0;
  return runId === prev.runId && drafted === prev.drafted ? prev : { runId, drafted };
}

/** "Room created. The layout was not generated." shows while no draft came and the dialog is closed. */
export const showFromPlanNotice = (fp: FromPlan | null, s: AiDialogState): boolean =>
  fp !== null && !fp.drafted && !s.open;
