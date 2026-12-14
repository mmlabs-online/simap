import "server-only";
import type { AiProvider } from "@/lib/ai-settings";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

export type AiRunOutcome = "ok" | "prompt_invalid" | "provider_error" | "bad_output";

/** What a run records of the plan image it sent (OQ-238): never the bytes. */
export type AiRunImage = { sha256: Buffer; width: number; height: number };

export type AiRunInput = {
  roomId: string;
  /** Null for a suggest run of a room that does not exist yet (the audit meta then has no `room`). */
  roomCode: string | null;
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
  /** Set when the run sent the room's plan image. */
  image?: AiRunImage | null;
  /**
   * LAY-08 phase 3 (D203, D204): the run is for a room that does not exist yet. The audit meta gets `newRoom: true`,
   * `roomId` and, on an `ok` run, `suggest` (the cleaned code and name and the fitted size, read by SIM-119.7b).
   */
  newRoom?: { suggest: { code: string; name: string; w: number; h: number } | null };
};

const cut = (s: string | null): string | null => {
  if (s === null) return null;
  const t = Array.from(s.trim()).slice(0, 200).join("").trim();
  return t === "" ? null : t;
};

/** The insert and its audit row inside the caller's transaction. */
async function insertRun(c: TxClient, scope: OrgScope, run: AiRunInput): Promise<string> {
  const reason = cut(run.reason) ?? (run.outcome === "ok" ? null : "no reason given");
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    `insert into ai_layout_runs
         (org_id, room_id, actor_sub, step, prompt, provider, model, outcome, reason, summary,
          image_sha256, image_width, image_height)
       select o.org_id, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::text, $8::text, $9::text, $10::text,
              $11::bytea, $12::int, $13::int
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
      run.image?.sha256 ?? null,
      run.image?.width ?? null,
      run.image?.height ?? null,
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
      ...(run.roomCode !== null ? { room: run.roomCode } : {}),
      step: run.step,
      outcome: run.outcome,
      provider: run.provider,
      model: run.model,
      ...(run.reasonIsCode && reason ? { code: reason } : {}),
      ...(run.image ? { image: true } : {}),
      ...(run.newRoom
        ? {
            newRoom: true,
            roomId: run.roomId,
            ...(run.newRoom.suggest ? { suggest: run.newRoom.suggest } : {}),
          }
        : {}),
    },
  });
  return id;
}

/** One run row and one audit row in one short transaction; call it after the provider call, never during. */
export async function recordRun(pool: TxPool, scope: OrgScope, run: AiRunInput): Promise<string> {
  return withTx(pool, (c) => insertRun(c, scope, run));
}

/**
 * Like `recordRun` for the layout step, with the stale guard (A1): the room row is locked `for share` (a concurrent
 * size or layout save locks it `for update`), and when its version or saved grid differs from what the run started
 * with, the run is recorded as `provider_error` / `layout_stale` and `stale` is true.
 */
export async function recordLayoutRun(
  pool: TxPool,
  scope: OrgScope,
  run: AiRunInput,
  snap: { layoutVersion: number; w: number; h: number },
): Promise<{ runId: string; stale: boolean }> {
  return withTx(pool, async (c) => {
    const { rows } = await orgQuery<{
      layout_version: number;
      grid_w: number | null;
      grid_h: number | null;
    }>(
      c,
      scope,
      "select layout_version, grid_w, grid_h from rooms where org_id = $1 and id = $2 for share",
      [run.roomId],
    );
    const r = rows[0];
    const stale =
      !r ||
      r.layout_version !== snap.layoutVersion ||
      (r.grid_w !== null && (r.grid_w !== snap.w || r.grid_h !== snap.h));
    const runId = await insertRun(
      c,
      scope,
      stale
        ? {
            ...run,
            outcome: "provider_error",
            reason: "layout_stale",
            summary: null,
            reasonIsCode: true,
          }
        : run,
    );
    return { runId, stale };
  });
}

/**
 * The prompt (and the plan image it sent, if any) of an `ok` size run of this org, room and actor created within
 * 24 h (DB clock), else null. One answer for "missing" and "foreign" so the id is no oracle.
 */
export async function readSizeRun(
  db: { query(text: string, values: unknown[]): Promise<{ rows: any[] }> },
  scope: OrgScope,
  q: { runId: string; roomId: string; sub: string },
): Promise<{ prompt: string; image: AiRunImage | null } | null> {
  const { rows } = await orgQuery<{
    prompt: string;
    image_sha256: Buffer | null;
    image_width: number | null;
    image_height: number | null;
  }>(
    db,
    scope,
    `select prompt, image_sha256, image_width, image_height from ai_layout_runs
       where org_id = $1 and id = $2 and room_id = $3 and actor_sub = $4
         and step = 'size' and outcome = 'ok' and created_at > now() - interval '24 hours'`,
    [q.runId, q.roomId, q.sub],
  );
  const r = rows[0];
  if (!r) return null;
  const image =
    r.image_sha256 && r.image_width !== null && r.image_height !== null
      ? { sha256: r.image_sha256, width: r.image_width, height: r.image_height }
      : null;
  return { prompt: r.prompt, image };
}
