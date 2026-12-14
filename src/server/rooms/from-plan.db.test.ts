import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLAN_IMAGE_LIMITS } from "@/lib/validate/plan-image";
import { validateStaticImage } from "@/lib/validate/static-image";
import { recordRun } from "@/server/layout-ai/runs";
import { readSizeRun } from "@/server/layout-ai/runs";
import { addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { pngOf } from "@/test/photo-fixtures";
import { createRoomFromPlan } from "./from-plan";
import { deleteRoom } from "./rooms";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const stripped = (() => {
  const v = validateStaticImage(pngOf(40, 30), "image/png", PLAN_IMAGE_LIMITS);
  if (!v.ok) throw new Error("fixture");
  return Buffer.from(v.bytes);
})();
const IMG = {
  mime: "image/png",
  width: 40,
  height: 30,
  bytes: stripped,
  sha256: createHash("sha256").update(stripped).digest(),
};
const ROOM = (code: string, name = "Phòng họp") => ({ code, name, description: null, floor: null });
const SUGGEST = { code: "C-77", name: "Phòng họp", w: 12, h: 9 };

type World = ReturnType<typeof newOrg> & { sub: string; roomId: string; runId: string };

/** A suggest run as SIM-119.7 records it: size/ok run on the reserved id, image sha, audit with newRoom + suggest. */
async function world(
  over: { sha?: Buffer | null; sub?: string; suggest?: typeof SUGGEST | null } = {},
): Promise<World> {
  const o = newOrg();
  const sub = over.sub ?? randomUUID();
  const roomId = randomUUID();
  const runId = await recordRun(pool, o.scope, {
    roomId,
    roomCode: null,
    actorSub: sub,
    step: "size",
    prompt: "PROMPT-SENTINEL",
    provider: "anthropic",
    model: "m",
    outcome: "ok",
    reason: null,
    summary: null,
    image: over.sha === null ? null : { sha256: over.sha ?? IMG.sha256, width: 40, height: 30 },
    newRoom: { suggest: over.suggest === undefined ? SUGGEST : over.suggest },
  });
  return { ...o, sub, roomId, runId };
}
const go = (
  w: World,
  code = "C-77",
  over: Partial<{ sub: string; img: typeof IMG; scope: World["scope"] }> = {},
) =>
  createRoomFromPlan(
    pool,
    over.scope ?? w.scope,
    over.sub ?? w.sub,
    { runId: w.runId, roomId: w.roomId, room: ROOM(code), w: 12, h: 9 },
    over.img ?? IMG,
  );
const n = async (sql: string, v: unknown[]) =>
  (await pool.query(`select count(*)::int as n from ${sql}`, v)).rows[0].n as number;
const counts = async (w: World) => ({
  rooms: await n("rooms where org_id = $1", [w.orgId]),
  images: await n("room_plan_image where org_id = $1", [w.orgId]),
  audits: await n("audit_log where org_id = $1", [w.orgId]),
});
const age = (w: World, minutes: number) =>
  pool.query(
    "update ai_layout_runs set created_at = now() - make_interval(mins => $2) where org_id = $1",
    [w.orgId, minutes],
  );
const audit = async (w: World, action: string) =>
  (
    await pool.query(
      "select actor_sub, entity, entity_id, meta from audit_log where org_id = $1 and action = $2",
      [w.orgId, action],
    )
  ).rows;

describe("createRoomFromPlan (db)", () => {
  it("creates the room with the reserved id, the server's grid size and image v1, plus two audit rows", async () => {
    const w = await world();
    const before = await counts(w);
    const r = await go(w);
    expect(r).toMatchObject({
      ok: true,
      created: true,
      value: {
        room: { id: w.roomId, code: "C-77", name: "Phòng họp" },
        grid: { w: 12, h: 9 },
        planImage: { width: 40, height: 30, opacity: 40, version: 1 },
      },
    });
    const room = (
      await pool.query("select grid_w, grid_h, layout_version from rooms where id = $1", [w.roomId])
    ).rows[0];
    expect(room).toEqual({ grid_w: 12, grid_h: 9, layout_version: 1 });
    const image = (
      await pool.query("select sha256, size_bytes from room_plan_image where room_id = $1", [
        w.roomId,
      ])
    ).rows[0];
    expect(Buffer.compare(image.sha256, IMG.sha256)).toBe(0);
    expect(image.size_bytes).toBe(stripped.length);
    expect(await counts(w)).toEqual({ rooms: 1, images: 1, audits: before.audits + 2 });
    const [created] = await audit(w, "room.create");
    expect(created).toMatchObject({ actor_sub: w.sub, entity: "room", entity_id: w.roomId });
    expect(created.meta).toEqual({
      code: "C-77",
      source: "floor_plan",
      runId: w.runId,
      w: 12,
      h: 9,
      kept: { code: true, name: true, size: true },
    });
    const [set] = await audit(w, "room.plan_image_set");
    expect(set.meta).toEqual({ width: 40, height: 30, size: stripped.length });
    expect(JSON.stringify([created.meta, set.meta])).not.toContain("PROMPT-SENTINEL");
  });

  it("kept flags: edited code and name -> false, same size -> true", async () => {
    const w = await world();
    const r = await createRoomFromPlan(
      pool,
      w.scope,
      w.sub,
      { runId: w.runId, roomId: w.roomId, room: ROOM("OTHER", "Other"), w: 12, h: 9 },
      IMG,
    );
    expect(r.ok).toBe(true);
    const [created] = await audit(w, "room.create");
    expect(created.meta.kept).toEqual({ code: false, name: false, size: true });
  });

  it("an edited size is stored and audited; kept.size false, kept.size true when it equals the suggestion", async () => {
    const w = await world();
    const r = await createRoomFromPlan(
      pool,
      w.scope,
      w.sub,
      { runId: w.runId, roomId: w.roomId, room: ROOM("C-77"), w: 20, h: 15 },
      IMG,
    );
    expect(r).toMatchObject({ ok: true, value: { grid: { w: 20, h: 15 } } });
    const row = (await pool.query("select grid_w, grid_h from rooms where id = $1", [w.roomId]))
      .rows[0];
    expect(row).toEqual({ grid_w: 20, grid_h: 15 });
    const [created] = await audit(w, "room.create");
    expect(created.meta).toMatchObject({
      w: 20,
      h: 15,
      kept: { code: true, name: true, size: false },
    });
  });

  it("the run's data comes from the rows: a suggest without code keeps nothing for code", async () => {
    const w = await world({ suggest: { ...SUGGEST, code: "" } });
    await go(w);
    expect((await audit(w, "room.create"))[0].meta.kept.code).toBe(false);
  });

  it("a failure on the image insert or its audit leaves nothing", async () => {
    for (const fail of ["insert into room_plan_image", "room.plan_image_set"]) {
      const w = await world();
      const before = await counts(w);
      const wrapped = {
        connect: async () => {
          const c = await pool.connect();
          return {
            release: () => c.release(),
            query: (text: string, values?: unknown[]) => {
              const hit =
                fail === "room.plan_image_set" ? values?.includes(fail) : text.includes(fail);
              return hit ? Promise.reject(new Error("forced")) : c.query(text, values);
            },
          };
        },
        query: pool.query.bind(pool),
      };
      await expect(
        createRoomFromPlan(
          wrapped as never,
          w.scope,
          w.sub,
          { runId: w.runId, roomId: w.roomId, room: ROOM("C-77"), w: 12, h: 9 },
          IMG,
        ),
      ).rejects.toThrow("forced");
      expect(await counts(w)).toEqual(before);
      // the run is still unused: the retry works
      expect((await go(w)).ok).toBe(true);
    }
  });

  it("422 ai_run_invalid with nothing written: old, foreign, wrong room, no run, wrong step/outcome, existing room", async () => {
    const refused = { ok: false, status: 422, code: "ai_run_invalid" };
    const old = await world();
    await age(old, 61);
    const other = await world();
    const stranger = await world();
    const wrongRoom = await world();
    const cases: [World, () => ReturnType<typeof go>][] = [
      [old, () => go(old)],
      [other, () => go(other, "C-77", { sub: randomUUID() })],
      [stranger, () => go(stranger, "C-77", { scope: newOrg().scope })],
      [
        wrongRoom,
        () =>
          createRoomFromPlan(
            pool,
            wrongRoom.scope,
            wrongRoom.sub,
            { runId: wrongRoom.runId, roomId: randomUUID(), room: ROOM("C-77"), w: 12, h: 9 },
            IMG,
          ),
      ],
      [
        wrongRoom,
        () =>
          createRoomFromPlan(
            pool,
            wrongRoom.scope,
            wrongRoom.sub,
            { runId: randomUUID(), roomId: wrongRoom.roomId, room: ROOM("C-77"), w: 12, h: 9 },
            IMG,
          ),
      ],
    ];
    for (const [w, call] of cases) {
      const before = await counts(w);
      expect(await call()).toEqual(refused);
      expect(await counts(w)).toEqual(before);
    }
    // a layout run, a refused run and a run without the suggest audit row (an existing room's size run)
    const w = newOrg();
    const existing = await addRoom(pool, w.orgId, "EX1");
    const sub = randomUUID();
    const base = {
      roomCode: "EX1",
      actorSub: sub,
      prompt: "p",
      provider: "anthropic" as const,
      model: "m",
      reason: null,
      summary: null,
      image: { sha256: IMG.sha256, width: 40, height: 30 },
    };
    const runs = [
      await recordRun(pool, w.scope, { ...base, roomId: existing, step: "size", outcome: "ok" }),
      await recordRun(pool, w.scope, {
        ...base,
        roomId: randomUUID(),
        roomCode: null,
        step: "layout",
        summary: "s",
        outcome: "ok",
        newRoom: { suggest: SUGGEST },
      }),
      await recordRun(pool, w.scope, {
        ...base,
        roomId: randomUUID(),
        roomCode: null,
        step: "size",
        outcome: "prompt_invalid",
        reason: "x",
        newRoom: { suggest: null },
      }),
    ];
    for (const runId of runs) {
      const roomId = (await pool.query("select room_id from ai_layout_runs where id = $1", [runId]))
        .rows[0].room_id;
      const before = await n("rooms where org_id = $1", [w.orgId]);
      expect(
        await createRoomFromPlan(
          pool,
          w.scope,
          sub,
          { runId, roomId, room: ROOM("Z9"), w: 12, h: 9 },
          IMG,
        ),
      ).toEqual(refused);
      expect(await n("rooms where org_id = $1", [w.orgId])).toBe(before);
    }
  });

  it("a run at 59 minutes still works", async () => {
    const w = await world();
    await age(w, 59);
    expect((await go(w)).ok).toBe(true);
  });

  it("another image or a run without a sha -> 409 plan_image_changed, nothing written", async () => {
    const changed = { ok: false, status: 409, code: "plan_image_changed" };
    for (const [w, img] of [
      [await world(), { ...IMG, sha256: createHash("sha256").update("other").digest() }],
      [await world({ sha: null }), IMG],
    ] as const) {
      const before = await counts(w);
      expect(await go(w, "C-77", { img })).toEqual(changed);
      expect(await counts(w)).toEqual(before);
    }
  });

  it("a taken code -> 409 and nothing; the same run with another code then works; org B's code does not matter", async () => {
    const w = await world();
    await addRoom(pool, w.orgId, "TAKEN");
    const before = await counts(w);
    expect(await go(w, "TAKEN")).toEqual({ ok: false, status: 409, code: "room_code_taken" });
    expect(await counts(w)).toEqual(before);
    expect((await go(w, "FREE")).ok).toBe(true);
    const b = await world();
    await addRoom(pool, newOrg().orgId, "ELSEWHERE");
    expect((await go(b, "ELSEWHERE")).ok).toBe(true);
  });

  it("a repeat returns the room (200 path) with no new rows, even after the run expired", async () => {
    const w = await world();
    const first = await go(w);
    const before = await counts(w);
    await age(w, 61);
    const again = await go(w, "WHATEVER");
    expect(again).toMatchObject({ ok: true, created: false });
    expect(again.ok && again.value).toEqual(first.ok && first.value);
    expect(await counts(w)).toEqual(before);
  });

  it("a repeat by another actor, or after the room was deleted -> 422, nothing re-created", async () => {
    const w = await world();
    await go(w);
    const before = await counts(w);
    expect(await go(w, "C-77", { sub: randomUUID() })).toEqual({
      ok: false,
      status: 422,
      code: "ai_run_invalid",
    });
    expect(await counts(w)).toEqual(before);
    await deleteRoom(pool, w.scope, w.sub, w.roomId, true);
    const after = await counts(w);
    expect(await go(w)).toEqual({ ok: false, status: 422, code: "ai_run_invalid" });
    expect(await counts(w)).toEqual(after);
  });

  it("two concurrent confirms: one created, one repeat, one room and image", async () => {
    const w = await world();
    const rs = await Promise.all([go(w), go(w)]);
    expect(rs.map((r) => r.ok && r.created).sort()).toEqual([false, true]);
    expect(await counts(w)).toMatchObject({ rooms: 1, images: 1 });
    expect(await audit(w, "room.create")).toHaveLength(1);
  });

  it("the new room continues into generate: readSizeRun finds the run for the room and actor", async () => {
    const w = await world();
    await go(w);
    const run = await readSizeRun(pool, w.scope, { runId: w.runId, roomId: w.roomId, sub: w.sub });
    expect(run?.image?.sha256.equals(IMG.sha256)).toBe(true);
  });
});
