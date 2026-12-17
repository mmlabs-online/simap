import { describe, expect, it } from "vitest";
import {
  classify,
  collectKnown,
  copyText,
  failedRows,
  KNOWN_MAX_PAGES,
  summary,
  type MemberPage,
} from "./bulk-preview";
import { parseAddresses } from "./parse-addresses";

const known = { members: new Set(["m@x.vn"]), invited: new Set(["i@x.vn", "m@x.vn"]) };

describe("classify", () => {
  it("applies invalid > duplicate > member > invited > will", () => {
    const rows = classify(
      parseAddresses("bad, a@x.vn, A@x.vn, m@x.vn, i@x.vn, i@x.vn, M@x.vn").rows,
      known,
    );
    expect(rows.map((r) => r.status)).toEqual([
      "invalid",
      "will",
      "duplicate",
      "member",
      "invited",
      "duplicate",
      "duplicate",
    ]);
  });
  it("summary counts each status", () => {
    const s = summary(classify(parseAddresses("bad a@x.vn m@x.vn i@x.vn").rows, known));
    expect(s).toEqual({ will: 1, invalid: 1, duplicate: 0, member: 1, invited: 1 });
  });
});

const page = (emails: (string | null)[], nextCursor: string | null): MemberPage => ({
  items: emails.map((email) => ({ email })),
  nextCursor,
});

describe("collectKnown", () => {
  it("follows nextCursor, lowercases, ignores null emails", async () => {
    const cursors: (string | undefined)[] = [];
    const r = await collectKnown(
      async (c) => {
        cursors.push(c);
        return {
          ok: true,
          value: c === undefined ? page(["M@x.vn", null], "c1") : page(["n@x.vn"], null),
        };
      },
      async () => ({ ok: true, value: [{ email: "I@x.vn" }] }),
    );
    expect(cursors).toEqual([undefined, "c1"]);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect([...r.known.members]).toEqual(["m@x.vn", "n@x.vn"]);
      expect([...r.known.invited]).toEqual(["i@x.vn"]);
    }
  });
  it("fails closed on a page error, a pending error and past the page limit", async () => {
    const okPending = async () => ({ ok: true as const, value: [] });
    expect(await collectKnown(async () => ({ ok: false, code: "unavailable" }), okPending)).toEqual(
      { ok: false, code: "unavailable" },
    );
    expect(
      await collectKnown(
        async () => ({ ok: true, value: page([], null) }),
        async () => ({ ok: false, code: "internal" }),
      ),
    ).toEqual({ ok: false, code: "internal" });
    let calls = 0;
    const r = await collectKnown(async () => {
      calls += 1;
      return { ok: true, value: page([], "more") };
    }, okPending);
    expect(r).toEqual({ ok: false, code: "too_many_pages" });
    expect(calls).toBe(KNOWN_MAX_PAGES);
  });
});

describe("failedRows / copyText", () => {
  it("failedRows = rateLimited + notSent; copyText joins with new lines", () => {
    const rows = [
      { status: "sent", email: "a@x.vn" },
      { status: "rateLimited", email: "b@x.vn" },
      { status: "refused", email: "c@x.vn" },
      { status: "notSent", email: "d@x.vn" },
    ];
    const f = failedRows(rows);
    expect(f.map((r) => r.email)).toEqual(["b@x.vn", "d@x.vn"]);
    expect(copyText(f)).toBe("b@x.vn\nd@x.vn");
  });
});
