import { describe, expect, it } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { aiRateLimited, checkAiGenerate, retryAfterS, takeAiCall } from "./limits";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as never as OrgScope;

type Call = { text: string; values: unknown[] };
/** A fake db: `ages` answers the window select; everything else is recorded. */
function fake(answer: (text: string) => unknown[]) {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    calls.push({ text, values });
    return { rows: answer(text) };
  };
  const pool = { connect: async () => ({ query, release: () => {} }) };
  return { calls, query, pool };
}
const writes = (calls: Call[]) => calls.filter((c) => /insert into ai_call_log/.test(c.text));

describe("retryAfterS", () => {
  it("is the window minus the age, rounded up, at least 1", () => {
    expect(retryAfterS(60, 10)).toBe(50);
    expect(retryAfterS(60, 10.2)).toBe(50);
    expect(retryAfterS(60, 59.9)).toBe(1);
    expect(retryAfterS(60, 75)).toBe(1);
  });
});

describe("aiRateLimited", () => {
  it("is 429 ai_rate_limited with an integer Retry-After and no-store", async () => {
    const r = aiRateLimited(12);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("12");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: { code: "ai_rate_limited" } });
  });
});

describe("takeAiCall", () => {
  const ages = (n: number, first = 5) =>
    Array.from({ length: n }, (_, i) => ({ age: first - i * 0.1 }));

  it("under the cap inserts and returns ok", async () => {
    const f = fake((t) => (/extract\(epoch/.test(t) ? ages(9) : []));
    expect(await takeAiCall(f.pool, scope, "models")).toEqual({ ok: true });
    expect(writes(f.calls)).toHaveLength(1);
    expect(f.calls[0]!.text).toBe("begin");
    expect(f.calls.at(-1)!.text).toBe("commit");
  });

  it("at the cap returns Retry-After from the row that frees a slot and inserts nothing", async () => {
    const rows = [{ age: 50 }, { age: 40 }, ...Array.from({ length: 8 }, () => ({ age: 1 }))];
    const f = fake((t) => (/extract\(epoch/.test(t) ? rows : []));
    expect(await takeAiCall(f.pool, scope, "test")).toEqual({ ok: false, retryAfterS: 10 });
    expect(writes(f.calls)).toHaveLength(0);
  });

  it("models and test share a bucket; size has its own", async () => {
    const f = fake((t) => (/extract\(epoch/.test(t) ? ages(1) : []));
    await takeAiCall(f.pool, scope, "models");
    await takeAiCall(f.pool, scope, "test");
    await takeAiCall(f.pool, scope, "size");
    const selects = f.calls.filter((c) => /extract\(epoch/.test(c.text));
    expect(selects[0]!.values.slice(1)).toEqual([["models", "test"], 60]);
    expect(selects[1]!.values.slice(1)).toEqual([["models", "test"], 60]);
    expect(selects[2]!.values.slice(1)).toEqual([["size"], 3600]);
    const locks = f.calls.filter((c) => /pg_advisory_xact_lock/.test(c.text));
    expect(locks.map((c) => c.values[1])).toEqual(["probe", "probe", "size"]);
  });

  it("size allows 30 and refuses the 31st", async () => {
    const f = fake((t) => (/extract\(epoch/.test(t) ? ages(30, 100) : []));
    const r = await takeAiCall(f.pool, scope, "size");
    expect(r.ok).toBe(false);
  });

  it("every query carries the scope's org as $1", async () => {
    const f = fake((t) => (/extract\(epoch/.test(t) ? ages(1) : []));
    await takeAiCall(f.pool, scope, "models");
    for (const c of f.calls.filter((c) => !/^(begin|commit)$/.test(c.text))) {
      expect(c.values[0]).toBe(scope.orgId);
    }
  });
});

describe("checkAiGenerate", () => {
  const db = (lease: { n: number; wait: number | null }, runs: { age: number }[]) => {
    const calls: Call[] = [];
    return {
      calls,
      query: async (text: string, values: unknown[]) => {
        calls.push({ text, values });
        return { rows: /ai_layout_leases/.test(text) ? [lease] : runs };
      },
    };
  };

  it("two live leases refuse first, with Retry-After from the earliest expiry", async () => {
    const d = db(
      { n: 2, wait: 40.2 },
      Array.from({ length: 60 }, () => ({ age: 1 })),
    );
    expect(await checkAiGenerate(d, scope)).toEqual({ ok: false, retryAfterS: 41 });
    expect(d.calls).toHaveLength(1);
  });

  it("50 runs in 24 h refuse, with Retry-After from the run age", async () => {
    const runs = Array.from({ length: 51 }, (_, i) => ({ age: 86_000 - i }));
    const d = db({ n: 1, wait: 5 }, runs);
    expect(await checkAiGenerate(d, scope)).toEqual({ ok: false, retryAfterS: 86_400 - 85_999 });
  });

  it("under both limits is ok; every query carries the org as $1", async () => {
    const d = db(
      { n: 1, wait: 5 },
      Array.from({ length: 49 }, () => ({ age: 1 })),
    );
    expect(await checkAiGenerate(d, scope)).toEqual({ ok: true });
    for (const c of d.calls) expect(c.values[0]).toBe(scope.orgId);
  });
});
