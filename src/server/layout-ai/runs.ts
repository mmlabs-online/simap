import "server-only";
import type { AiProvider } from "@/lib/ai-settings";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

export type AiRunOutcome = "ok" | "prompt_invalid" | "provider_error" | "bad_output";

export type AiRunInput = {
  roomId: string;
  roomCode: string;
  actorSub: string;
  step: "size" | "layout";
  /** Stored only in the run row (R3): never in audit meta, logs or error bodies. */
  prompt: string;
  provider: AiProvider;
  model: string;
  outcome: AiRunOutcome;
  /** A simap code (`ai_quota`, `field:w`, `client_aborted`) or the model's cleaned reason (`prompt_invalid`). */
  reason: string | null;
  summary: string | null;
  /** True when `reason` is a simap code and may go into audit meta as `code`. */
  reasonIsCode?: boolean;
};

const cut = (s: string | null): string | null => {
  if (s === null) return null;
  const t = Array.from(s.trim()).slice(0, 200).join("").trim();
  return t === "" ? null : t;
};

/** One run row and one audit row in one short transaction; call it after the provider call, never during. */
export async function recordRun(pool: TxPool, scope: OrgScope, run: AiRunInput): Promise<string> {
  const reason = cut(run.reason) ?? (run.outcome === "ok" ? null : "no reason given");
  return withTx(pool, async (c) => {
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into ai_layout_runs
         (org_id, room_id, actor_sub, step, prompt, provider, model, outcome, reason, summary)
       select o.org_id, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::text, $8::text, $9::text, $10::text
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning id`,
      [
        run.roomId,
        run.actorSub,
        run.step,
        run.prompt,
        run.provider,
        run.model,
        run.outcome,
        reason,
        cut(run.summary),
      ],
    );
    const id = rows[0]!.id;
    await writeAudit(c, scope, {
      actorSub: run.actorSub,
      action: run.outcome === "ok" ? "ai_layout.generated" : "ai_layout.refused",
      entity: "ai_layout_run",
      entityId: id,
      meta: {
        run: id,
        room: run.roomCode,
        step: run.step,
        outcome: run.outcome,
        provider: run.provider,
        model: run.model,
        ...(run.reasonIsCode && reason ? { code: reason } : {}),
      },
    });
    return id;
  });
}
