import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptKey, encryptKey, parseKeyring } from "./ai-keyring.js";
import { main, rotateAiKeys } from "./ai-keys-rotate.js";

const k = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const ring = (raw: string) => {
  const p = parseKeyring(raw);
  if (!p.ok) throw new Error("bad");
  return p.keyring;
};
const V1 = ring(`v1:${k(1)}`);
const V21 = ring(`v2:${k(2)},v1:${k(1)}`);
const PLAIN = "sk-plain-plain-plain-123";

type Row = { org_id: string; key_ciphertext: Buffer; key_iv: Buffer; key_version: string };
const orgId = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
function rowFor(n: number, kr: ReturnType<typeof ring>, plain = PLAIN): Row {
  const e = encryptKey(kr, orgId(n), plain);
  return { org_id: orgId(n), key_ciphertext: e.ciphertext, key_iv: e.iv, key_version: e.version };
}
function fakeClient(rows: Row[]) {
  const calls: string[] = [];
  const client = {
    calls,
    rows,
    async query(text: string, values: unknown[] = []) {
      calls.push(text.split(/\s+/).slice(0, 3).join(" "));
      if (text.startsWith("select org_id")) {
        const after = values[0] as string;
        return {
          rows: rows
            .filter((r) => r.org_id > after)
            .sort((a, b) => (a.org_id < b.org_id ? -1 : 1))
            .slice(0, 100)
            .map((r) => ({ org_id: r.org_id })),
        };
      }
      if (text.startsWith("select key_ciphertext")) {
        return { rows: rows.filter((r) => r.org_id === values[0]) };
      }
      if (text.startsWith("update")) {
        expect(text).toContain("where org_id = $1");
        expect(text).not.toContain("updated_");
        const r = rows.find((x) => x.org_id === values[0])!;
        [, r.key_ciphertext, r.key_iv, r.key_version] = values as [string, Buffer, Buffer, string];
      }
      return { rows: [] };
    },
  };
  return client;
}

describe("rotateAiKeys", () => {
  it("re-encrypts v1 rows to current, skips current ones, per-row transaction", async () => {
    const rows = [rowFor(1, V1), rowFor(2, V21), rowFor(3, V1)];
    const c = fakeClient(rows);
    const log = vi.fn();
    const r = await rotateAiKeys({ client: c, keyring: V21, log });
    expect(r).toEqual({ rotated: 2, current: 1, failed: 0 });
    expect(rows.map((x) => x.key_version)).toEqual(["v2", "v2", "v2"]);
    expect(
      decryptKey(ring(`v2:${k(2)}`), orgId(1), {
        ciphertext: rows[0]!.key_ciphertext,
        iv: rows[0]!.key_iv,
        version: "v2",
      }),
    ).toBe(PLAIN);
    expect(c.calls.filter((x) => x === "begin")).toHaveLength(3);
    expect(c.calls.filter((x) => x === "commit")).toHaveLength(2);
    expect(log).toHaveBeenLastCalledWith("rotated 2, current 1, failed 0");
    const again = await rotateAiKeys({ client: c, keyring: V21, log });
    expect(again.rotated).toBe(0);
  });

  it("pages by keyset over more than 100 rows", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => rowFor(i + 1, V21));
    const c = fakeClient(rows);
    const r = await rotateAiKeys({ client: c, keyring: V21, log: () => {} });
    expect(r.current).toBe(120);
    expect(c.calls.filter((x) => x.startsWith("select org_id"))).toHaveLength(2);
  });

  it("an undecryptable row is rolled back, kept and counted as failed", async () => {
    const bad = rowFor(1, ring(`v1:${k(9)}`));
    const before = Buffer.from(bad.key_ciphertext);
    const c = fakeClient([bad, rowFor(2, V1)]);
    const log = vi.fn();
    const r = await rotateAiKeys({ client: c, keyring: V21, log });
    expect(r).toEqual({ rotated: 1, current: 0, failed: 1 });
    expect(c.rows).toHaveLength(2);
    expect(bad.key_ciphertext.equals(before)).toBe(true);
    expect(c.calls).toContain("rollback");
    expect(log).toHaveBeenCalledWith(`cannot decrypt org ${orgId(1)}`);
  });
});

describe("rotateAiKeys, reused id", () => {
  it("a row on the current id but encrypted with a different key counts as failed", async () => {
    const c = fakeClient([rowFor(1, ring(`v2:${k(9)}`))]);
    const log = vi.fn();
    const r = await rotateAiKeys({ client: c, keyring: V21, log });
    expect(r).toEqual({ rotated: 0, current: 0, failed: 1 });
    expect(log).toHaveBeenCalledWith(`cannot decrypt org ${orgId(1)}`);
  });

  it("a dropped connection at begin counts as failed and still prints the counts", async () => {
    const c = {
      async query(text: string) {
        if (text.startsWith("select org_id")) return { rows: [{ org_id: orgId(1) }] };
        if (text === "begin") throw new Error("connection lost");
        return { rows: [] };
      },
    };
    const log = vi.fn();
    const r = await rotateAiKeys({ client: c, keyring: V21, log });
    expect(r.failed).toBe(1);
    expect(log).toHaveBeenLastCalledWith("rotated 0, current 0, failed 1");
  });
});

describe("main", () => {
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  const out = vi.spyOn(console, "log").mockImplementation(() => {});
  afterEach(() => {
    err.mockClear();
    out.mockClear();
  });

  it("missing or malformed keyring, or no DATABASE_URL -> exit 2 before any query; nothing secret logged", async () => {
    const good = `v1:${k(1)}`;
    expect(await main({ DATABASE_URL: "postgres://x/y" })).toBe(2);
    expect(await main({ DATABASE_URL: "postgres://x/y", SIMAP_AI_KEYRING: `v1:${k(1)}x` })).toBe(2);
    expect(await main({ SIMAP_AI_KEYRING: good })).toBe(2);
    const logged = JSON.stringify([...err.mock.calls, ...out.mock.calls]);
    expect(logged).not.toContain(k(1));
  });
});
