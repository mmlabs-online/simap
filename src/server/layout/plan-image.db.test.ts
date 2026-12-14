import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deleteRoom } from "@/server/rooms/rooms";
import { getRoomLayout } from "./layout";
import {
  loadPlanImageForAi,
  readPlanImage,
  removePlanImage,
  setPlanImage,
  setPlanOpacity,
} from "./plan-image";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;
const images = (orgId: string, roomId: string) =>
  count("room_plan_image where org_id = $1 and room_id = $2", [orgId, roomId]);
const audits = (orgId: string, action?: string) =>
  count("audit_log where org_id = $1 and ($2::text is null or action = $2)", [
    orgId,
    action ?? null,
  ]);
const img = (n = 1, extra: Partial<{ mime: string; width: number; height: number }> = {}) => ({
  mime: "image/png",
  width: 40,
  height: 30,
  bytes: Buffer.from(`plan-image-bytes-${n}`),
  ...extra,
});
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function world() {
  const o = newOrg();
  const roomId = await addRoom(pool, o.orgId, "P1");
  return { ...o, roomId, sub: randomUUID() };
}
const ok = <T>(r: { ok: boolean; value?: T }) => {
  if (!r.ok) throw new Error("expected ok");
  return r.value as T;
};

describe("room plan image (db)", () => {
  it("first PUT stores version 1, opacity 40, sha = sha256(bytes), uploaded_by = sub", async () => {
    const w = await world();
    const i = img();
    expect(ok(await setPlanImage(pool, w.scope, w.sub, w.roomId, i))).toEqual({
      width: 40,
      height: 30,
      opacity: 40,
      version: 1,
    });
    const row = await one("select * from room_plan_image where org_id = $1", [w.orgId]);
    expect(row.room_id).toBe(w.roomId);
    expect(row.uploaded_by).toBe(w.sub);
    expect(row.size_bytes).toBe(i.bytes.length);
    expect(Buffer.from(row.sha256).toString("hex")).toBe(sha(i.bytes));
    expect(Buffer.compare(row.bytes, i.bytes)).toBe(0);
  });

  it("replace bumps the version, keeps the opacity, one row, one more audit row", async () => {
    const w = await world();
    await setPlanImage(pool, w.scope, w.sub, w.roomId, img(1));
    ok(await setPlanOpacity(pool, w.scope, w.roomId, 70));
    const second = img(2, { mime: "image/jpeg", width: 7, height: 9 });
    expect(ok(await setPlanImage(pool, w.scope, w.sub, w.roomId, second))).toEqual({
      width: 7,
      height: 9,
      opacity: 70,
      version: 2,
    });
    expect(await images(w.orgId, w.roomId)).toBe(1);
    const row = await one(
      "select mime, sha256, size_bytes from room_plan_image where org_id = $1",
      [w.orgId],
    );
    expect(row.mime).toBe("image/jpeg");
    expect(Buffer.from(row.sha256).toString("hex")).toBe(sha(second.bytes));
    expect(await audits(w.orgId, "room.plan_image_set")).toBe(2);
  });

  it("two concurrent PUTs on a room without an image both succeed (10 rounds)", async () => {
    for (let i = 0; i < 10; i++) {
      const w = await world();
      const [a, b] = await Promise.all([
        setPlanImage(pool, w.scope, w.sub, w.roomId, img(1)),
        setPlanImage(pool, w.scope, w.sub, w.roomId, img(2)),
      ]);
      expect([a.ok, b.ok]).toEqual([true, true]);
      expect(await images(w.orgId, w.roomId)).toBe(1);
      expect(
        (await one("select version from room_plan_image where org_id = $1", [w.orgId])).version,
      ).toBe(2);
    }
  });

  it("audit meta is exactly width, height, size; entity room; actor sub; PATCH writes none", async () => {
    const w = await world();
    const i = img();
    await setPlanImage(pool, w.scope, w.sub, w.roomId, i);
    const row = await one(
      "select * from audit_log where org_id = $1 and action = 'room.plan_image_set'",
      [w.orgId],
    );
    expect(row.meta).toEqual({ width: 40, height: 30, size: i.bytes.length });
    expect(row.entity).toBe("room");
    expect(row.entity_id).toBe(w.roomId);
    expect(row.actor_sub).toBe(w.sub);
    const before = await audits(w.orgId);
    ok(await setPlanOpacity(pool, w.scope, w.roomId, 20));
    expect(await audits(w.orgId)).toBe(before);
  });

  it("read: a matching If-None-Match is not_modified and reads no bytes; a stale tag returns the bytes", async () => {
    const w = await world();
    const i = img();
    await setPlanImage(pool, w.scope, w.sub, w.roomId, i);
    const log: string[] = [];
    const rec = {
      query: (text: string, values: unknown[]) => {
        log.push(text);
        return pool.query(text, values);
      },
    };
    const etag = `"${sha(i.bytes)}"`;
    expect(ok(await readPlanImage(rec, w.scope, w.roomId, etag))).toEqual({
      kind: "not_modified",
      etag,
    });
    expect(log.some((t) => /select bytes/i.test(t))).toBe(false);
    const r = ok<any>(await readPlanImage(rec, w.scope, w.roomId, '"stale"'));
    expect(r.kind).toBe("bytes");
    expect(r.mime).toBe("image/png");
    expect(r.etag).toBe(etag);
    expect(Buffer.compare(r.bytes, i.bytes)).toBe(0);
  });

  it("PATCH sets the opacity without a version bump; DELETE removes the row and audits", async () => {
    const w = await world();
    const i = img();
    await setPlanImage(pool, w.scope, w.sub, w.roomId, i);
    expect(ok(await setPlanOpacity(pool, w.scope, w.roomId, 0))).toMatchObject({
      opacity: 0,
      version: 1,
    });
    expect(await removePlanImage(pool, w.scope, w.sub, w.roomId)).toEqual({
      ok: true,
      value: null,
    });
    expect(await images(w.orgId, w.roomId)).toBe(0);
    const row = await one(
      "select meta from audit_log where org_id = $1 and action = 'room.plan_image_remove'",
      [w.orgId],
    );
    expect(row.meta).toEqual({ width: 40, height: 30, size: i.bytes.length });
  });

  it("another org's scope gets 404 on all four operations and writes nothing", async () => {
    const w = await world();
    const other = newOrg();
    await setPlanImage(pool, w.scope, w.sub, w.roomId, img());
    const nf = { ok: false, status: 404, code: "not_found" };
    expect(await setPlanImage(pool, other.scope, w.sub, w.roomId, img(2))).toEqual(nf);
    expect(await readPlanImage(pool, other.scope, w.roomId, null)).toEqual(nf);
    expect(await setPlanOpacity(pool, other.scope, w.roomId, 10)).toEqual(nf);
    expect(await removePlanImage(pool, other.scope, w.sub, w.roomId)).toEqual(nf);
    expect(await images(w.orgId, w.roomId)).toBe(1);
    expect(await audits(w.orgId)).toBe(1);
    expect(await audits(other.orgId)).toBe(0);
    expect(
      await one("select version, opacity from room_plan_image where org_id = $1", [w.orgId]),
    ).toEqual({ version: 1, opacity: 40 });
  });

  it("no image is 404 on read, opacity and remove; an unknown room is 404 on set with no audit row", async () => {
    const w = await world();
    const nf = { ok: false, status: 404, code: "not_found" };
    expect(await readPlanImage(pool, w.scope, w.roomId, null)).toEqual(nf);
    expect(await setPlanOpacity(pool, w.scope, w.roomId, 10)).toEqual(nf);
    expect(await removePlanImage(pool, w.scope, w.sub, w.roomId)).toEqual(nf);
    expect(await setPlanImage(pool, w.scope, w.sub, randomUUID(), img())).toEqual(nf);
    expect(await audits(w.orgId)).toBe(0);
  });

  it("a disabled room accepts a plan image", async () => {
    const w = await world();
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      w.roomId,
      w.sub,
    ]);
    expect(ok(await setPlanImage(pool, w.scope, w.sub, w.roomId, img()))).toMatchObject({
      version: 1,
    });
  });

  it("deleteRoom removes the image in its transaction (empty and forced); another room's image stays", async () => {
    const w = await world();
    const other = await addRoom(pool, w.orgId, "P2");
    await setPlanImage(pool, w.scope, w.sub, w.roomId, img());
    await setPlanImage(pool, w.scope, w.sub, other, img(2));
    expect(await deleteRoom(pool, w.scope, w.sub, w.roomId, false)).toEqual({
      ok: true,
      value: null,
    });
    expect(await images(w.orgId, w.roomId)).toBe(0);
    expect(await images(w.orgId, other)).toBe(1);
    const member = await addMember(pool, w.orgId);
    await addSeat(pool, w.orgId, other, "P2", 1, { occupantId: member });
    expect(await deleteRoom(pool, w.scope, w.sub, other, true)).toEqual({ ok: true, value: null });
    expect(await images(w.orgId, other)).toBe(0);
  });

  it("getRoomLayout: admin gets planImage null or the exact metadata; manager and user have no key", async () => {
    const w = await world();
    const get = async (tier: "admin" | "manager" | "user") =>
      ok<Record<string, unknown>>(
        await getRoomLayout(pool as never, w.scope, w.sub, w.roomId, tier),
      );
    expect((await get("admin")).planImage).toBeNull();
    await setPlanImage(pool, w.scope, w.sub, w.roomId, img());
    const admin = await get("admin");
    expect(admin.planImage).toEqual({ width: 40, height: 30, opacity: 40, version: 1 });
    expect(Object.keys(admin.planImage as object).sort()).toEqual([
      "height",
      "opacity",
      "version",
      "width",
    ]);
    for (const tier of ["manager", "user"] as const) {
      expect("planImage" in (await get(tier))).toBe(false);
    }
  });
});

describe("loadPlanImageForAi (db)", () => {
  it("a matching version returns bytes, media type, size and the sha256 of the bytes; other versions and no image give null", async () => {
    const w = await world();
    expect(await loadPlanImageForAi(pool, w.scope, w.roomId, 1)).toBeNull();
    const i = img();
    ok(await setPlanImage(pool, w.scope, w.sub, w.roomId, i));
    const got = await loadPlanImageForAi(pool, w.scope, w.roomId, 1);
    expect(got).toMatchObject({ version: 1, mediaType: "image/png", width: 40, height: 30 });
    expect(got!.bytes.equals(i.bytes)).toBe(true);
    expect(got!.sha256).toHaveLength(32);
    expect(got!.sha256.toString("hex")).toBe(sha(i.bytes));
    expect(await loadPlanImageForAi(pool, w.scope, w.roomId, 2)).toBeNull();
    ok(await setPlanImage(pool, w.scope, w.sub, w.roomId, img(2)));
    expect(await loadPlanImageForAi(pool, w.scope, w.roomId, 1)).toBeNull();
    expect((await loadPlanImageForAi(pool, w.scope, w.roomId, 2))!.version).toBe(2);
  });

  it("another org's scope with this room's id gets null", async () => {
    const w = await world();
    ok(await setPlanImage(pool, w.scope, w.sub, w.roomId, img()));
    const other = newOrg();
    expect(await loadPlanImageForAi(pool, other.scope, w.roomId, 1)).toBeNull();
  });
});
