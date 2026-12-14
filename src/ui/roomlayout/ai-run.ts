import {
  aiErrorFor,
  isBusy,
  needsReloadOnClose,
  planDraftApply,
  planSizeSaved,
  replaceNext,
  sizeFieldError,
  sizeMinOf,
  triedForRequest,
  type AiDialogAction,
  type AiDialogState,
} from "@/lib/layout-editor/ai-dialog";
import type { EditorAction, EditorState } from "@/lib/layout-editor/editor-state";
import type { LayoutAiApi } from "./layout-ai-api";

/** Mutable guard shared by every call of one dialog: one call at a time, and a token that retires old calls. */
export type AiRunLock = { inFlight: boolean; token: number; abort: AbortController | null };

/** Reloads the room; resolves false when it could not be refreshed. */
export type ReloadRoom = () => Promise<boolean>;

export type AiRunDeps = {
  roomId: string;
  api: LayoutAiApi;
  lock: AiRunLock;
  getDialog: () => AiDialogState;
  getEditor: () => EditorState;
  dispatch: (e: AiDialogAction) => void;
  dispatchEditor: (a: EditorAction) => void;
  onReload: ReloadRoom;
};

export const newAiRunLock = (): AiRunLock => ({ inFlight: false, token: 0, abort: null });

/** Takes the lock before any await (double-click guard). Null when a call is already running. */
function begin(d: AiRunDeps): { token: number; signal: AbortSignal } | null {
  if (d.lock.inFlight) return null;
  const abort = new AbortController();
  d.lock.inFlight = true;
  d.lock.abort = abort;
  d.lock.token += 1;
  return { token: d.lock.token, signal: abort.signal };
}

/** Releases the lock unless a stop or close already retired this call (a newer call may hold it). */
function settle(d: AiRunDeps, token: number): void {
  if (token !== d.lock.token) return;
  d.lock.inFlight = false;
  d.lock.abort = null;
}

export async function runSubmitPrompt(d: AiRunDeps): Promise<void> {
  const s = d.getDialog();
  if (isBusy(s) || s.step !== "prompt") return;
  const call = begin(d);
  if (!call) return;
  const { token, signal } = call;
  try {
    d.dispatch({ type: "submitPrompt", token });
    const r = await d.api.suggestSize(
      d.roomId,
      s.prompt,
      signal,
      s.useImage && s.image ? s.image.version : null,
    );
    if (token !== d.lock.token) return;
    if (r.ok) d.dispatch({ type: "sizeOk", token, res: r.value });
    else d.dispatch({ type: "failed", token, error: aiErrorFor("size", r) });
  } finally {
    settle(d, token);
  }
}

export async function runConfirm(d: AiRunDeps): Promise<void> {
  const s = d.getDialog();
  if (isBusy(s) || s.step !== "size" || !s.room) return;
  const min = sizeMinOf(s.room);
  if (sizeFieldError(s.size.w, min.w) !== null || sizeFieldError(s.size.h, min.h) !== null) return;
  const call = begin(d);
  if (!call) return;
  const { token } = call;
  try {
    d.dispatch({ type: "confirm", token });
    // No signal: the write is never aborted, so a stop cannot leave an unknown outcome.
    const r = await d.api.saveSize(d.roomId, {
      w: Number(s.size.w.trim()),
      h: Number(s.size.h.trim()),
      baseVersion: d.getEditor().baseVersion,
    });
    if (token !== d.lock.token) return;
    if (!r.ok) {
      // The size may already be saved when the answer never came back.
      const error =
        r.code === "timeout" || r.code === "network"
          ? aiErrorFor("confirm", { code: "size_unknown" })
          : aiErrorFor("confirm", r);
      d.dispatch({ type: "failed", token, error });
      return;
    }
    const e = d.getEditor();
    const plan = planSizeSaved({ res: r.value, baseline: e.baseline, specs: e.specs });
    if (plan.kind === "reload") {
      // Leave "confirming" first: a failed reload may not remount the editor (BUG-028).
      d.dispatch({ type: "failed", token, error: aiErrorFor("confirm", { code: "size_unknown" }) });
      settle(d, token);
      let ok = true;
      try {
        ok = await d.onReload();
      } catch {
        ok = false;
      }
      // The reducer ignores this when the user closed, edited or moved on meanwhile.
      if (!ok && token === d.lock.token) {
        d.dispatch({ type: "failed", token, error: { key: "size_saved_reload_failed" } });
      }
      return;
    }
    if (plan.kind === "rebase") {
      d.dispatchEditor({ type: "aiResized", draft: plan.draft, version: plan.version });
    }
    d.dispatch({ type: "confirmOk", token, res: r.value });
  } finally {
    settle(d, token);
  }
}

export async function runDraw(d: AiRunDeps): Promise<void> {
  const s = d.getDialog();
  if (isBusy(s) || (s.step !== "ready" && s.step !== "result") || s.runId === null) return;
  const call = begin(d);
  if (!call) return;
  const { token, signal } = call;
  try {
    d.dispatch({ type: "draw", token });
    // The size run's id, never an option's: the server accepts only an ok size run.
    const r = await d.api.generate(
      d.roomId,
      {
        runId: s.runId,
        tried: triedForRequest(s),
        ...(s.imageVersion !== null ? { imageVersion: s.imageVersion } : {}),
      },
      signal,
    );
    if (token !== d.lock.token) return;
    if (!r.ok) {
      d.dispatch({ type: "failed", token, error: aiErrorFor("generate", r) });
      return;
    }
    const e = d.getEditor();
    if (e.readOnly || e.save.status === "saving") {
      d.dispatch({ type: "failed", token, error: { key: "layout_stale" } });
      return;
    }
    const plan = planDraftApply({
      res: r.value,
      baseline: e.baseline,
      baseVersion: e.baseVersion,
      seatSets: e.seatSets,
      specs: e.specs,
    });
    if (!plan.ok) {
      d.dispatch({ type: "failed", token, error: plan.error });
      return;
    }
    d.dispatchEditor({
      type: "aiDraft",
      draft: plan.option.draft,
      replace: replaceNext(d.getDialog()),
    });
    d.dispatch({ type: "drawOk", token, option: plan.option });
  } finally {
    settle(d, token);
  }
}

export function runSelect(d: AiRunDeps, index: number): void {
  const s = d.getDialog();
  const option = s.options[index];
  if (isBusy(s) || s.step !== "result" || !option || index === s.active) return;
  d.dispatchEditor({ type: "aiDraft", draft: option.draft, replace: true });
  d.dispatch({ type: "select", index });
}

/** Retires the running call (abort, new token, free lock). Never during `confirming`. */
function retire(d: AiRunDeps): void {
  d.lock.abort?.abort();
  d.lock.abort = null;
  d.lock.token += 1;
  d.lock.inFlight = false;
}

export function runStop(d: AiRunDeps): void {
  if (d.getDialog().step === "confirming") return;
  retire(d);
  d.dispatch({ type: "stop" });
}

export function runClose(d: AiRunDeps, opts: { reload?: boolean } = {}): void {
  const s = d.getDialog();
  if (s.step === "confirming") return;
  const reload = (opts.reload ?? true) && needsReloadOnClose(s);
  retire(d);
  d.dispatch({ type: "close" });
  if (reload) void Promise.resolve(d.onReload()).catch(() => {});
}

/** The dialog's manual "Reload room": a failure ends as size_saved_reload_failed, like the automatic one. */
export async function runReload(d: AiRunDeps): Promise<void> {
  const token = d.lock.token;
  let ok = true;
  try {
    ok = await d.onReload();
  } catch {
    ok = false;
  }
  // The reducer ignores this unless the dialog is still in step "size" with size_unknown.
  if (!ok && token === d.lock.token) {
    d.dispatch({ type: "failed", token, error: { key: "size_saved_reload_failed" } });
  }
}
