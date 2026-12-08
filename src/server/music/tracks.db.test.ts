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
