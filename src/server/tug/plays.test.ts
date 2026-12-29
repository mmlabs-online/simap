import { describe, expect, it } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { sendResult, startPlay } from "./plays";

// The backstops of SIM-293: the member lock should make them unreachable, so they are tested with a fake pool.

const ID = "22222222-2222-4222-8222-222222222222";
const SCOPE = { orgId: ID } as never as OrgScope;
const CALLER = { sub: "s1", access: "member" as const, tier: "user" as const };
const INPUT = {
  requestId: ID,
  roomId: ID,
  x: 5,
  y: 5,
  opponent: "cat" as const,
  rulesVersion: 1,
};
const KEYS = [
  "tug_plays_request_key",
  "tug_plays_org_member_live_key",
  "tug_plays_org_member_week_paid_key",
];

/** The first statement of each transaction throws the next error; without one it finds no row. */
function fakePool(errors: unknown[]) {
  const statements: string[] = [];
  return {
    statements,
    connect: async () => ({
      query: async (text: string) => {
        statements.push(text.split("\n")[0]!);
        if (/^(begin|commit|rollback)$/.test(text)) return { rows: [] };
        const err = errors.shift();
        if (err) throw err;
        return { rows: [] };
      },
      release: () => {},
    }),
  };
}

const unique = (constraint: string) =>
  Object.assign(new Error("db"), { code: "23505", constraint });
const begins = (p: ReturnType<typeof fakePool>) => p.statements.filter((s) => s === "begin").length;

const calls = [
  {
    name: "start",
    act: (p: ReturnType<typeof fakePool>) => startPlay(p, SCOPE, CALLER, INPUT, {} as never, true),
    after: "not_allowed",
  },
  {
    name: "result",
    act: (p: ReturnType<typeof fakePool>) =>
      sendResult(p, SCOPE, CALLER, ID, { hold: false, input: [] }),
    after: "not_found",
  },
];

describe("tug-of-war backstops", () => {
  it.each(calls)("$name: each unique key reruns the whole transaction once", async (c) => {
    for (const key of KEYS) {
      const p = fakePool([unique(key)]);
      expect(await c.act(p)).toMatchObject({ ok: false, code: c.after });
      expect(begins(p), key).toBe(2);
    }
  });

  it.each(calls)("$name: a second one is thrown; other errors are not rerun", async (c) => {
    const twice = fakePool([unique(KEYS[0]!), unique(KEYS[0]!)]);
    await expect(c.act(twice)).rejects.toMatchObject({ code: "23505" });
    expect(begins(twice)).toBe(2);
    for (const err of [unique("tug_plays_pkey"), new Error("x")]) {
      const p = fakePool([err]);
      await expect(c.act(p)).rejects.toBe(err);
      expect(begins(p)).toBe(1);
    }
  });
});
