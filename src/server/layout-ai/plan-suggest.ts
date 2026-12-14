import "server-only";
import { randomUUID } from "node:crypto";
import type { AiPlanSuggestResponse } from "@/lib/layout-ai/api";
import { buildBrief } from "@/lib/layout-ai/brief";
import { createLayoutAi, type LayoutAi } from "@/server/ai/layout-ai";
import { takeAiCall } from "@/server/ai/limits";
import { createAiProvider } from "@/server/ai/provider";
import { readAiCredential, type AiCredential } from "@/server/ai/settings";
import type { TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { loadAiCatalogContext } from "./context";
import { runSizeStep, type SizeStepImage, type SizeStepResult } from "./size";

type Pool = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type PlanSuggestResult =
  | { ok: true; value: AiPlanSuggestResponse }
  | { ok: false; status: 429; code: "ai_rate_limited"; retryAfterS: number }
  | { ok: false; status: 409; code: "ai_not_configured" }
  | Exclude<SizeStepResult, { ok: true }>;

export type PlanSuggestDeps = {
  readCredential?: typeof readAiCredential;
  takeCall?: typeof takeAiCall;
  layoutAi?: (cred: AiCredential) => Pick<LayoutAi, "suggestSize">;
  randomId?: () => string;
};

/**
 * LAY-08 phase 3 (D203, D204): the step 0-1 call with the plan image for a room that does not exist yet. Order: the AI
 * setting (409, before the limiter so it uses no slot), the size-check limiter (429), the empty-room catalog, a
 * reserved room id, then `runSizeStep` (lease on that id, provider call, one recorded run with the audit meta
 * `newRoom` / `roomId` / `suggest`), then the `codeTaken` hint. The image is only sent and hashed, never stored.
 */
export async function suggestNewRoom(
  pool: Pool,
  scope: OrgScope,
  actor: { sub: string },
  req: { prompt: string; image: SizeStepImage },
  signal: AbortSignal | undefined,
  deps: PlanSuggestDeps = {},
): Promise<PlanSuggestResult> {
  const cred = await (deps.readCredential ?? readAiCredential)(pool, scope);
  if (cred.status !== "ok") return { ok: false, status: 409, code: "ai_not_configured" };
  const { credential } = cred;

  const limit = await (deps.takeCall ?? takeAiCall)(pool, scope, "size");
  if (!limit.ok) {
    return { ok: false, status: 429, code: "ai_rate_limited", retryAfterS: limit.retryAfterS };
  }

  const catalog = await loadAiCatalogContext(pool, scope);
  const brief = buildBrief(catalog);
  const roomId = (deps.randomId ?? randomUUID)();
  const layoutAi = deps.layoutAi
    ? deps.layoutAi(credential)
    : createLayoutAi(createAiProvider(credential), credential.model);

  const r = await runSizeStep(
    pool,
    scope,
    actor,
    { credential, layoutAi },
    { roomId, roomCode: null, newRoom: true, prompt: req.prompt, brief, image: req.image },
    signal,
  );
  if (!r.ok) return r;
  const n = r.newRoom!;
  let codeTaken = false;
  if (n.code !== "") {
    const { rows } = await orgQuery(
      pool,
      scope,
      "select 1 from rooms where org_id = $1 and code = $2 limit 1",
      [n.code],
    );
    codeTaken = rows.length > 0;
  }
  return {
    ok: true,
    value: {
      runId: r.runId,
      roomId,
      imageSha256: req.image.sha256.toString("hex"),
      code: n.code,
      name: n.name,
      codeTaken,
      w: n.w,
      h: n.h,
      adjusted: n.adjusted,
      reason: r.suggestion.reason,
      sizeReason: r.suggestion.sizeReason,
    },
  };
}
