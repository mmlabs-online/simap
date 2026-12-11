import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";

const { getAiSettingView, readAiCredential, saveAiSetting } = await import("./settings");
const { encryptWith } = await import("./keyring");
import { parseKeyring } from "../../../db/ai-keyring.js";

const k = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const ring = (raw: string) => {
  const p = parseKeyring(raw);
  if (!p.ok) throw new Error("bad");
  return p.keyring;
};
const R1 = ring(`v1:${k(1)}`);
const scope = { orgId: "0b8e4c1e-5f6a-4c7e-9d11-0123456789ab" } as unknown as OrgScope;
const KEY = "sk-live-0123456789abcdefWXYZ";

function dbWith(row: unknown) {
  return { query: vi.fn(async () => ({ rows: row ? [row] : [] })) };
}
function stored(kr = R1) {
  const e = encryptWith(kr, scope.orgId, KEY);
  return {
    provider: "anthropic",
    model: "claude-sonnet-4-5",
    key_last4: "WXYZ",
    key_ciphertext: e.ciphertext,
    key_iv: e.iv,
    key_version: e.version,
  };
}

describe("readAiCredential / getAiSettingView", () => {
  it("no row -> not_configured and the empty view", async () => {
    expect(await readAiCredential(dbWith(null), scope, R1)).toEqual({ status: "not_configured" });
    expect(await getAiSettingView(dbWith(null), scope, R1)).toEqual({
      provider: null,
      model: null,
      configured: false,
      last4: null,
      needs_reentry: false,
    });
  });

  it("unknown version, wrong key, tampered tag, keyring null -> needs_reentry", async () => {
    const tampered = stored();
    tampered.key_ciphertext = Buffer.from(tampered.key_ciphertext);
    tampered.key_ciphertext[tampered.key_ciphertext.length - 1]! ^= 1;
    const cases = [
      [stored(), ring(`v2:${k(2)}`)],
      [stored(), ring(`v1:${k(9)}`)],
      [tampered, R1],
      [stored(), null],
    ] as const;
    for (const [row, kr] of cases) {
      expect(await readAiCredential(dbWith(row), scope, kr)).toEqual({ status: "needs_reentry" });
      expect(await getAiSettingView(dbWith(row), scope, kr)).toEqual({
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        configured: false,
        last4: "WXYZ",
        needs_reentry: true,
      });
    }
  });

  it("ok credential: key readable but absent from JSON.stringify and util.inspect; view has five keys", async () => {
    const r = await readAiCredential(dbWith(stored()), scope, R1);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.credential.apiKey).toBe(KEY);
    expect(JSON.stringify(r)).not.toContain(KEY);
    expect(inspect(r, { depth: 5, showHidden: false })).not.toContain(KEY);
    const v = await getAiSettingView(dbWith(stored()), scope, R1);
    expect(Object.keys(v).sort()).toEqual(
      ["configured", "last4", "model", "needs_reentry", "provider"].sort(),
    );
    expect(v.configured).toBe(true);
  });
});

describe("saveAiSetting", () => {
  it("keyring null -> ai_keyring_unavailable and the pool is never connected", async () => {
    const pool = { connect: vi.fn() };
    const r = await saveAiSetting(
      pool,
      scope,
      "s1",
      { provider: "anthropic", model: "claude-sonnet-4-5", apiKey: KEY },
      null,
    );
    expect(r).toEqual({ ok: false, code: "ai_keyring_unavailable" });
    expect(pool.connect).not.toHaveBeenCalled();
  });
});
