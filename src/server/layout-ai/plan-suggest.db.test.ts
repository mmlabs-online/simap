import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { AI_LIMITS, checkAiGenerate, takeAiCall } from "@/server/ai/limits";
import type { LayoutAi } from "@/server/ai/layout-ai";
import type { AiCredential } from "@/server/ai/settings";
import { suggestNewRoom } from "./plan-suggest";
import { readSizeRun } from "./runs";
import { pngOf } from "@/test/photo-fixtures";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const SUB = randomUUID();
const PROMPT = "PROMPT-SENTINEL phòng họp 12 chỗ";
const BYTES = Buffer.from(pngOf(40, 30));
const IMAGE = {
  mediaType: "image/png" as const,
  bytes: BYTES,
  width: 40,
  height: 30,
  sha256: createHash("sha256").update(BYTES).digest(),
};
const q = (sql: string, v: unknown[] = []) => pool.query(sql, v);
const cred = (): AiCredential =>
  ({ provider: "anthropic", model: "claude-test" }) as unknown as AiCredential;

type Value = unknown;
const fake = (value: Value | (() => Promise<unknown>)) => {
  let calls = 0;
  const layoutAi: Pick<LayoutAi, "suggestSize"> = {
    suggestSize: async () => {
      calls++;
      return typeof value === "function"
        ? ((await (value as () => Promise<unknown>)()) as never)
        : { ok: true, value };
    },
  };
  return {
    calls: () => calls,
    deps: {
      readCredential: async () => ({ status: "ok" as const, credential: cred() }),
      layoutAi: () => layoutAi,
    },
  };
};
const good = (over: Record<string, unknown> = {}) => ({
  valid: true,
  reason: "A room",
  w: 12,
  h: 9,
  sizeReason: "Fits twelve",
  code: "c-77",
  name: "Phòng họp",
  ...over,
});
const go = (scope: ReturnType<typeof newOrg>["scope"], d: ReturnType<typeof fake>) =>
  suggestNewRoom(pool, scope, { sub: SUB }, { prompt: PROMPT, image: IMAGE }, undefined, d.deps);
const count = async (table: string, orgId: string) =>
  (await q(`select count(*)::int as n from ${table} where org_id = $1`, [orgId])).rows[0]
    .n as number;

describe("suggestNewRoom (SIM-119.7)", () => {
  it("ok: one run row, one audit row, one size limiter row; nothing else written", async () => {
    const o = newOrg();
    const r = await go(o.scope, fake(good()));
    expect(r).toMatchObject({
      ok: true,
      value: { code: "C-77", name: "Phòng họp", codeTaken: false, w: 12, h: 9 },
    });
    if (!r.ok) throw new Error("unreachable");
    const v = r.value;
    const runs = (await q("select * from ai_layout_runs where org_id = $1", [o.orgId])).rows;
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: v.runId,
      room_id: v.roomId,
      actor_sub: SUB,
      step: "size",
      outcome: "ok",
      summary: "Fits twelve",
      image_width: 40,
      image_height: 30,
    });
    expect(runs[0].image_sha256.equals(IMAGE.sha256)).toBe(true);
    expect(v.imageSha256).toBe(IMAGE.sha256.toString("hex"));
    expect(await count("audit_log", o.orgId)).toBe(1);
    expect((await q("select op from ai_call_log where org_id = $1", [o.orgId])).rows).toEqual([
      { op: "size" },
    ]);
    expect(await count("ai_layout_leases", o.orgId)).toBe(0);
    expect(await count("rooms", o.orgId)).toBe(0);
    expect(await count("room_plan_image", o.orgId)).toBe(0);
  });

  it("ok audit row: entity ai_layout_run, exact meta incl. newRoom, roomId and suggest; no sha or bytes", async () => {
    const o = newOrg();
    const r = await go(o.scope, fake(good({ w: 2, h: 2 })));
    if (!r.ok) throw new Error("unreachable");
    const a = (
      await q("select action, entity, entity_id, meta from audit_log where org_id = $1", [o.orgId])
    ).rows;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      action: "ai_layout.generated",
      entity: "ai_layout_run",
      entity_id: r.value.runId,
    });
    expect(a[0].meta).toEqual({
      run: r.value.runId,
      step: "size",
      outcome: "ok",
      provider: "anthropic",
      model: "claude-test",
      image: true,
      newRoom: true,
      roomId: r.value.roomId,
      suggest: { code: "C-77", name: "Phòng họp", w: 3, h: 4 },
    });
    expect(r.value).toMatchObject({ w: 3, h: 4, adjusted: true });
    const text = JSON.stringify(a);
    expect(text).not.toContain(IMAGE.sha256.toString("hex"));
    expect(text).not.toContain(BYTES.toString("base64").slice(0, 24));
    expect(text).not.toContain("PROMPT-SENTINEL");
  });

  it("no bytea column on ai_layout_runs except image_sha256; the response has no image data", async () => {
    const { rows } = await q(
      `select column_name from information_schema.columns
        where table_name = 'ai_layout_runs' and data_type = 'bytea'`,
    );
    expect(rows).toEqual([{ column_name: "image_sha256" }]);
    const r = await go(newOrg().scope, fake(good()));
    expect(JSON.stringify(r)).not.toContain(BYTES.toString("base64").slice(0, 24));
  });

  it("refused runs: audit ai_layout.refused with newRoom and roomId, no suggest; limiter row kept", async () => {
    const o = newOrg();
    const bad = await go(o.scope, fake({ valid: false, reason: "poem" }));
    expect(bad).toMatchObject({ ok: false, status: 422, code: "ai_prompt_invalid" });
    const prov = await suggestNewRoom(
      pool,
      o.scope,
      { sub: SUB },
      { prompt: PROMPT, image: IMAGE },
      undefined,
      {
        readCredential: async () => ({ status: "ok", credential: cred() }),
        layoutAi: () => ({
          suggestSize: async () => ({ ok: false, code: "ai_image_unsupported" }),
        }),
      },
    );
    expect(prov).toEqual({ ok: false, status: 422, code: "ai_image_unsupported" });
    const runs = (
      await q("select outcome, room_id from ai_layout_runs where org_id = $1 order by created_at", [
        o.orgId,
      ])
    ).rows;
    expect(runs.map((r) => r.outcome)).toEqual(["prompt_invalid", "provider_error"]);
    const a = (
      await q("select action, meta from audit_log where org_id = $1 order by created_at", [o.orgId])
    ).rows;
    expect(a.map((x) => x.action)).toEqual(["ai_layout.refused", "ai_layout.refused"]);
    a.forEach((x, i) => {
      expect(x.meta).toMatchObject({ newRoom: true, roomId: runs[i].room_id, image: true });
      expect(x.meta).not.toHaveProperty("suggest");
    });
    expect(await count("ai_call_log", o.orgId)).toBe(2);
  });

  it("codeTaken: a used code is flagged; the same code in another org, or an empty code, is not", async () => {
    const a = newOrg();
    const b = newOrg();
    await addRoom(pool, a.orgId, "C-77");
    const taken = await go(a.scope, fake(good()));
    expect(taken).toMatchObject({ ok: true, value: { code: "C-77", codeTaken: true } });
    const other = await go(b.scope, fake(good()));
    expect(other).toMatchObject({ ok: true, value: { codeTaken: false } });
    const empty = await go(a.scope, fake(good({ code: "bad code" })));
    expect(empty).toMatchObject({ ok: true, value: { code: "", codeTaken: false } });
  });

  it("the 31st size-bucket call in an hour -> 429 with retryAfterS; no run row, provider not called", async () => {
    const o = newOrg();
    for (let i = 0; i < AI_LIMITS.size.max - 1; i++) await takeAiCall(pool, o.scope, "size");
    const d1 = fake(good());
    expect((await go(o.scope, d1)).ok).toBe(true);
    const d2 = fake(good());
    const r = await go(o.scope, d2);
    expect(r).toMatchObject({ ok: false, status: 429, code: "ai_rate_limited" });
    expect(r.ok === false && r.status === 429 && r.retryAfterS).toBeGreaterThanOrEqual(1);
    expect(d2.calls()).toBe(0);
    expect(await count("ai_layout_runs", o.orgId)).toBe(1);
  });

  it("no AI setting -> 409 ai_not_configured with no limiter row", async () => {
    const o = newOrg();
    const r = await suggestNewRoom(
      pool,
      o.scope,
      { sub: SUB },
      { prompt: PROMPT, image: IMAGE },
      undefined,
    );
    expect(r).toEqual({ ok: false, status: 409, code: "ai_not_configured" });
    expect(await count("ai_call_log", o.orgId)).toBe(0);
    expect(await count("ai_layout_runs", o.orgId)).toBe(0);
  });

  it("while two suggests are pending, their leases make checkAiGenerate refuse (2 at once)", async () => {
    const o = newOrg();
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    const slow = () => fake(async () => (await gate, { ok: true, value: good() }));
    const p1 = go(o.scope, slow());
    const p2 = go(o.scope, slow());
    for (let i = 0; i < 100 && (await count("ai_layout_leases", o.orgId)) < 2; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(await count("ai_layout_leases", o.orgId)).toBe(2);
    expect((await checkAiGenerate(pool, o.scope)).ok).toBe(false);
    release();
    expect((await Promise.all([p1, p2])).every((r) => r.ok)).toBe(true);
    expect(await count("ai_layout_leases", o.orgId)).toBe(0);
    expect((await checkAiGenerate(pool, o.scope)).ok).toBe(true);
  });

  it("R6: another org cannot read the run or see the audit row; the owner can read prompt and image", async () => {
    const a = newOrg();
    const b = newOrg();
    const r = await go(a.scope, fake(good()));
    if (!r.ok) throw new Error("unreachable");
    const key = { runId: r.value.runId, roomId: r.value.roomId, sub: SUB };
    expect(await readSizeRun(pool, b.scope, key)).toBeNull();
    expect(await count("audit_log", b.orgId)).toBe(0);
    expect(await readSizeRun(pool, a.scope, key)).toEqual({
      prompt: PROMPT,
      image: { sha256: IMAGE.sha256, width: 40, height: 30 },
    });
  });
});
