import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { foldText } from "@/lib/search/fold";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { listMentionable } from "./mentionable";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

/** Adds a member and sets its name, status and photo by SQL. */
async function member(orgId: string, name: string, status = "active") {
  const id = await addMember(pool, orgId);
  await pool.query("update members set display_name = $2, status = $3 where id = $1", [
    id,
    name,
    status,
  ]);
  return id;
}
const find = async (o: ReturnType<typeof newOrg>, q: string) =>
  (await listMentionable(pool, o.scope, foldText(q))).map((m) => m.displayName);

describe("listMentionable", () => {
  it("other org and deactivated members are excluded", async () => {
    const o = newOrg();
    const other = newOrg();
    await member(o.orgId, "An Active");
    await member(o.orgId, "An Gone", "deactivated");
    await member(other.orgId, "An Elsewhere");
    expect(await find(o, "an")).toEqual(["An Active"]);
  });

  it("JSON keys are exactly id, displayName, pixelLook, hasPhoto, photoVersion", async () => {
    const o = newOrg();
    const id = await member(o.orgId, "Key Check");
    await pool.query(
      "update members set employee_code = 'E1', photo_drive_file_id = 'abcdefghij1', photo_version = 3 where id = $1",
      [id],
    );
    const [m] = await listMentionable(pool, o.scope, "");
    expect(Object.keys(m!).sort()).toEqual([
      "displayName",
      "hasPhoto",
      "id",
      "photoVersion",
      "pixelLook",
    ]);
    expect(m).toMatchObject({ id, hasPhoto: true, photoVersion: 3, pixelLook: null });
  });

  it("folds case and diacritics: do finds Đỗ, AN finds an", async () => {
    const o = newOrg();
    await member(o.orgId, "Đỗ Minh");
    await member(o.orgId, "an");
    expect(await find(o, "do")).toEqual(["Đỗ Minh"]);
    expect(await find(o, "AN")).toEqual(["an"]);
  });

  it("orders prefix, then word start, then contains; alphabetical in a tier", async () => {
    const o = newOrg();
    for (const n of ["Thanh", "Nguyễn Văn Anh", "Anh Bình", "Anh An", "Hoàng Anh"]) {
      await member(o.orgId, n);
    }
    expect(await find(o, "anh")).toEqual([
      "Anh An",
      "Anh Bình",
      "Hoàng Anh",
      "Nguyễn Văn Anh",
      "Thanh",
    ]);
  });

  it("caps at 8 and an empty q gives the first 8 alphabetically", async () => {
    const o = newOrg();
    for (let i = 9; i >= 0; i--) await member(o.orgId, `M${i}`);
    expect(await find(o, "")).toEqual(["M0", "M1", "M2", "M3", "M4", "M5", "M6", "M7"]);
  });

  it("% and _ in q are literal", async () => {
    const o = newOrg();
    await member(o.orgId, "A_B");
    await member(o.orgId, "AxB");
    await member(o.orgId, "100%");
    expect(await find(o, "a_b")).toEqual(["A_B"]);
    expect(await find(o, "%")).toEqual(["100%"]);
  });
});
