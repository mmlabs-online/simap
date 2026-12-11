import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KEY_VERSION_RE, decryptKey, encryptKey, parseKeyring } from "./ai-keyring.js";

const b64 = (n: number, fill = 7) => Buffer.alloc(n, fill).toString("base64");
const ring = (raw: string) => {
  const p = parseKeyring(raw);
  if (!p.ok) throw new Error("bad test keyring");
  return p.keyring;
};
const ORG = "0b8e4c1e-5f6a-4c7e-9d11-0123456789ab";

describe("parseKeyring", () => {
  it("single and multi entry, first is current; trims spaces", () => {
    const one = parseKeyring(`v1:${b64(32)}`);
    expect(one.ok && one.keyring.current).toBe("v1");
    const many = parseKeyring(`  v2 : ${b64(32, 1)} , v1:${b64(32, 2)}  `);
    expect(many.ok && many.keyring.current).toBe("v2");
    expect(many.ok && [...many.keyring.keys.keys()]).toEqual(["v2", "v1"]);
  });

  it("unset, empty, duplicate id, bad id, missing colon, bad base64, wrong length -> not ok, no key text", () => {
    const k = b64(32);
    const cases: [string | undefined, string][] = [
      [undefined, "missing"],
      ["", "missing"],
      ["   ", "missing"],
      [`v1:${k},v1:${k}`, "malformed"],
      [`a b:${k}`, "malformed"],
      [`${"x".repeat(33)}:${k}`, "malformed"],
      [k, "malformed"],
      [`v1:${k.replace(/=+$/, "")}`, "malformed"],
      [`v1:${b64(31)}`, "malformed"],
      [`v1:${b64(33)}`, "malformed"],
      [`v1:${k},`, "malformed"],
    ];
    for (const [raw, reason] of cases) {
      const r = parseKeyring(raw);
      expect(r).toEqual({ ok: false, reason });
      expect(JSON.stringify(r)).not.toContain(k);
    }
  });
});

describe("encryptKey / decryptKey", () => {
  const kr = ring(`v1:${b64(32, 1)}`);

  it("round trips; ciphertext = plaintext + 16; fresh IV each time", () => {
    const a = encryptKey(kr, ORG, "sk-test-0123456789abcdef");
    const b = encryptKey(kr, ORG, "sk-test-0123456789abcdef");
    expect(a.ciphertext.length).toBe("sk-test-0123456789abcdef".length + 16);
    expect(a.iv.length).toBe(12);
    expect(a.version).toBe("v1");
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(decryptKey(kr, ORG, a)).toBe("sk-test-0123456789abcdef");
  });

  it("another org's AAD -> null; upper-case org id decrypts", () => {
    const a = encryptKey(kr, ORG, "secret-secret-secret-1");
    expect(decryptKey(kr, "11111111-5f6a-4c7e-9d11-0123456789ab", a)).toBeNull();
    expect(decryptKey(kr, ORG.toUpperCase(), a)).toBe("secret-secret-secret-1");
  });

  it("old version decrypts after a new current is prepended; failures are null", () => {
    const old = encryptKey(kr, ORG, "secret-secret-secret-1");
    const both = ring(`v2:${b64(32, 2)},v1:${b64(32, 1)}`);
    expect(decryptKey(both, ORG, old)).toBe("secret-secret-secret-1");
    expect(decryptKey(ring(`v2:${b64(32, 2)}`), ORG, old)).toBeNull();
    expect(decryptKey(ring(`v1:${b64(32, 9)}`), ORG, old)).toBeNull();
    const flipped = { ...old, ciphertext: Buffer.from(old.ciphertext) };
    flipped.ciphertext[flipped.ciphertext.length - 1]! ^= 1;
    expect(decryptKey(kr, ORG, flipped)).toBeNull();
    expect(decryptKey(null, ORG, old)).toBeNull();
    expect(decryptKey(kr, ORG, { ...old, iv: Buffer.alloc(11) })).toBeNull();
    expect(decryptKey(kr, ORG, { ...old, ciphertext: Buffer.alloc(16) })).toBeNull();
  });
});

it("KEY_VERSION_RE source appears in the migration (drift guard)", () => {
  const sql = readFileSync(
    new URL("./migrations/20261211160000_org_ai_settings.sql", import.meta.url),
    "utf8",
  );
  expect(sql).toContain(`key_version ~ '${KEY_VERSION_RE.source}'`);
});
