import { describe, expect, it } from "vitest";
import { parseOrgMembersPage } from "./org-members";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const item = (o: Record<string, unknown> = {}) => ({
  user_id: U1,
  email: "a@example.com",
  display_name: "Nguyễn Thị Hạnh",
  status: "active",
  ...o,
});

describe("parseOrgMembersPage", () => {
  it("valid page parsed; extra fields ignored", () => {
    const r = parseOrgMembersPage(
      {
        items: [
          item({ extra: 1, roles: ["x"] }),
          item({ user_id: U2, status: "disabled", email: null, display_name: null }),
        ],
        total: 2,
      },
      100,
    );
    expect(r).toEqual({
      items: [
        {
          sub: U1,
          email: "a@example.com",
          displayName: "Nguyễn Thị Hạnh",
          status: "active",
          tier: undefined,
        },
        { sub: U2, email: null, displayName: null, status: "disabled", tier: undefined },
      ],
    });
  });

  it("rejects structural faults", () => {
    const bad: unknown[] = [
      null,
      "x",
      [],
      {},
      { items: "x" },
      { items: [null] },
      { items: [item({ user_id: "nope" })] },
      { items: [item({ user_id: 5 })] },
      { items: [item({ status: "suspended" })] },
      { items: [item({ status: undefined })] },
      { items: [item(), item()] },
      { items: [item(), item({ user_id: U1.toUpperCase() })] },
      { items: [item({ email: null })] },
      { items: [item({ email: "" })] },
      { items: [item({ email: "no-at" })] },
      { items: [item({ email: "a b@example.com" })] },
      { items: [item({ email: `${"a".repeat(250)}@x.co` })] },
    ];
    for (const b of bad) expect(parseOrgMembersPage(b, 100)).toBeNull();
    expect(parseOrgMembersPage({ items: [item(), item({ user_id: U2 })] }, 1)).toBeNull();
  });

  it("user_id lower-cased; display_name normalized, invalid or null -> null", () => {
    const r = parseOrgMembersPage(
      {
        items: [
          item({
            user_id: U1.toUpperCase(),
            display_name: "  Nguyễn   Thị Hạnh ".normalize("NFD"),
          }),
          item({ user_id: U2, display_name: "x".repeat(81) }),
          item({ user_id: "33333333-3333-4333-8333-333333333333", display_name: null }),
          item({ user_id: "44444444-4444-4444-8444-444444444444", display_name: "​" }),
        ],
      },
      100,
    );
    expect(r?.items.map((i) => i.displayName)).toEqual(["Nguyễn Thị Hạnh", null, null, null]);
    expect(r?.items[0].sub).toBe(U1);
  });

  it("org_roles -> tier: highest simap key wins; unknown keys and simap:member ignored", () => {
    const tiers = (roles: unknown) =>
      parseOrgMembersPage({ items: [item({ org_roles: roles })] }, 10)?.items[0].tier;
    expect(tiers(["simap:admin"])).toBe("admin");
    expect(tiers(["simap:manager"])).toBe("manager");
    expect(tiers(["simap:user"])).toBe("user");
    expect(tiers(["simap:user", "simap:admin", "x"])).toBe("admin");
    expect(tiers(["simap:member", "other"])).toBeNull();
  });

  it("org_roles [] -> null; absent, null, non-array or non-string entry -> undefined, page still parses", () => {
    const one = (o: Record<string, unknown>) => parseOrgMembersPage({ items: [item(o)] }, 10);
    expect(one({ org_roles: [] })?.items[0].tier).toBeNull();
    expect(one({})?.items[0].tier).toBeUndefined();
    expect(one({ org_roles: null })?.items[0].tier).toBeUndefined();
    expect(one({ org_roles: "simap:admin" })?.items[0].tier).toBeUndefined();
    expect(one({ org_roles: ["simap:admin", 1] })?.items[0].tier).toBeUndefined();
  });

  it("disabled item keeps its parsed tier; email and name still dropped", () => {
    const r = parseOrgMembersPage(
      {
        items: [
          item({
            status: "disabled",
            email: "x@example.com",
            display_name: "X",
            org_roles: ["simap:manager"],
          }),
        ],
      },
      10,
    );
    expect(r?.items[0]).toEqual({
      sub: U1,
      email: null,
      displayName: null,
      status: "disabled",
      tier: "manager",
    });
  });
});
