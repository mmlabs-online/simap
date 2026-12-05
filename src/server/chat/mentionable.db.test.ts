import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { foldText } from "@/lib/search/fold";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { derivedCharacter } from "@/lib/character-look/resolve";
import { readLookOptions } from "@/server/character-options/look-options";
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

  it("JSON keys are exactly id, displayName, character, hasPhoto, photoVersion; no pixelLook key", async () => {
    const o = newOrg();
    const id = await member(o.orgId, "Key Check");
    await pool.query(
      "update members set employee_code = 'E1', photo_drive_file_id = 'abcdefghij1', photo_version = 3 where id = $1",
      [id],
    );
    const [m] = await listMentionable(pool, o.scope, "");
    expect(Object.keys(m!).sort()).toEqual([
      "character",
      "displayName",
      "hasPhoto",
      "id",
      "photoVersion",
    ]);
    expect(m).toMatchObject({ id, hasPhoto: true, photoVersion: 3 });
    // No look stored: the character is derived from the member id.
    expect(m!.character).toEqual(derivedCharacter(id, await readLookOptions(pool, o.scope)));
  });

  it("character is resolved from pixel_look_v2; the index column is ignored", async () => {
    const o = newOrg();
    const withV2 = await member(o.orgId, "Has Look");
    const onlyV1 = await member(o.orgId, "Index Only");
    await pool.query(
      `update members set pixel_look_v2 = jsonb_build_object(
         'skin', (select id::text from character_colours where org_id = $2 and builtin_key = 'skin.3'),
         'hair', (select id::text from character_colours where org_id = $2 and builtin_key = 'hair.4'),
         'style', (select id::text from character_hair_styles where org_id = $2 and style_key = 2),
         'shirt', (select id::text from character_colours where org_id = $2 and builtin_key = 'shirt.5'),
         'pants', (select id::text from character_colours where org_id = $2 and builtin_key = 'pants.0'))
       where id = $1`,
      [withV2, o.orgId],
    );
    await pool.query(
      `update members set pixel_look = '{"skin":3,"hair":4,"style":2,"shirt":5}' where id = $1`,
      [onlyV1],
    );
    const list = await listMentionable(pool, o.scope, "");
    const byId = (id: string) => list.find((m) => m.id === id)!;
    expect(byId(withV2).character).toMatchObject({ skin: "#8d5a3b", hair: "#a33b3b", style: 2 });
    expect(byId(onlyV1).character).toEqual(
      derivedCharacter(onlyV1, await readLookOptions(pool, o.scope)),
    );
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
