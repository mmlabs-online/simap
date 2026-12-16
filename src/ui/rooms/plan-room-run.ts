import { bytesToBase64 } from "@/lib/base64";
import {
  buildFromPlanBody,
  canAnalyse,
  type PlanDialogAction,
  type PlanDialogState,
} from "@/lib/rooms/plan-dialog";
import type { PlanImageMime } from "@/lib/validate/plan-image";
import type { PreparedPlanImage } from "../plan-image/prepare";
import type { PlanRoomApi } from "./plan-room-api";

/** The prepared image in memory only (OQ-240): sent with the suggest request and again with the create request. */
export type PlanBytes = { bytes: Uint8Array; mime: PlanImageMime; data: string | null };
export type PlanBytesHolder = { current: PlanBytes | null };

export type PlanRunLock = {
  /** Bumped by every pick, analyse, create and close; a result with an older token is dropped. */
  token: number;
  inFlight: boolean;
  abort: AbortController | null;
};

export const newPlanRunLock = (): PlanRunLock => ({ token: 0, inFlight: false, abort: null });

export type PlanRunDeps = {
  api: Pick<PlanRoomApi, "suggest" | "create">;
  prepare: (file: Blob) => Promise<PreparedPlanImage>;
  lock: PlanRunLock;
  holder: PlanBytesHolder;
  getState: () => PlanDialogState;
  dispatch: (a: PlanDialogAction) => void;
};

/** Base64 of the held bytes, computed once per picked image so both calls send identical data. */
function imageOf(h: PlanBytesHolder): { type: PlanImageMime; data: string } | null {
  const b = h.current;
  if (!b) return null;
  b.data ??= bytesToBase64(b.bytes);
  return { type: b.mime, data: b.data };
}

/** Prepares the picked file (downscale, re-encode) and keeps the bytes in memory. */
export async function runPick(d: PlanRunDeps, file: Blob): Promise<void> {
  if (d.getState().step !== "input" || d.lock.inFlight) return;
  const token = ++d.lock.token;
  d.holder.current = null;
  d.dispatch({ type: "pickStart", token });
  const r = await d.prepare(file);
  if (token !== d.lock.token) return;
  if (!r.ok) return d.dispatch({ type: "pickFailed", token, code: r.code });
  d.holder.current = { bytes: r.bytes, mime: r.mime, data: null };
  d.dispatch({ type: "pickOk", token, mime: r.mime });
}

export async function runAnalyse(d: PlanRunDeps): Promise<void> {
  const s = d.getState();
  if (d.lock.inFlight || !canAnalyse(s)) return;
  const image = imageOf(d.holder);
  if (!image) return;
  const token = ++d.lock.token;
  const abort = new AbortController();
  d.lock.inFlight = true;
  d.lock.abort = abort;
  d.dispatch({ type: "analyse", token });
  try {
    const r = await d.api.suggest(s.prompt, image, abort.signal);
    if (token !== d.lock.token) return;
    if (r.ok) d.dispatch({ type: "suggestOk", token, res: r.value });
    else d.dispatch({ type: "failed", token, phase: "suggest", failure: r });
  } finally {
    d.lock.inFlight = false;
    d.lock.abort = null;
  }
}

/** Stop waiting for the analysis: aborts the call and drops a late answer. */
export function runStop(d: PlanRunDeps): void {
  if (d.getState().step !== "analysing") return;
  d.lock.token++;
  d.lock.abort?.abort();
  d.dispatch({ type: "stop" });
}

/** One create per click: the lock holds until the call settles. A retry reuses the same ids and bytes. */
export async function runCreate(d: PlanRunDeps): Promise<void> {
  if (d.lock.inFlight) return;
  const image = imageOf(d.holder);
  const body = image ? buildFromPlanBody(d.getState(), image) : null;
  if (!body) return;
  const token = ++d.lock.token;
  d.lock.inFlight = true;
  d.dispatch({ type: "create", token });
  try {
    const r = await d.api.create(body);
    if (token !== d.lock.token) return;
    if (r.ok) d.dispatch({ type: "created", token, code: r.value.code, runId: body.runId });
    else d.dispatch({ type: "failed", token, phase: "create", failure: r });
  } finally {
    d.lock.inFlight = false;
  }
}

/** Close or cancel: nothing is created. Returns false (and does nothing) while the room is being created. */
export function runClose(d: PlanRunDeps): boolean {
  if (d.getState().step === "creating") return false;
  d.lock.token++;
  d.lock.abort?.abort();
  d.holder.current = null;
  d.dispatch({ type: "close" });
  return true;
}
