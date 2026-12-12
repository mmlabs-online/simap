import { randomUUID } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SeatSetCreateValue } from "@/lib/seat-sets/types";
import type { Direction } from "@/lib/sprites/types";
import type { OrgDrive } from "@/server/drive/drive";
import { addMember, assertTestDb, newOrg, testPool, waitForLockWait } from "@/test/db/fixtures";
import {
  getSeatSetImage,
  removeSeatSetImage,
  seatSetArtEtag,
  setSeatSetImage,
  type SeatSetArtDb,
} from "./art";
import { createSeatSet, updateSeatSet } from "./edit";
import { listSeatSets } from "./seat-sets";

vi.mock("server-only", () => ({}));

let pool: pg.Pool;
type Org = ReturnType<typeof newOrg>;
const SUB = randomUUID();
const bytes = new Uint8Array([1, 2, 3]);
const notFound = { ok: false, status: 404, code: "not_found" };
const changed = { ok: false, status: 409, code: "image_changed" };
const notAllowed = { ok: false, status: 422, code: "not_allowed" };

function makePng(w: number, h: number): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    );
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const hd = new Uint8Array(13);
  new DataView(hd.buffer).setUint32(0, w);
  new DataView(hd.buffer).setUint32(4, h);
  hd.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", hd),
    chunk("IDAT", new Uint8Array(deflateSync(Buffer.alloc((w * 4 + 1) * h)))),
    chunk("IEND", new Uint8Array(0)),
  ];
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** A fake OrgDrive that records calls; `onUpload` runs before the upload returns. */
function fakeDrive(onUpload?: (n: number) => Promise<void>, served: Uint8Array = makePng(64, 32)) {
  const calls: string[] = [];
  let n = 0;
  const drive: OrgDrive = {
    async uploadOrgFile(_org, f) {
      const mine = ++n;
      await onUpload?.(mine);
      calls.push(`upload:file_${mine}_abcdefghij`);
      return { id: `file_${mine}_abcdefghij`, size: f.bytes.length, mimeType: f.mimeType };
    },
    async getFile(id) {
      calls.push(`get:${id}`);
      return { bytes: served, contentType: "image/png" };
    },
    openFile: () => Promise.reject(new Error("not used")),
    async deleteFile(id) {
      calls.push(`delete:${id}`);
    },
  };
  return { calls, getDrive: () => drive };
}
type FD = ReturnType<typeof fakeDrive>;

const run = (sql: string, values: unknown[] = []) => pool.query(sql, values);
const full = (name: string, over: Partial<SeatSetCreateValue> = {}): SeatSetCreateValue => ({
  name,
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
  hidden: false,
  ...over,
});
async function seeded(): Promise<Org> {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
}
async function makeSet(o: Org, over: Partial<SeatSetCreateValue> = {}): Promise<string> {
  const r = await createSeatSet(pool, o.scope, SUB, full(`Set ${randomUUID().slice(0, 8)}`, over));
  if (!r.ok) throw new Error("create refused");
  return r.value.id;
}
const put = (o: Org, d: FD, id: string, role: "desk" | "chair", dir: Direction, db = pool) =>
  setSeatSetImage(db as SeatSetArtDb, d.getDrive, o.scope, SUB, id, role, dir, bytes);
const del = (o: Org, d: FD, id: string, role: "desk" | "chair", dir: Direction) =>
  removeSeatSetImage(pool, d.getDrive, o.scope, SUB, id, role, dir);
const row = async (o: Org, id: string, role: string, dir: string) =>
  (
    await run(
      "select * from seat_set_art where org_id = $1 and seat_set_id = $2 and role = $3 and dir = $4",
      [o.orgId, id, role, dir],
    )
  ).rows[0];
const audits = async (o: Org, action: string) =>
  (
    await run(
      "select entity, entity_id, meta from audit_log where org_id = $1 and action = $2 order by created_at, id",
      [o.orgId, action],
    )
  ).rows;
const both = () => {
  let arrived = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return async () => {
    if (++arrived === 2) release();
    await gate;
  };
};

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("seat set art (db)", () => {
  it("upload creates the row with version 1; DTO art.desk.n; listSeatSets shows it; audit seat_set.art_set with entity_id = set id", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    const d = fakeDrive();
    const r = await put(o, d, id, "desk", "n");
    expect(r).toMatchObject({ ok: true, value: { id } });
    if (!r.ok) throw new Error();
    expect(r.value.art!.desk.n).toEqual({ hasImage: true, imageVersion: 1 });
    expect(r.value.art!.chair.n).toEqual({ hasImage: false, imageVersion: 0 });
    expect((await row(o, id, "desk", "n")).drive_file_id).toBe("file_1_abcdefghij");
    const list = await listSeatSets(pool, o.scope);
    expect(list.value.sets.find((s) => s.id === id)!.art!.desk.n.hasImage).toBe(true);
    expect(await audits(o, "seat_set.art_set")).toEqual([
      { entity: "seat_set", entity_id: id, meta: { role: "desk", dir: "n", version: 1 } },
    ]);
  });

  it("replace deletes the old file (v2); remove nulls the id, bumps to v3, deletes the file, audits; a second remove writes no audit and no Drive call; re-upload gets v4", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    const d = fakeDrive();
    await put(o, d, id, "chair", "s");
    await put(o, d, id, "chair", "s");
    expect(d.calls).toContain("delete:file_1_abcdefghij");
    expect((await row(o, id, "chair", "s")).image_version).toBe(2);
    expect(await del(o, d, id, "chair", "s")).toEqual({ ok: true, value: null });
    const r = await row(o, id, "chair", "s");
    expect([r.drive_file_id, r.image_version]).toEqual([null, 3]);
    expect(d.calls).toContain("delete:file_2_abcdefghij");
    const before = d.calls.length;
    expect(await del(o, d, id, "chair", "s")).toEqual({ ok: true, value: null });
    expect(d.calls).toHaveLength(before);
    expect(await audits(o, "seat_set.art_remove")).toHaveLength(1);
    const again = await put(o, d, id, "chair", "s");
    if (!again.ok) throw new Error();
    expect(again.value.art!.chair.s).toEqual({ hasImage: true, imageVersion: 4 });
  });

  it("org B gets 404 on PUT, DELETE and GET for org A's set with art; no Drive upload; org A's row unchanged", async () => {
    const a = await seeded();
    const b = await seeded();
    const id = await makeSet(a);
    await put(a, fakeDrive(), id, "desk", "n");
    const d = fakeDrive();
    expect(await put(b, d, id, "desk", "n")).toEqual(notFound);
    expect(await del(b, d, id, "desk", "n")).toEqual(notFound);
    expect(await getSeatSetImage(pool, d.getDrive, b.scope, id, "desk", "n", null)).toEqual(
      notFound,
    );
    expect(d.calls).toEqual([]);
    expect((await row(a, id, "desk", "n")).image_version).toBe(1);
  });

  it("a role the set's mode does not use gives 422 not_allowed and no Drive call", async () => {
    const o = await seeded();
    const deskOnly = await makeSet(o, { mode: "desk", chairKey: null });
    const chairOnly = await makeSet(o, { mode: "chair", deskKey: null });
    const d = fakeDrive();
    expect(await put(o, d, deskOnly, "chair", "n")).toEqual(notAllowed);
    expect(await put(o, d, chairOnly, "desk", "n")).toEqual(notAllowed);
    expect(d.calls).toEqual([]);
    expect(await audits(o, "seat_set.art_set")).toEqual([]);
    const n = await run("select count(*)::int as n from seat_set_art where org_id = $1", [o.orgId]);
    expect(n.rows[0].n).toBe(0);
  });

  it("two concurrent uploads to one role/dir (no row yet): one ok, one 409 image_changed, the loser's file deleted", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    const d = fakeDrive(both());
    const rs = await Promise.all([put(o, d, id, "desk", "n"), put(o, d, id, "desk", "n")]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([changed]);
    const kept = (await row(o, id, "desk", "n")).drive_file_id;
    const lost = ["file_1_abcdefghij", "file_2_abcdefghij"].find((f) => f !== kept)!;
    expect(d.calls).toContain(`delete:${lost}`);
    expect((await row(o, id, "desk", "n")).image_version).toBe(1);
  });

  it("two concurrent uploads to one role/dir with an existing row: one ok, one 409", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    await put(o, fakeDrive(), id, "desk", "e");
    const d = fakeDrive(both());
    const rs = await Promise.all([put(o, d, id, "desk", "e"), put(o, d, id, "desk", "e")]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([changed]);
    expect((await row(o, id, "desk", "e")).image_version).toBe(2);
  });

  it("uploads to desk n and chair s at once both succeed", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    const d = fakeDrive(both());
    const rs = await Promise.all([put(o, d, id, "desk", "n"), put(o, d, id, "chair", "s")]);
    expect(rs.map((r) => r.ok)).toEqual([true, true]);
  });

  it("a mode change (desk_chair to desk, no seats) during a chair upload gives 409 image_changed and no file stored", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    const d = fakeDrive(async () => {
      const r = await updateSeatSet(pool, o.scope, SUB, id, { mode: "desk", chairKey: null });
      if (!r.ok) throw new Error(`refused ${JSON.stringify(r)}`);
    });
    expect(await put(o, d, id, "chair", "n")).toEqual(changed);
    expect(await row(o, id, "chair", "n")).toBeUndefined();
    expect(d.calls).toContain("delete:file_1_abcdefghij");
  });

  it("a rename or hide during the upload keeps the image", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    const d = fakeDrive(async () => {
      await updateSeatSet(pool, o.scope, SUB, id, { name: `Renamed ${randomUUID().slice(0, 8)}` });
      await updateSeatSet(pool, o.scope, SUB, id, { hidden: true });
    });
    expect(await put(o, d, id, "desk", "n")).toMatchObject({ ok: true });
    expect((await row(o, id, "desk", "n")).drive_file_id).toBe("file_1_abcdefghij");
  });

  it("updateSeatSet waits for an art write holding the set for share, then succeeds", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    let hold!: () => void;
    const held = new Promise<void>((r) => (hold = r));
    let reached!: () => void;
    const atInsert = new Promise<void>((r) => (reached = r));
    // The art tx pauses at its upsert, after it took the set `for share`.
    const slow = {
      query: (t: string, v?: unknown[]) => pool.query(t, v),
      connect: async () => {
        const c = await pool.connect();
        const query = c.query.bind(c) as (t: string, v?: unknown[]) => Promise<any>;
        (c as any).query = async (t: string, v?: unknown[]) => {
          if (/insert into seat_set_art/.test(t)) {
            reached();
            await held;
          }
          return query(t, v);
        };
        return c;
      },
    } as unknown as SeatSetArtDb;
    const art = put(o, fakeDrive(), id, "desk", "n", slow as unknown as typeof pool);
    let upd: ReturnType<typeof updateSeatSet> | undefined;
    try {
      // The `for share` select precedes the gated insert in the same tx, so the set is locked here.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error("art write never reached the gated insert")), 5000);
      });
      try {
        await Promise.race([atInsert, limit]);
      } finally {
        clearTimeout(timer);
      }
      upd = updateSeatSet(pool, o.scope, SUB, id, {
        name: `Waiting ${randomUUID().slice(0, 8)}`,
      });
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      hold();
      expect((await art).ok).toBe(true);
      expect((await upd).ok).toBe(true);
    } finally {
      // Always release the gate so the art client returns to the pool and `afterAll` cannot hang.
      hold();
      await Promise.allSettled(upd ? [art, upd] : [art]);
    }
  });

  it("art is kept when the mode changes (desk_chair to desk to desk_chair, no seats): chair rows survive and reappear in the DTO", async () => {
    const o = await seeded();
    const id = await makeSet(o);
    await put(o, fakeDrive(), id, "chair", "w");
    const toDesk = await updateSeatSet(pool, o.scope, SUB, id, { mode: "desk", chairKey: null });
    expect(toDesk).toMatchObject({ ok: true });
    expect((await row(o, id, "chair", "w")).drive_file_id).not.toBeNull();
    const back = await updateSeatSet(pool, o.scope, SUB, id, {
      mode: "desk_chair",
      chairKey: "chair.office",
    });
    if (!back.ok) throw new Error(JSON.stringify(back));
    expect(back.value.art!.chair.w).toEqual({ hasImage: true, imageVersion: 1 });
  });

  it("get returns the bytes with the ETag; If-None-Match answers 304 before any Drive call; a hidden set's art is served; a removed image gives 404", async () => {
    const o = await seeded();
    const id = await makeSet(o, { hidden: true });
    const d = fakeDrive();
    await put(o, d, id, "desk", "n");
    const etag = seatSetArtEtag(o.scope, id, "desk", "n", 1);
    expect(etag).toMatch(new RegExp(`^"set-${id}-desk-n-1-[0-9a-f]{12}"$`));
    const g = await getSeatSetImage(pool, d.getDrive, o.scope, id, "desk", "n", null);
    expect(g).toMatchObject({ ok: true, value: { kind: "bytes", etag } });
    const before = d.calls.length;
    expect(await getSeatSetImage(pool, d.getDrive, o.scope, id, "desk", "n", etag)).toEqual({
      ok: true,
      value: { kind: "not_modified", etag },
    });
    expect(d.calls).toHaveLength(before);
    await del(o, d, id, "desk", "n");
    expect(await getSeatSetImage(pool, d.getDrive, o.scope, id, "desk", "n", null)).toEqual(
      notFound,
    );
  });

  it("a refused upload (role not used) writes nothing and makes no Drive call", async () => {
    const o = await seeded();
    const id = await makeSet(o, { mode: "desk", chairKey: null });
    const d = fakeDrive();
    await put(o, d, id, "chair", "n");
    expect(d.calls).toEqual([]);
    expect(
      (
        await run("select 1 from audit_log where org_id = $1 and action like 'seat_set.art%'", [
          o.orgId,
        ])
      ).rows,
    ).toEqual([]);
  });
});
