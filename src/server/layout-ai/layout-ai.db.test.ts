import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import type { LayoutAi } from "@/server/ai/layout-ai";
import type { AiCredential } from "@/server/ai/settings";
import type { TxClient, TxPool } from "@/server/db/tx";
import { setPlanImage } from "@/server/layout/plan-image";
import { recordRun } from "./runs";
import { suggestRoomSize } from "./size";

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
const run = (sql: string, v: unknown[] = []) => pool.query(sql, v);
const one = async (sql: string, v: unknown[] = []) => (await run(sql, v)).rows[0];

async function room(occupied = false) {
  const o = newOrg();
  const roomId = await addRoom(pool, o.orgId, "C302");
  await run("select map_items_seed($1)", [o.orgId]);
  await run("select seat_sets_seed($1)", [o.orgId]);
  await run("update rooms set grid_w = 10, grid_h = 8, layout_version = 2 where id = $1", [roomId]);
  const member = occupied ? await addMember(pool, o.orgId) : null;
  await addSeat(pool, o.orgId, roomId, "C302", 1, { occupantId: member });
  return { ...o, roomId };
}
const cred = (): AiCredential =>
  ({ provider: "anthropic", model: "claude-test" }) as unknown as AiCredential;
const deps = (value: unknown) => {
  const calls: number[] = [];
  const layoutAi: Pick<LayoutAi, "suggestSize"> = {
    suggestSize: async () => {
      calls.push(1);
      return { ok: true, value };
    },
  };
  return {
    calls,
    deps: {
      readCredential: async () => ({ status: "ok" as const, credential: cred() }),
      layoutAi: () => layoutAi,
    },
  };
};
const runs = async (orgId: string) =>
  (await run("select * from ai_layout_runs where org_id = $1 order by created_at", [orgId])).rows;
const audits = async (orgId: string, like = "ai_layout.%") =>
  (
    await run(
      "select action, entity, entity_id, meta from audit_log where org_id = $1 and action like $2",
      [orgId, like],
    )
  ).rows;
const roomState = (roomId: string) =>
  one("select layout_version, updated_at from rooms where id = $1", [roomId]);

describe("AI size runs (SIM-119.4)", () => {
  it("an invalid prompt: one prompt_invalid run, one refused audit row, the room unchanged", async () => {
    const r = await room();
    const before = await roomState(r.roomId);
    const d = deps({ valid: false, reason: "That is a poem" });
    const out = await suggestRoomSize(
      pool,
      r.scope,
      { sub: SUB },
      r.roomId,
      { prompt: PROMPT, imageVersion: null },
      undefined,
      d.deps,
    );
    expect(out).toMatchObject({ ok: false, status: 422, code: "ai_prompt_invalid" });
    const rows = await runs(r.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      step: "size",
      outcome: "prompt_invalid",
      reason: "That is a poem",
      prompt: PROMPT,
      provider: "anthropic",
      model: "claude-test",
      room_id: r.roomId,
      actor_sub: SUB,
    });
    const a = await audits(r.orgId);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      action: "ai_layout.refused",
      entity: "ai_layout_run",
      entity_id: rows[0].id,
    });
    expect(await roomState(r.roomId)).toEqual(before);
    expect(
      await one("select count(*)::int as n from ai_layout_leases where org_id = $1", [r.orgId]),
    ).toEqual({
      n: 0,
    });
  });

  it("a valid prompt: ok run, generated audit with exact meta keys, no prompt in any audit meta", async () => {
    const r = await room();
    const d = deps({ valid: true, reason: "A room", w: 12, h: 9, sizeReason: "Fits twelve" });
    const out = await suggestRoomSize(
      pool,
      r.scope,
      { sub: SUB },
      r.roomId,
      { prompt: PROMPT, imageVersion: null },
      undefined,
      d.deps,
    );
    expect(out).toMatchObject({ ok: true, value: { w: 12, h: 9, adjusted: false } });
    const [row] = await runs(r.orgId);
    expect(row).toMatchObject({ outcome: "ok", summary: "Fits twelve", reason: null });
    const [a] = await audits(r.orgId);
    expect(a.action).toBe("ai_layout.generated");
    expect(Object.keys(a.meta).sort()).toEqual([
      "model",
      "outcome",
      "provider",
      "room",
      "run",
      "step",
    ]);
    expect(
      JSON.stringify((await run("select meta from audit_log where org_id = $1", [r.orgId])).rows),
    ).not.toContain("PROMPT-SENTINEL");
  });

  it("the size POST leaves rooms, seats and fixtures unchanged", async () => {
    const r = await room();
    const snap = async () =>
      JSON.stringify([
        (await run("select * from rooms where id = $1", [r.roomId])).rows,
        (await run("select * from seats where room_id = $1", [r.roomId])).rows,
        (await run("select * from layout_fixtures where room_id = $1", [r.roomId])).rows,
      ]);
    const before = await snap();
    await suggestRoomSize(
      pool,
      r.scope,
      { sub: SUB },
      r.roomId,
      { prompt: PROMPT, imageVersion: null },
      undefined,
      deps({ valid: true, reason: "r", w: 12, h: 9, sizeReason: "s" }).deps,
    );
    expect(await snap()).toBe(before);
  });

  it("a seat with an occupant: room_occupied, no lease row, no run row, no provider call", async () => {
    const r = await room(true);
    const d = deps({ valid: true, reason: "r", w: 5, h: 5, sizeReason: "s" });
    expect(
      await suggestRoomSize(
        pool,
        r.scope,
        { sub: SUB },
        r.roomId,
        { prompt: PROMPT, imageVersion: null },
        undefined,
        d.deps,
      ),
    ).toEqual({
      ok: false,
      status: 409,
      code: "room_occupied",
    });
    expect(d.calls).toHaveLength(0);
    expect(await runs(r.orgId)).toHaveLength(0);
    expect(
      (await one("select count(*)::int as n from ai_layout_leases where org_id = $1", [r.orgId])).n,
    ).toBe(0);
  });

  it("another org's room is 404", async () => {
    const r = await room();
    const other = newOrg();
    const d = deps({ valid: false, reason: "x" });
    const out = await suggestRoomSize(
      pool,
      other.scope,
      { sub: SUB },
      r.roomId,
      { prompt: PROMPT, imageVersion: null },
      undefined,
      d.deps,
    );
    expect(out).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(d.calls).toHaveLength(0);
  });

  it("recordRun writes run and audit in one transaction: a failing audit insert leaves no run", async () => {
    const r = await room();
    const failing: TxPool = {
      async connect(): Promise<TxClient> {
        const c = await pool.connect();
        return {
          query: async (text, values) => {
            if (text.includes("insert into audit_log")) throw new Error("audit down");
            return c.query(text, values);
          },
          release: () => c.release(),
        };
      },
    };
    await expect(
      recordRun(failing, r.scope, {
        roomId: r.roomId,
        roomCode: "C302",
        actorSub: SUB,
        step: "size",
        prompt: PROMPT,
        provider: "gemini",
        model: "m",
        outcome: "ok",
        reason: null,
        summary: "s",
      }),
    ).rejects.toThrow("audit down");
    expect(await runs(r.orgId)).toHaveLength(0);
  });

  it("a simap reason code goes into audit meta as code; org B cannot see org A's runs", async () => {
    const a = await room();
    const b = newOrg();
    await recordRun(pool, a.scope, {
      roomId: a.roomId,
      roomCode: "C302",
      actorSub: SUB,
      step: "size",
      prompt: PROMPT,
      provider: "gemini",
      model: "m",
      outcome: "provider_error",
      reason: "ai_quota",
      summary: null,
      reasonIsCode: true,
    });
    expect((await audits(a.orgId))[0].meta).toMatchObject({
      code: "ai_quota",
      outcome: "provider_error",
    });
    expect(await runs(b.orgId)).toHaveLength(0);
  });
});

describe("AI size runs with the plan image (SIM-119.6d)", () => {
  const bytes = Buffer.from("IMAGE-BYTES-SENTINEL");
  const withImage = async (r: Awaited<ReturnType<typeof room>>) => {
    const res = await setPlanImage(pool, r.scope, SUB, r.roomId, {
      mime: "image/png",
      width: 400,
      height: 300,
      bytes,
    });
    if (!res.ok) throw new Error("setPlanImage");
    return res.value.version;
  };
  const valid = { valid: true, reason: "A room", w: 12, h: 9, sizeReason: "Fits twelve" };
  const size = (
    r: { scope: Parameters<typeof suggestRoomSize>[1]; roomId: string },
    imageVersion: number | null,
    d: ReturnType<typeof deps>,
  ) =>
    suggestRoomSize(
      pool,
      r.scope,
      { sub: SUB },
      r.roomId,
      { prompt: PROMPT, imageVersion },
      undefined,
      d.deps,
    );

  it("stale version / room without image -> 409 plan_image_changed; no run, no lease, no provider call", async () => {
    const r = await room();
    const d = deps(valid);
    expect(await size(r, 1, d)).toEqual({ ok: false, status: 409, code: "plan_image_changed" });
    const v = await withImage(r);
    expect(await size(r, v + 1, d)).toEqual({ ok: false, status: 409, code: "plan_image_changed" });
    expect(d.calls).toHaveLength(0);
    expect(await runs(r.orgId)).toHaveLength(0);
    expect(
      await one("select count(*)::int as n from ai_layout_leases where org_id = $1", [r.orgId]),
    ).toEqual({ n: 0 });
  });

  it("a run with an image stores sha256/width/height; without stores nulls; audit meta image:true only when sent", async () => {
    const r = await room();
    const v = await withImage(r);
    await size(r, v, deps(valid));
    await size(r, null, deps(valid));
    const [withImg, without] = await runs(r.orgId);
    expect(withImg.image_sha256.equals(createHash("sha256").update(bytes).digest())).toBe(true);
    expect([withImg.image_width, withImg.image_height]).toEqual([400, 300]);
    expect([without.image_sha256, without.image_width, without.image_height]).toEqual([
      null,
      null,
      null,
    ]);
    const metas = (await audits(r.orgId)).map((a) => a.meta);
    expect(metas.filter((m) => m.image === true)).toHaveLength(1);
    expect(metas.find((m) => m.image === undefined)).toBeDefined();
    expect(Object.keys(metas.find((m) => m.image === true)).sort()).toEqual([
      "image",
      "model",
      "outcome",
      "provider",
      "room",
      "run",
      "step",
    ]);
    // no image bytes in any run column or audit row
    const dump = JSON.stringify([...(await runs(r.orgId)), ...metas]);
    expect(dump).not.toContain("IMAGE-BYTES-SENTINEL");
    expect(dump).not.toContain(bytes.toString("base64"));
  });

  it("org B asking for org A's room with a version -> 404, provider not called", async () => {
    const r = await room();
    const v = await withImage(r);
    const other = newOrg();
    const d = deps(valid);
    expect(await size({ ...r, scope: other.scope }, v, d)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(d.calls).toHaveLength(0);
  });
});
