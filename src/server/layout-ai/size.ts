import "server-only";
import { aiFailureStatus, type AiFailureCode } from "@/lib/ai/failure";
import type { AiSizeResponse } from "@/lib/layout-ai/api";
import { buildBrief } from "@/lib/layout-ai/brief";
import { fitSuggestedSize } from "@/lib/layout-ai/size-fit";
import { parseSizeSuggestion } from "@/lib/validate/layout-ai";
import { createLayoutAi, SIZE_TIMEOUT_MS, type LayoutAi } from "@/server/ai/layout-ai";
import { createAiProvider } from "@/server/ai/provider";
import { readAiCredential, type AiCredential } from "@/server/ai/settings";
import type { TxPool } from "@/server/db/tx";
import type { OrgScope } from "@/server/http/org-scope";
import { loadAiRoomContext } from "./context";
import { acquireLease, releaseLease } from "./lease";
import { recordRun, type AiRunInput } from "./runs";

type Pool = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type SizeRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "ai_not_configured" | "room_occupied" | "ai_run_in_progress" }
  | { ok: false; status: 422; code: "ai_prompt_invalid"; reason: string; runId: string }
  | { ok: false; status: 422 | 502; code: AiFailureCode };
export type SizeResult = { ok: true; value: AiSizeResponse } | SizeRefusal;

export type SizeDeps = {
  readCredential?: typeof readAiCredential;
  layoutAi?: (cred: AiCredential) => Pick<LayoutAi, "suggestSize">;
};

/**
 * LAY-08 steps 0 and 1 (D113-D115). Order: credential, room context (404, occupied), lease, provider call, one
 * recorded run. Nothing is written before the lease; no transaction or client is held across the provider call.
 * From the lease on the only statuses are 200, 409, 422 and 502 (R7).
 */
export async function suggestRoomSize(
  pool: Pool,
  scope: OrgScope,
  actor: { sub: string },
  roomId: string,
  prompt: string,
  signal: AbortSignal | undefined,
  deps: SizeDeps = {},
): Promise<SizeResult> {
  const cred = await (deps.readCredential ?? readAiCredential)(pool, scope);
  if (cred.status !== "ok") return { ok: false, status: 409, code: "ai_not_configured" };
  const { credential } = cred;

  const ctx = await loadAiRoomContext(pool, scope, actor.sub, roomId);
  if (!ctx) return { ok: false, status: 404, code: "not_found" };
  if (ctx.occupied) return { ok: false, status: 409, code: "room_occupied" };
  const brief = buildBrief({ items: ctx.items, seatSets: ctx.seatSets });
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
      step: "size" as const,
      prompt,
      provider: credential.provider,
      model: credential.model,
    };
    const record = (r: Pick<AiRunInput, "outcome" | "reason" | "summary" | "reasonIsCode">) =>
      recordRun(pool, scope, { ...base, ...r });

    const res = await layoutAi.suggestSize(
      { prompt, brief },
      { signal, timeoutMs: SIZE_TIMEOUT_MS },
    );
    if (!res.ok) {
      const reason = signal?.aborted ? "client_aborted" : res.code;
      await record({ outcome: "provider_error", reason, summary: null, reasonIsCode: true });
      return { ok: false, status: aiFailureStatus(res.code), code: res.code };
    }
    const parsed = parseSizeSuggestion(res.value);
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
    const runId = await record({
      outcome: "ok",
      reason: null,
      summary: s.sizeReason === "" ? null : s.sizeReason,
    });
    const fit = fitSuggestedSize(s, ctx.min);
    return {
      ok: true,
      value: {
        runId,
        w: fit.w,
        h: fit.h,
        adjusted: fit.adjusted,
        reason: s.reason,
        sizeReason: s.sizeReason,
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
  } finally {
    await releaseLease(pool, scope, roomId, leaseId);
  }
}
