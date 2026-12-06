import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readLookOptions } from "./look-options";

vi.mock("server-only", () => ({}));

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const upload = (org: string, version: number) =>
  pool.query(
    `insert into wardrobe_items (org_id, slot, image_drive_file_id, image_version, name, sort)
     values ($1, 'face', 'file_look_abcdefghij', $2, 'Mask', 99)`,
    [org, version],
  );

describe("readLookOptions items (db)", () => {
  it("imageVersion = image_version for an uploaded row, null for builtin; other orgs' rows are absent", async () => {
    const a = newOrg();
    const b = newOrg();
    await addMember(pool, a.orgId);
    await addMember(pool, b.orgId);
    await upload(a.orgId, 3);
    await upload(b.orgId, 7);
    const items = (await readLookOptions(pool, a.scope)).items;
    const uploaded = items.filter((i) => i.builtinKey === null);
    expect(uploaded.map((i) => i.imageVersion)).toEqual([3]);
    expect(items.filter((i) => i.builtinKey !== null).every((i) => i.imageVersion === null)).toBe(
      true,
    );
    expect(items.some((i) => i.imageVersion === 7)).toBe(false);
  });
});
