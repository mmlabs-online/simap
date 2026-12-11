import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { libraryBytesUsed, trackById } from "./tracks";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function insertTrack(
  orgId: string,
  o: { sizeBytes?: number; hidden?: boolean; title?: string; artist?: string | null } = {},
): Promise<string> {
  const sub = randomUUID();
  const r = await pool.query(
    `insert into music_tracks (org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
       licence_confirmed_by, licence_confirmed_at, uploaded_by, hidden)
     values ($1, $2, $3, 'mp3', 1000, $4, $5, $6, $7, now(), $7, $8) returning id`,
    [
      orgId,
      o.title ?? "Track",
      o.artist ?? null,
      o.sizeBytes ?? 1000,
      `drive${randomUUID().replaceAll("-", "")}`,
      "b".repeat(64),
      sub,
      o.hidden ?? false,
    ],
  );
  return r.rows[0].id;
}

const tombstone = (id: string) =>
  pool.query("update music_tracks set deleted_at = now(), deleted_by = uploaded_by where id = $1", [
    id,
  ]);

describe("libraryBytesUsed", () => {
  it("is 0 for an empty org", async () => {
    expect(await libraryBytesUsed(pool, newOrg().scope)).toBe(0);
  });

  it("sums every track including hidden ones", async () => {
    const o = newOrg();
    await insertTrack(o.orgId, { sizeBytes: 100 });
    await insertTrack(o.orgId, { sizeBytes: 250, hidden: true });
    expect(await libraryBytesUsed(pool, o.scope)).toBe(350);
  });

  it("excludes tombstoned tracks (hidden still counted)", async () => {
    const o = newOrg();
    await insertTrack(o.orgId, { sizeBytes: 100, hidden: true });
    const gone = await insertTrack(o.orgId, { sizeBytes: 250 });
    await tombstone(gone);
    expect(await libraryBytesUsed(pool, o.scope)).toBe(100);
  });

  it("ignores other orgs", async () => {
    const a = newOrg();
    const b = newOrg();
    await insertTrack(a.orgId, { sizeBytes: 100 });
    await insertTrack(b.orgId, { sizeBytes: 7 });
    expect(await libraryBytesUsed(pool, a.scope)).toBe(100);
  });

  it("returns a number above 2^31 exactly (bigint)", async () => {
    const o = newOrg();
    await insertTrack(o.orgId, { sizeBytes: 1_073_741_824 });
    await insertTrack(o.orgId, { sizeBytes: 2_000_000_001 });
    expect(await libraryBytesUsed(pool, o.scope)).toBe(3_073_741_825);
  });
});

describe("trackById", () => {
  it("returns the record", async () => {
    const o = newOrg();
    const id = await insertTrack(o.orgId, { title: "Sóng gió", artist: "Jack" });
    const t = await trackById(pool, o.scope, id);
    expect(t).toMatchObject({
      id,
      title: "Sóng gió",
      artist: "Jack",
      format: "mp3",
      durationMs: 1000,
      sizeBytes: 1000,
      hidden: false,
      etag: "b".repeat(64),
    });
    expect(t!.driveFileId).toMatch(/^drive/);
    expect(new Date(t!.uploadedAt).getTime()).toBeGreaterThan(0);
  });

  it("is null for an unknown id", async () => {
    expect(await trackById(pool, newOrg().scope, randomUUID())).toBeNull();
  });

  it("is null for another org's track", async () => {
    const a = newOrg();
    const b = newOrg();
    const id = await insertTrack(a.orgId);
    expect(await trackById(pool, b.scope, id)).toBeNull();
  });

  it("returns a hidden track with hidden true", async () => {
    const o = newOrg();
    const id = await insertTrack(o.orgId, { hidden: true });
    expect((await trackById(pool, o.scope, id))?.hidden).toBe(true);
  });

  it("is null for a non-canonical id without querying", async () => {
    const calls: string[] = [];
    const spy = {
      query: async (t: string) => {
        calls.push(t);
        return { rows: [] };
      },
    };
    expect(await trackById(spy, newOrg().scope, "not-a-uuid")).toBeNull();
    expect(await trackById(spy, newOrg().scope, "' or true --")).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("music_tracks tombstone", () => {
  const tombstone = (id: string, at: string | null, by: string | null) =>
    pool.query("update music_tracks set deleted_at = $2, deleted_by = $3 where id = $1", [
      id,
      at,
      by,
    ]);

  it("a new track has deleted_at and deleted_by null", async () => {
    const id = await insertTrack(newOrg().orgId);
    const r = await pool.query("select deleted_at, deleted_by from music_tracks where id = $1", [
      id,
    ]);
    expect(r.rows[0]).toEqual({ deleted_at: null, deleted_by: null });
  });

  it("refuses deleted_at without deleted_by (23514)", async () => {
    const id = await insertTrack(newOrg().orgId);
    await expect(tombstone(id, new Date().toISOString(), null)).rejects.toMatchObject({
      code: "23514",
      constraint: "music_tracks_deleted_check",
    });
  });

  it("refuses deleted_by without deleted_at (23514)", async () => {
    const id = await insertTrack(newOrg().orgId);
    await expect(tombstone(id, null, randomUUID())).rejects.toMatchObject({
      code: "23514",
      constraint: "music_tracks_deleted_check",
    });
  });

  it("accepts both set and keeps title, artist, uploader and licence fields", async () => {
    const id = await insertTrack(newOrg().orgId, { title: "Sóng gió", artist: "Jack" });
    const by = randomUUID();
    await tombstone(id, new Date().toISOString(), by);
    const r = await pool.query("select * from music_tracks where id = $1", [id]);
    const row = r.rows[0];
    expect(row.deleted_at).toBeInstanceOf(Date);
    expect(row.deleted_by).toBe(by);
    expect(row.title).toBe("Sóng gió");
    expect(row.artist).toBe("Jack");
    expect(row.uploaded_by).toBe(row.licence_confirmed_by);
    expect(row.licence_confirmed_at).toBeInstanceOf(Date);
  });

  it("a tombstoned track still cannot be deleted (55000)", async () => {
    const id = await insertTrack(newOrg().orgId);
    await tombstone(id, new Date().toISOString(), randomUUID());
    await expect(pool.query("delete from music_tracks where id = $1", [id])).rejects.toMatchObject({
      code: "55000",
    });
  });
});

describe("music_tracks source", () => {
  const sourceOf = async (id: string) =>
    (await pool.query("select source from music_tracks where id = $1", [id])).rows[0].source;

  it("an insert without source gets 'admin'", async () => {
    expect(await sourceOf(await insertTrack(newOrg().orgId))).toBe("admin");
  });

  it("accepts 'lounge'", async () => {
    const id = await insertTrack(newOrg().orgId);
    await pool.query("update music_tracks set source = 'lounge' where id = $1", [id]);
    expect(await sourceOf(id)).toBe("lounge");
  });

  it("refuses other values (23514)", async () => {
    const id = await insertTrack(newOrg().orgId);
    await expect(
      pool.query("update music_tracks set source = 'guest' where id = $1", [id]),
    ).rejects.toMatchObject({ code: "23514", constraint: "music_tracks_source_check" });
  });
});

describe("trackById tombstone", () => {
  it("is null for a tombstoned track and still finds a live one", async () => {
    const o = newOrg();
    const live = await insertTrack(o.orgId);
    const gone = await insertTrack(o.orgId);
    await tombstone(gone);
    expect(await trackById(pool, o.scope, gone)).toBeNull();
    expect((await trackById(pool, o.scope, live))?.id).toBe(live);
  });
});
