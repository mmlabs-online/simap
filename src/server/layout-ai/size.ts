import "server-only";
import { aiFailureStatus, type AiFailureCode } from "@/lib/ai/failure";
import type { AiSizeResponse } from "@/lib/layout-ai/api";
import { buildBrief } from "@/lib/layout-ai/brief";
import type { CatalogBrief, SizeSuggestion } from "@/lib/layout-ai/types";
import { AI_MIN_GRID, fitSuggestedSize } from "@/lib/layout-ai/size-fit";
import { parseNewRoomSuggestion, parseSizeSuggestion } from "@/lib/validate/layout-ai";
import {
  createLayoutAi,
  SIZE_TIMEOUT_MS,
  type AiImageInput,
  type LayoutAi,
} from "@/server/ai/layout-ai";
import { createAiProvider } from "@/server/ai/provider";
import { readAiCredential, type AiCredential } from "@/server/ai/settings";
import type { TxPool } from "@/server/db/tx";
import type { OrgScope } from "@/server/http/org-scope";
import { loadPlanImageForAi } from "@/server/layout/plan-image";
import { loadAiRoomContext } from "./context";
import { acquireLease, releaseLease } from "./lease";
import { recordRun, type AiRunImage, type AiRunInput } from "./runs";

type Pool = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type SizeRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | {
      ok: false;
      status: 409;
      code: "ai_not_configured" | "room_occupied" | "ai_run_in_progress" | "plan_image_changed";
    }
  | { ok: false; status: 422; code: "ai_prompt_invalid"; reason: string; runId: string }
  | { ok: false; status: 422 | 502; code: AiFailureCode };
export type SizeResult = { ok: true; value: AiSizeResponse } | SizeRefusal;

export type SizeDeps = {
  readCredential?: typeof readAiCredential;
  layoutAi?: (cred: AiCredential) => Pick<LayoutAi, "suggestSize">;
};

/** The plan image of a run: bytes and pixel size for the model, sha256 and size for the run row. */
export type SizeStepImage = AiImageInput & AiRunImage;
/** The cleaned code and name and the fitted size of a new-room suggestion (LAY-08 phase 3). */
export type NewRoomSuggestion = {
  code: string;
  name: string;
  w: number;
  h: number;
  adjusted: boolean;
};
export type SizeStepInput = {
  roomId: string;
  prompt: string;
  brief: CatalogBrief;
} & (
  | { roomCode: string; image: SizeStepImage | null; newRoom?: undefined }
  | { roomCode: null; image: SizeStepImage; newRoom: true }
);
export type SizeStepResult =
  | {
      ok: true;
      runId: string;
      suggestion: Extract<SizeSuggestion, { valid: true }>;
      /** Only for `newRoom` input. */
      newRoom?: NewRoomSuggestion;
    }
  | { ok: false; status: 409; code: "ai_run_in_progress" }
  | { ok: false; status: 422; code: "ai_prompt_invalid"; reason: string; runId: string }
  | { ok: false; status: 422 | 502; code: AiFailureCode };

/**
 * Steps 0 and 1 without room context (the seam SIM-119.7 reuses for a new room): lease on `input.roomId`, the provider
 * call with the image, parse, one recorded run (with the image's sha256, width and height, never its bytes), lease
 * release. It reads no room, seats or layout and does not fit the size. From the lease on the only statuses are 409
 * `ai_run_in_progress`, 422 and 502 (R7).
 */
export async function runSizeStep(
  pool: Pool,
  scope: OrgScope,
  actor: { sub: string },
  ai: { credential: AiCredential; layoutAi: Pick<LayoutAi, "suggestSize"> },
  input: SizeStepInput,
  signal: AbortSignal | undefined,
): Promise<SizeStepResult> {
  const { credential, layoutAi } = ai;
  const { roomId, prompt, brief, image, newRoom } = input;
  const leaseId = await acquireLease(pool, scope, roomId, actor.sub);
  if (!leaseId) return { ok: false, status: 409, code: "ai_run_in_progress" };
  try {
    const base = {
      roomId,
      roomCode: input.roomCode,
      actorSub: actor.sub,
      step: "size" as const,
      prompt,
      provider: credential.provider,
      model: credential.model,
      image: image && { sha256: image.sha256, width: image.width, height: image.height },
    };
    const record = (
      r: Pick<AiRunInput, "outcome" | "reason" | "summary" | "reasonIsCode">,
      suggest: { code: string; name: string; w: number; h: number } | null = null,
    ) => recordRun(pool, scope, { ...base, ...r, ...(newRoom && { newRoom: { suggest } }) });

    const res = await layoutAi.suggestSize(
      { prompt, brief, ...(image && { image }), ...(newRoom && { newRoom: true }) },
      { signal, timeoutMs: SIZE_TIMEOUT_MS },
    );
    if (!res.ok) {
      const reason = signal?.aborted ? "client_aborted" : res.code;
      await record({ outcome: "provider_error", reason, summary: null, reasonIsCode: true });
      return { ok: false, status: aiFailureStatus(res.code), code: res.code };
    }
    const parsedNew = newRoom ? parseNewRoomSuggestion(res.value) : null;
    const parsed = parsedNew ?? parseSizeSuggestion(res.value);
    if (!parsed.ok) {
      await record({
        outcome: "bad_output",
        reason: `field:${parsed.field}`,
        summary: null,
        reasonIsCode: true,
      });
      return { ok: false, status: 502, code: "ai_bad_output" };
    }
    const s = parsed.value;
    if (!s.valid) {
      const reason = s.reason === "" ? "no reason given" : s.reason;
      const runId = await record({ outcome: "prompt_invalid", reason, summary: null });
      return { ok: false, status: 422, code: "ai_prompt_invalid", reason, runId };
    }
    const summary = s.sizeReason === "" ? null : s.sizeReason;
    if (parsedNew?.ok) {
      const { code, name } = parsedNew.names;
      const fit = fitSuggestedSize(s, AI_MIN_GRID);
      const suggest = { code, name, w: fit.w, h: fit.h };
      const runId = await record({ outcome: "ok", reason: null, summary }, suggest);
      return {
        ok: true,
        runId,
        suggestion: s,
        newRoom: { ...suggest, adjusted: fit.adjusted },
      };
    }
    const runId = await record({ outcome: "ok", reason: null, summary });
    return { ok: true, runId, suggestion: s };
  } finally {
    await releaseLease(pool, scope, roomId, leaseId);
  }
}

/**
 * LAY-08 steps 0 and 1 (D113-D115). Order: credential, room context (404, occupied), the plan image when a version
 * is asked for (409 `plan_image_changed`), then `runSizeStep` (lease, provider call, one recorded run). Nothing is
 * written before the lease; no transaction or client is held across the provider call.
 */
export async function suggestRoomSize(
  pool: Pool,
  scope: OrgScope,
  actor: { sub: string },
  roomId: string,
  req: { prompt: string; imageVersion: number | null },
  signal: AbortSignal | undefined,
  deps: SizeDeps = {},
): Promise<SizeResult> {
  const cred = await (deps.readCredential ?? readAiCredential)(pool, scope);
  if (cred.status !== "ok") return { ok: false, status: 409, code: "ai_not_configured" };
  const { credential } = cred;

  const ctx = await loadAiRoomContext(pool, scope, actor.sub, roomId);
  if (!ctx) return { ok: false, status: 404, code: "not_found" };
  if (ctx.occupied) return { ok: false, status: 409, code: "room_occupied" };
  let image: SizeStepImage | null = null;
  if (req.imageVersion !== null) {
    const img = await loadPlanImageForAi(pool, scope, roomId, req.imageVersion);
    if (!img) return { ok: false, status: 409, code: "plan_image_changed" };
    image = img;
  }
  const brief = buildBrief({ items: ctx.items, seatSets: ctx.seatSets });
  const layoutAi = deps.layoutAi
    ? deps.layoutAi(credential)
    : createLayoutAi(createAiProvider(credential), credential.model);

  const r = await runSizeStep(
    pool,
    scope,
    actor,
    { credential, layoutAi },
    { roomId, roomCode: ctx.room.code, prompt: req.prompt, brief, image },
    signal,
  );
  if (!r.ok) return r;
  const fit = fitSuggestedSize(r.suggestion, ctx.min);
  return {
    ok: true,
    value: {
      runId: r.runId,
      w: fit.w,
      h: fit.h,
      adjusted: fit.adjusted,
      reason: r.suggestion.reason,
      sizeReason: r.suggestion.sizeReason,
      room: {
        w: ctx.room.w,
        h: ctx.room.h,
        saved: ctx.room.saved,
        minW: ctx.min.w,
        minH: ctx.min.h,
        layoutVersion: ctx.room.layoutVersion,
      },
    },
  };
}
