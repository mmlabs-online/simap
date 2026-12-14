import "server-only";
import { aiFailureStatus, type AiFailureCode } from "@/lib/ai/failure";
import type { AiGenerateResponse } from "@/lib/layout-ai/api";
import { buildCompileContext } from "@/lib/layout-ai/compile";
import { roomFrame } from "@/lib/layout-ai/frame";
import { finishRepair, repairStep, startRepair, type RepairState } from "@/lib/layout-ai/repair";
import { minimumDeskCount } from "@/lib/layout-ai/seat-map";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import type { AiLayoutResult } from "@/lib/layout-ai/types";
import { createLayoutAi, type AiImageInput, type LayoutAi } from "@/server/ai/layout-ai";
import { createAiProvider } from "@/server/ai/provider";
import { readAiCredential, type AiCredential } from "@/server/ai/settings";
import type { AiResult } from "@/server/ai/types";
import type { TxPool } from "@/server/db/tx";
import type { OrgScope } from "@/server/http/org-scope";
import { loadPlanImageForAi } from "@/server/layout/plan-image";
import { loadAiRoomContext } from "./context";
import { acquireLease, releaseLease, renewLease } from "./lease";
import { readSizeRun, recordLayoutRun, type AiRunInput } from "./runs";

type Pool = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** D191: the whole generate request. A shorter production proxy timeout minus 10 s replaces it (M-193). */
export const T_TOTAL_MS = 120_000;
export const CALL_CAP_MS = 60_000;
/** No provider call starts with less time left than this. */
export const MIN_CALL_MS = 20_000;

export type GenerateRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | {
      ok: false;
      status: 409;
      code:
        | "ai_not_configured"
        | "room_occupied"
        | "ai_run_in_progress"
        | "layout_stale"
        | "plan_image_changed";
    }
  | { ok: false; status: 409; code: "layout_out_of_bounds"; min: { w: number; h: number } }
  | { ok: false; status: 422; code: "ai_prompt_invalid" }
  | { ok: false; status: 422 | 502; code: AiFailureCode };
export type GenerateResult = { ok: true; value: AiGenerateResponse } | GenerateRefusal;

export type GenerateDeps = {
  readCredential?: typeof readAiCredential;
  layoutAi?: (cred: AiCredential) => LayoutAi;
  now?: () => number;
  totalMs?: number;
};

/**
 * LAY-08 step 2 (D110, D113-D115, D191). Order: credential, checked size run, room context (404, occupied, below
 * the minimum grid), the plan image (409 `plan_image_changed`), lease, provider calls with no client checked out, one recorded run, lease release. Nothing is
 * written to the room layout. From the lease on the only statuses are 200, 409, 422 and 502 (R7).
 */
export async function generateRoomLayout(
  pool: Pool,
  scope: OrgScope,
  actor: { sub: string },
  roomId: string,
  body: { runId: string; tried: readonly string[]; imageVersion: number | null },
  signal: AbortSignal | undefined,
  deps: GenerateDeps = {},
): Promise<GenerateResult> {
  const now = deps.now ?? Date.now;
  const totalMs = deps.totalMs ?? T_TOTAL_MS;
  const start = now();
  const remaining = () => totalMs - (now() - start);

  const cred = await (deps.readCredential ?? readAiCredential)(pool, scope);
  if (cred.status !== "ok") return { ok: false, status: 409, code: "ai_not_configured" };
  const { credential } = cred;

  const sizeRun = await readSizeRun(pool, scope, { runId: body.runId, roomId, sub: actor.sub });
  if (sizeRun === null) return { ok: false, status: 422, code: "ai_prompt_invalid" };
  const { prompt } = sizeRun;

  const ctx = await loadAiRoomContext(pool, scope, actor.sub, roomId);
  if (!ctx) return { ok: false, status: 404, code: "not_found" };
  if (ctx.occupied) return { ok: false, status: 409, code: "room_occupied" };
  if (ctx.room.w < AI_MIN_GRID.w || ctx.room.h < AI_MIN_GRID.h) {
    return { ok: false, status: 409, code: "layout_out_of_bounds", min: { ...AI_MIN_GRID } };
  }
  // The size run decides whether the image is sent: the request must make the same choice, and the stored bytes must
  // still be the ones the size run saw (a re-upload of identical bytes bumps the version but keeps the sha256).
  let image: (AiImageInput & { sha256: Buffer }) | null = null;
  if ((sizeRun.image !== null) !== (body.imageVersion !== null)) {
    return { ok: false, status: 409, code: "plan_image_changed" };
  }
  if (sizeRun.image !== null && body.imageVersion !== null) {
    const img = await loadPlanImageForAi(pool, scope, roomId, body.imageVersion);
    if (!img || !img.sha256.equals(sizeRun.image.sha256)) {
      return { ok: false, status: 409, code: "plan_image_changed" };
    }
    image = img;
  }
  const runImage = sizeRun.image;
  const frame = roomFrame(ctx.room.w, ctx.room.h, true);
  const cctx = buildCompileContext({
    frame,
    items: ctx.items,
    seatSets: ctx.seatSets,
    seats: ctx.seats,
  });
  const minimum = minimumDeskCount(ctx.seats);
  const snap = { layoutVersion: ctx.room.layoutVersion, w: ctx.room.w, h: ctx.room.h };
  const layoutAi = deps.layoutAi
    ? deps.layoutAi(credential)
    : createLayoutAi(createAiProvider(credential), credential.model);

  const leaseId = await acquireLease(pool, scope, roomId, actor.sub);
  if (!leaseId) return { ok: false, status: 409, code: "ai_run_in_progress" };
  try {
    const base = {
      roomId,
      roomCode: ctx.room.code,
      actorSub: actor.sub,
      step: "layout" as const,
      prompt,
      provider: credential.provider,
      model: credential.model,
      image: runImage,
    };
    const tried = body.tried;
    let enums = true;
    const call = (repair?: { previous: unknown; errors: string }) =>
      layoutAi.generatePlan(
        { prompt, brief: cctx.brief, frame, minimum, tried, repair, ...(image && { image }) },
        { signal, timeoutMs: Math.max(1, Math.min(CALL_CAP_MS, remaining())), enums },
      );
    const renew = () => renewLease(pool, scope, roomId, leaseId);
    // The recorder never receives `signal`: the run must be written even when the client is gone.
    const refuse = async (
      outcome: "provider_error" | "bad_output",
      reason: string,
      answer: GenerateRefusal,
    ): Promise<GenerateRefusal> => {
      const aborted = signal?.aborted === true;
      await recordLayoutRun(
        pool,
        scope,
        {
          ...base,
          outcome: aborted ? "provider_error" : outcome,
          reason: aborted ? "client_aborted" : reason,
          summary: null,
          reasonIsCode: true,
        },
        snap,
      );
      return aborted ? { ok: false, status: 502, code: "ai_unavailable" } : answer;
    };
    const failed = (res: Extract<AiResult<unknown>, { ok: false }>) =>
      refuse("provider_error", res.code, {
        ok: false,
        status: aiFailureStatus(res.code),
        code: res.code,
      });

    // Round 0.
    if (remaining() < MIN_CALL_MS) return refuse("provider_error", "deadline", abortedAnswer);
    let res = await call();
    let leaseLost = false;
    if (
      !res.ok &&
      res.code === "ai_unavailable" &&
      res.reason === "bad_request" &&
      !signal?.aborted &&
      remaining() >= MIN_CALL_MS
    ) {
      if (await renew()) {
        enums = false;
        res = await call();
      } else leaseLost = true;
    }
    if (!res.ok) {
      return leaseLost
        ? refuse("provider_error", "lease_lost", {
            ok: false,
            status: aiFailureStatus(res.code),
            code: res.code,
          })
        : failed(res);
    }
    let step = repairStep(startRepair(cctx), res.value);
    if (step.kind === "bad_output") {
      return refuse("bad_output", `field:${step.field}`, {
        ok: false,
        status: 502,
        code: "ai_bad_output",
      });
    }
    let lastOutput: unknown = res.value;

    // Repairs: each output is compiled once by `repairStep`; a stop uses the last compile.
    let repairs = 0;
    let degraded: AiGenerateResponse["degraded"] = null;
    let failCode: string | null = null;
    let state: RepairState | null = null;
    while (step.kind === "repair") {
      state = step.state;
      if (signal?.aborted) return refuse("provider_error", "client_aborted", abortedAnswer);
      if (remaining() < MIN_CALL_MS) {
        degraded = "deadline";
        break;
      }
      if (!(await renew())) {
        degraded = "lease_lost";
        break;
      }
      const r = await call({ previous: lastOutput, errors: step.message });
      repairs++;
      if (!r.ok) {
        if (signal?.aborted) return failed(r);
        degraded = "repair_failed";
        failCode = r.code;
        break;
      }
      const next = repairStep(state, r.value);
      if (next.kind === "bad_output") {
        degraded = "repair_failed";
        failCode = "ai_bad_output";
        break;
      }
      lastOutput = r.value;
      step = next;
    }
    const result: AiLayoutResult =
      step.kind === "done" && degraded === null ? step.result : finishRepair(state!)!;
    if (signal?.aborted) return refuse("provider_error", "client_aborted", abortedAnswer);

    const run: AiRunInput = {
      ...base,
      outcome: "ok",
      reason:
        degraded === null
          ? null
          : degraded === "deadline" || degraded === "lease_lost"
            ? degraded
            : `repair_failed:${failCode}`,
      summary: result.summary || "no summary",
      reasonIsCode: degraded !== null,
    };
    const rec = await recordLayoutRun(pool, scope, run, snap);
    if (rec.stale) return { ok: false, status: 409, code: "layout_stale" };
    return {
      ok: true,
      value: {
        runId: rec.runId,
        baseVersion: snap.layoutVersion,
        grid: { w: snap.w, h: snap.h },
        repairRounds: repairs as 0 | 1 | 2,
        degraded,
        layout: result,
      },
    };
  } catch (err) {
    // Best effort: a throw after a provider call must still leave a run row (D115).
    try {
      await recordLayoutRun(
        pool,
        scope,
        {
          roomId,
          roomCode: ctx.room.code,
          actorSub: actor.sub,
          step: "layout",
          prompt,
          provider: credential.provider,
          model: credential.model,
          outcome: "provider_error",
          reason: "internal",
          summary: null,
          reasonIsCode: true,
          image: runImage,
        },
        snap,
      );
    } catch {
      // keep the original error
    }
    throw err;
  } finally {
    await releaseLease(pool, scope, roomId, leaseId);
  }
}

const abortedAnswer: GenerateRefusal = { ok: false, status: 502, code: "ai_unavailable" };
