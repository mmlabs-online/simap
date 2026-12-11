import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { parseKeyring } from "../../../db/ai-keyring.js";
import { rotateAiKeys } from "../../../db/ai-keys-rotate.js";
import { getAiSettingView, readAiCredential, removeAiSetting, saveAiSetting } from "./settings";
import type { Keyring } from "./keyring";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const k = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const ring = (raw: string): Keyring => {
  const p = parseKeyring(raw);
  if (!p.ok) throw new Error("bad");
  return p.keyring;
};
const V1 = ring(`v1:${k(1)}`);
const V2 = ring(`v2:${k(2)}`);
const V21 = ring(`v2:${k(2)},v1:${k(1)}`);
const KEY_A = "sk-ant-AAAAAAAAAAAAAAAAAAAA-1234";
const KEY_B = "sk-ant-BBBBBBBBBBBBBBBBBBBB-5678";
const input = (apiKey = KEY_A, model = "claude-sonnet-4-5") => ({
  provider: "anthropic" as const,
  model,
  apiKey,
});

const audits = async (orgId: string) =>
  (
    await pool.query(
      "select actor_sub, action, entity, entity_id, meta from audit_log where org_id = $1 and action like 'org_ai_settings.%' order by created_at, id",
      [orgId],
    )
  ).rows;

describe("org ai settings (SIM-119.1)", () => {
  it("save stores bytea, 12-byte IV, current version, last4; GET view has exactly five keys", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const saved = await saveAiSetting(pool, scope, sub, input(), V1);
    expect(saved).toEqual({
      ok: true,
      value: {
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        configured: true,
        last4: "1234",
        needs_reentry: false,
      },
    });
    const row = (await pool.query("select * from org_ai_settings where org_id = $1", [orgId]))
      .rows[0];
    expect(Buffer.isBuffer(row.key_ciphertext)).toBe(true);
    expect(row.key_ciphertext.length).toBe(KEY_A.length + 16);
    expect(row.key_iv.length).toBe(12);
    expect(row.key_version).toBe("v1");
    expect(row.updated_by).toBe(sub);
    const view = await getAiSettingView(pool, scope, V1);
    expect(Object.keys(view).sort()).toEqual(
      ["configured", "last4", "model", "needs_reentry", "provider"].sort(),
    );
    expect(view.configured).toBe(true);
    const cred = await readAiCredential(pool, scope, V1);
    expect(cred.status === "ok" && cred.credential.apiKey).toBe(KEY_A);
  });

  it("audit: set, replace, remove; remove with no row writes none; no key or last4 in meta", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await saveAiSetting(pool, scope, sub, input(KEY_A, "claude-sonnet-4-5"), V1);
    await saveAiSetting(pool, scope, sub, input(KEY_B, "claude-opus-4-1"), V1);
    await removeAiSetting(pool, scope, sub);
    await removeAiSetting(pool, scope, sub);
    const a = await audits(orgId);
    expect(a.map((r) => r.action)).toEqual([
      "org_ai_settings.set",
      "org_ai_settings.replace",
      "org_ai_settings.remove",
    ]);
    expect(a.map((r) => r.meta)).toEqual([
      { provider: "anthropic", model: "claude-sonnet-4-5" },
      {
        from_provider: "anthropic",
        from_model: "claude-sonnet-4-5",
        provider: "anthropic",
        model: "claude-opus-4-1",
      },
      { provider: "anthropic", model: "claude-opus-4-1" },
    ]);
    for (const r of a) {
      expect(r.actor_sub).toBe(sub);
      expect(r.entity).toBe("org_ai_settings");
      expect(r.entity_id).toBeNull();
      const text = JSON.stringify(r.meta);
      for (const secret of [KEY_A, KEY_B, "1234", "5678"]) expect(text).not.toContain(secret);
    }
    expect(await getAiSettingView(pool, scope, V1)).toMatchObject({ configured: false });
  });

  it("two orgs: A never sees or touches B; a row copied across orgs needs re-entry (AAD)", async () => {
    const A = newOrg();
    const B = newOrg();
    const sub = randomUUID();
    await saveAiSetting(pool, A.scope, sub, input(KEY_A), V1);
    await saveAiSetting(pool, B.scope, sub, input(KEY_B), V1);
    expect((await getAiSettingView(pool, A.scope, V1)).last4).toBe("1234");
    expect((await getAiSettingView(pool, B.scope, V1)).last4).toBe("5678");
    await removeAiSetting(pool, A.scope, sub);
    expect((await getAiSettingView(pool, B.scope, V1)).configured).toBe(true);
    await saveAiSetting(pool, A.scope, sub, input(KEY_A), V1);
    await pool.query(
      `update org_ai_settings a set key_ciphertext = b.key_ciphertext, key_iv = b.key_iv, key_version = b.key_version
       from org_ai_settings b where a.org_id = $1 and b.org_id = $2`,
      [A.orgId, B.orgId],
    );
    expect(await getAiSettingView(pool, A.scope, V1)).toMatchObject({
      configured: false,
      needs_reentry: true,
    });
    expect(await readAiCredential(pool, A.scope, V1)).toEqual({ status: "needs_reentry" });
    expect((await getAiSettingView(pool, B.scope, V1)).configured).toBe(true);
    // the copied row can never decrypt; drop it so the rotate test sees only its own rows
    await pool.query("delete from org_ai_settings where org_id = $1", [A.orgId]);
  });

  it("rotate: rows on v1 become v2, still decrypt with [v2] only; audit and updated_* unchanged; second run rotates 0", async () => {
    const A = newOrg();
    const B = newOrg();
    const sub = randomUUID();
    await saveAiSetting(pool, A.scope, sub, input(KEY_A), V1);
    await saveAiSetting(pool, B.scope, sub, input(KEY_B), V1);
    const ids = [A.orgId, B.orgId];
    const stamp = () =>
      pool
        .query(
          "select org_id, updated_by, updated_at from org_ai_settings where org_id = any($1) order by org_id",
          [ids],
        )
        .then((r) => r.rows);
    const before = await stamp();
    const auditBefore = (await audits(A.orgId)).length + (await audits(B.orgId)).length;
    const client = await pool.connect();
    try {
      const first = await rotateAiKeys({ client, keyring: V21, log: () => {} });
      expect(first.failed).toBe(0);
      expect(first.rotated).toBeGreaterThanOrEqual(2);
      const second = await rotateAiKeys({ client, keyring: V21, log: () => {} });
      expect(second.rotated).toBe(0);
    } finally {
      client.release();
    }
    const versions = (
      await pool.query("select key_version from org_ai_settings where org_id = any($1)", [ids])
    ).rows;
    expect(versions.every((r) => r.key_version === "v2")).toBe(true);
    expect(await stamp()).toEqual(before);
    expect((await audits(A.orgId)).length + (await audits(B.orgId)).length).toBe(auditBefore);
    const cred = await readAiCredential(pool, A.scope, V2);
    expect(cred.status === "ok" && cred.credential.apiKey).toBe(KEY_A);
  });

  it("keyring unavailable on save: nothing written", async () => {
    const { orgId, scope } = newOrg();
    expect(await saveAiSetting(pool, scope, randomUUID(), input(), null)).toEqual({
      ok: false,
      code: "ai_keyring_unavailable",
    });
    expect(
      (await pool.query("select 1 from org_ai_settings where org_id = $1", [orgId])).rowCount,
    ).toBe(0);
    expect(await audits(orgId)).toEqual([]);
  });
});
