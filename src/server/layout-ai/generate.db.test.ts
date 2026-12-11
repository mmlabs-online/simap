import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LayoutPlanV1 } from "@/lib/layout-ai/types";
import type { LayoutAi } from "@/server/ai/layout-ai";
import type { AiCredential } from "@/server/ai/settings";
import type { TxClient, TxPool } from "@/server/db/tx";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { generateRoomLayout } from "./generate";
import { readSizeRunPrompt, recordLayoutRun, recordRun, type AiRunInput } from "./runs";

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
const TRIED = "TRIED-SENTINEL bàn chữ U";
const run = (sql: string, v: unknown[] = []) => pool.query(sql, v);
const one = async (sql: string, v: unknown[] = []) => (await run(sql, v)).rows[0];

async function room() {
  const o = newOrg();
  const roomId = await addRoom(pool, o.orgId, "C302");
  await run("select map_items_seed($1)", [o.orgId]);
  await run("select seat_sets_seed($1)", [o.orgId]);
  await run("update rooms set grid_w = 10, grid_h = 8, layout_version = 2 where id = $1", [roomId]);
  await addSeat(pool, o.orgId, roomId, "C302", 1);
  return { ...o, roomId };
}
const base = (r: { roomId: string }, over: Partial<AiRunInput> = {}): AiRunInput => ({
  roomId: r.roomId,
  roomCode: "C302",
  actorSub: SUB,
  step: "size",
  prompt: PROMPT,
  provider: "anthropic",
  model: "claude-test",
  outcome: "ok",
  reason: null,
  summary: "size reason",
  ...over,
});
const cred = (): AiCredential =>
  ({ provider: "anthropic", model: "claude-test" }) as unknown as AiCredential;
/** A plan built from the brief the service sends, so it fits whatever the seeded catalog holds. */
const planFor = (input: Parameters<LayoutAi["generatePlan"]>[0]): LayoutPlanV1 => ({
  summary: "Two desks and a door",
  walls: { perimeter: true },
  doors: [
    {
      id: "door1",
      wall: "s",
      offset: 4,
      item: input.brief.items.find((i) => i.role === "door")!.key,
    },
  ],
  windows: [],
  floorZones: [],
  deskGroups: [
    {
      id: "g1",
      seatSet: input.brief.seatSets[0]!.name,
      x: 2,
      y: 3,
      rows: 1,
      cols: 2,
      facing: "n",
      aisle: 1,
    },
  ],
  furniture: [],
  decor: [],
});
const deps = (before?: () => Promise<void>) => {
  const layoutAi: LayoutAi = {
    suggestSize: async () => ({ ok: false, code: "ai_unavailable" }),
    generatePlan: async (input) => {
      await before?.();
      return { ok: true, value: planFor(input) };
    },
  };
  return {
    readCredential: async () => ({ status: "ok" as const, credential: cred() }),
    layoutAi: () => layoutAi,
  };
};
const gen = (
  r: { scope: ReturnType<typeof newOrg>["scope"]; roomId: string },
  runId: string,
  d = deps(),
) =>
  generateRoomLayout(
    pool,
    r.scope,
    { sub: SUB },
    r.roomId,
    { runId, tried: [TRIED] },
    undefined,
    d,
  );
const runs = async (orgId: string) =>
  (await run("select * from ai_layout_runs where org_id = $1 order by created_at", [orgId])).rows;
const audits = async (orgId: string) =>
  (
    await run(
      "select action, entity_id, meta from audit_log where org_id = $1 and action like 'ai_layout.%'",
      [orgId],
    )
  ).rows;
const leases = async (orgId: string) =>
  (await one("select count(*)::int as n from ai_layout_leases where org_id = $1", [orgId])).n;
const layoutState = async (roomId: string) =>
  JSON.stringify([
    (
      await run(
        "select layout_version, updated_at, grid_w, grid_h, floor_zones from rooms where id = $1",
        [roomId],
      )
    ).rows,
    (await run("select * from seats where room_id = $1", [roomId])).rows,
    (await run("select * from layout_fixtures where room_id = $1", [roomId])).rows,
  ]);

describe("readSizeRunPrompt", () => {
  it("returns the prompt of a fresh ok size run and null for everything else", async () => {
    const r = await room();
    const sizeRun = await recordRun(pool, r.scope, base(r));
    const q = { runId: sizeRun, roomId: r.roomId, sub: SUB };
    expect(await readSizeRunPrompt(pool, r.scope, q)).toBe(PROMPT);

    const otherRoom = await addRoom(pool, r.orgId, "C303");
    const bad = await recordRun(
      pool,
      r.scope,
      base(r, { outcome: "prompt_invalid", reason: "poem" }),
    );
    const layoutRun = await recordRun(pool, r.scope, base(r, { step: "layout" }));
    const old = await recordRun(pool, r.scope, base(r));
    await run("update ai_layout_runs set created_at = now() - interval '25 hours' where id = $1", [
      old,
    ]);
    const other = newOrg();
    for (const [scope, qq] of [
      [other.scope, q],
      [r.scope, { ...q, roomId: otherRoom }],
      [r.scope, { ...q, sub: randomUUID() }],
      [r.scope, { ...q, runId: bad }],
      [r.scope, { ...q, runId: layoutRun }],
      [r.scope, { ...q, runId: old }],
      [r.scope, { ...q, runId: randomUUID() }],
    ] as const) {
      expect(await readSizeRunPrompt(pool, scope, qq)).toBeNull();
    }
  });
});

describe("generateRoomLayout (DB)", () => {
  it("ok: one layout run, one generated audit row without text, no lease left, nothing written to the layout", async () => {
    const r = await room();
    const sizeRun = await recordRun(pool, r.scope, base(r));
    const before = await layoutState(r.roomId);
    const out = await gen(r, sizeRun);
    expect(out).toMatchObject({ ok: true, value: { baseVersion: 2, grid: { w: 10, h: 8 } } });
    if (!out.ok) throw new Error("unreachable");
    const rows = (await runs(r.orgId)).filter((x) => x.step === "layout");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: out.value.runId,
      outcome: "ok",
      summary: "Two desks and a door",
      prompt: PROMPT,
    });
    const a = (await audits(r.orgId)).filter((x) => x.entity_id === out.value.runId);
    expect(a).toHaveLength(1);
    expect(a[0].action).toBe("ai_layout.generated");
    const all = JSON.stringify(
      (await run("select meta from audit_log where org_id = $1", [r.orgId])).rows,
    );
    for (const s of ["PROMPT-SENTINEL", "TRIED-SENTINEL", "Two desks"])
      expect(all).not.toContain(s);
    expect(await leases(r.orgId)).toBe(0);
    expect(await layoutState(r.roomId)).toBe(before);
  });

  it("the room changes while the lease is held -> 409 layout_stale, a refused run, no lease", async () => {
    const r = await room();
    const sizeRun = await recordRun(pool, r.scope, base(r));
    const d = deps(async () => {
      await run("update rooms set layout_version = layout_version + 1, grid_w = 14 where id = $1", [
        r.roomId,
      ]);
    });
    expect(await gen(r, sizeRun, d)).toEqual({ ok: false, status: 409, code: "layout_stale" });
    const rows = (await runs(r.orgId)).filter((x) => x.step === "layout");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ outcome: "provider_error", reason: "layout_stale" });
    const a = (await audits(r.orgId)).find((x) => x.entity_id === rows[0].id)!;
    expect(a.action).toBe("ai_layout.refused");
    expect(a.meta).toMatchObject({ code: "layout_stale" });
    expect(await leases(r.orgId)).toBe(0);
  });

  it("a seat with an occupant -> room_occupied; no layout run, no lease", async () => {
    const r = await room();
    const sizeRun = await recordRun(pool, r.scope, base(r));
    const member = await addMember(pool, r.orgId);
    await addSeat(pool, r.orgId, r.roomId, "C302", 2, { occupantId: member });
    expect(await gen(r, sizeRun)).toEqual({ ok: false, status: 409, code: "room_occupied" });
    expect((await runs(r.orgId)).filter((x) => x.step === "layout")).toHaveLength(0);
    expect(await leases(r.orgId)).toBe(0);
  });
});

describe("recordLayoutRun (DB)", () => {
  it("a failing audit insert leaves no run row", async () => {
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
      recordLayoutRun(failing, r.scope, base(r, { step: "layout" }), {
        layoutVersion: 2,
        w: 10,
        h: 8,
      }),
    ).rejects.toThrow("audit down");
    expect(await runs(r.orgId)).toHaveLength(0);
  });
});
