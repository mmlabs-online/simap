import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { myMemberId } = await import("./read");

const scope = { orgId: "o1" } as never;

describe("myMemberId", () => {
  it("super_admin gives null without a query", async () => {
    const query = vi.fn();
    expect(await myMemberId({ query }, scope, "s1", "super_admin")).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it("member: queries by the scope org and sub", async () => {
    const query = vi.fn(async () => ({ rows: [{ id: "m1" }] }));
    expect(await myMemberId({ query }, scope, "s1", "member")).toBe("m1");
    expect(query).toHaveBeenCalledWith(expect.stringContaining("where org_id = $1 and sub = $2"), [
      "o1",
      "s1",
    ]);
  });

  it("no row gives null", async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    expect(await myMemberId({ query }, scope, "s1", "member")).toBeNull();
  });
});
