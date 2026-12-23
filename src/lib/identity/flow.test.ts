import { describe, expect, it } from "vitest";
import { ApiAccessError } from "@/lib/api/fetch";
import { initialView, meErrorView, readMeResult, viewForMe, viewForTokenError } from "./flow";
import type { AuthError } from "./types";

const e = (code: AuthError["code"], extra: Partial<AuthError> = {}): AuthError => ({
  code,
  ...extra,
});

describe("viewForTokenError", () => {
  it("not_member + joinAvailable + account -> join", () => {
    expect(viewForTokenError(e("not_member", { joinAvailable: true }), true)).toEqual({
      kind: "join",
    });
  });

  it("not_member without joinAvailable or without an account -> signIn with the error", () => {
    expect(viewForTokenError(e("not_member"), true)).toEqual({
      kind: "signIn",
      error: e("not_member"),
    });
    expect(viewForTokenError(e("not_member", { joinAvailable: true }), false)).toEqual({
      kind: "signIn",
      error: e("not_member", { joinAvailable: true }),
    });
  });

  it("email_unverified + account -> unverified; without an account -> signIn", () => {
    expect(viewForTokenError(e("email_unverified"), true)).toEqual({ kind: "unverified" });
    expect(viewForTokenError(e("email_unverified"), false).kind).toBe("signIn");
  });

  it("session_invalid -> signIn and relist the accounts", () => {
    expect(viewForTokenError(e("session_invalid"), false)).toEqual({
      kind: "signIn",
      error: e("session_invalid"),
      relistAccounts: true,
    });
  });

  it.each(["network", "rate_limited", "unknown"] as const)("%s -> retry", (code) => {
    expect(viewForTokenError(e(code), true)).toEqual({ kind: "retry", error: e(code) });
  });

  it.each(["join_closed", "join_rejected", "join_queue_full", "join_unavailable"] as const)(
    "%s -> join view with the error",
    (code) => {
      expect(viewForTokenError(e(code), true)).toEqual({ kind: "join", error: e(code) });
    },
  );

  it("other codes -> signIn with the error", () => {
    expect(viewForTokenError(e("invalid_credentials"), false)).toEqual({
      kind: "signIn",
      error: e("invalid_credentials"),
    });
  });
});

describe("viewForMe", () => {
  it("200 -> ready with tier and email", () => {
    expect(viewForMe({ status: 200, me: { tier: "manager", email: "a@b.co" } })).toEqual({
      kind: "ready",
      tier: "manager",
      email: "a@b.co",
      org: null,
      season: null,
      effects: [],
    });
  });

  it("viewForMe ready carries effects ([] when absent)", () => {
    const me = {
      tier: "user",
      email: "a@b.co",
      season: "christmas",
      effects: ["snowfall"],
    } as const;
    expect(viewForMe({ status: 200, me: { ...me, effects: ["snowfall"] } })).toMatchObject({
      effects: ["snowfall"],
    });
    expect(viewForMe({ status: 200, me: { tier: "user", email: "a@b.co" } })).toMatchObject({
      effects: [],
    });
  });

  it("viewForMe ready carries org and season (null when absent)", () => {
    const org = "0a1b2c3d-1111-4222-8333-444455556666";
    expect(
      viewForMe({ status: 200, me: { tier: "user", email: "a@b.co", org, season: "christmas" } }),
    ).toMatchObject({ kind: "ready", org, season: "christmas" });
  });

  it("viewForMe: needsProfile true -> profile view carrying tier, email, displayName", () => {
    const member = { displayName: "ann", needsProfile: true };
    expect(viewForMe({ status: 200, me: { tier: "user", email: "ann@b.co", member } })).toEqual({
      kind: "profile",
      tier: "user",
      email: "ann@b.co",
      displayName: "ann",
    });
  });

  it("viewForMe: needsProfile false or member absent -> ready", () => {
    const base = { tier: "user", email: "a@b.co" } as const;
    const member = { displayName: "a", needsProfile: false };
    for (const me of [{ ...base, member }, base]) {
      expect(viewForMe({ status: 200, me })).toEqual({
        kind: "ready",
        ...base,
        org: null,
        season: null,
        effects: [],
        ...("member" in me ? { displayName: "a" } : {}),
      });
    }
  });

  it("ready view carries member.displayName; absent without a member or with an empty name", () => {
    const base = { tier: "user", email: "a@b.co" } as const;
    const ready = (me: Parameters<typeof viewForMe>[0]) => viewForMe(me);
    const withName = ready({
      status: 200,
      me: { ...base, member: { displayName: "Minh Châu", needsProfile: false } },
    });
    expect(withName).toMatchObject({ kind: "ready", displayName: "Minh Châu" });
    const none = ready({ status: 200, me: base });
    expect(none).not.toHaveProperty("displayName");
    const empty = ready({
      status: 200,
      me: { ...base, member: { displayName: "", needsProfile: false } },
    });
    expect(empty).not.toHaveProperty("displayName");
  });

  it("403 org_required -> needOrg", () => {
    expect(viewForMe({ status: 403, code: "org_required" })).toEqual({ kind: "needOrg" });
  });

  it("403 forbidden / member_deactivated -> noAccess(code); unknown 403 and a 200 without a body fail closed", () => {
    expect(viewForMe({ status: 403, code: "forbidden" })).toEqual({
      kind: "noAccess",
      code: "forbidden",
    });
    expect(viewForMe({ status: 403, code: "member_deactivated" })).toEqual({
      kind: "noAccess",
      code: "member_deactivated",
    });
    expect(viewForMe({ status: 403 })).toEqual({ kind: "noAccess", code: "forbidden" });
    expect(viewForMe({ status: 403, code: "org_maintenance" })).toEqual({ kind: "maintenance" });
    expect(viewForMe({ status: 200 })).toEqual({ kind: "noAccess", code: "forbidden" });
  });

  it("401 -> signedOut(no_access)", () => {
    expect(viewForMe({ status: 401, code: "unauthenticated" })).toEqual({
      kind: "signedOut",
      error: e("no_access"),
    });
  });

  it("503 and network -> retry", () => {
    expect(viewForMe({ status: 503, code: "unavailable" }).kind).toBe("retry");
    expect(viewForMe({ network: true })).toEqual({ kind: "retry", error: e("network") });
  });
});

describe("initialView", () => {
  it("without an account id -> signIn; with an id -> checking", () => {
    expect(initialView(false)).toEqual({ kind: "signIn" });
    expect(initialView(true)).toEqual({ kind: "checking" });
  });
});

describe("viewForMe 5xx", () => {
  it("500, 502, 503 and 504 -> retry (a server fault is not a permission answer)", () => {
    for (const status of [500, 502, 503, 504]) {
      expect(viewForMe({ status }), String(status)).toEqual({ kind: "retry", error: e("unknown") });
    }
  });

  it("404 and 429 stay fail-closed (noAccess forbidden)", () => {
    for (const status of [404, 429]) {
      expect(viewForMe({ status }), String(status)).toEqual({
        kind: "noAccess",
        code: "forbidden",
      });
    }
  });
});

describe("meErrorView", () => {
  it("ApiAccessError maps like the matching /api/me answer", () => {
    expect(meErrorView(new ApiAccessError("forbidden"), true)).toEqual({
      kind: "noAccess",
      code: "forbidden",
    });
    expect(meErrorView(new ApiAccessError("member_deactivated"), true)).toEqual({
      kind: "noAccess",
      code: "member_deactivated",
    });
    expect(meErrorView(new ApiAccessError("org_required"), true)).toEqual({ kind: "needOrg" });
    expect(meErrorView(new ApiAccessError("org_maintenance"), true)).toEqual({
      kind: "maintenance",
    });
    expect(meErrorView(new ApiAccessError("unauthenticated"), true)).toEqual({
      kind: "signedOut",
      error: e("no_access"),
    });
    expect(meErrorView(new ApiAccessError("signed_out"), false)).toEqual({ kind: "signIn" });
  });

  it("an AuthError from getToken goes through viewForTokenError", () => {
    expect(meErrorView(e("session_invalid"), true)).toEqual({
      kind: "signIn",
      error: e("session_invalid"),
      relistAccounts: true,
    });
    expect(meErrorView(e("network"), true)).toEqual({ kind: "retry", error: e("network") });
    expect(meErrorView(e("email_unverified"), true)).toEqual({ kind: "unverified" });
  });

  it("a TypeError, a string or null -> retry, never no access", () => {
    for (const err of [new TypeError("fetch failed"), "x", null, undefined]) {
      expect(meErrorView(err, true)).toEqual({ kind: "retry", error: e("network") });
    }
  });
});

describe("readMeResult", () => {
  const json = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("200 with a valid body -> me", async () => {
    expect(
      await readMeResult(json({ sub: "s", email: "a@b.co", org: "o", tier: "admin" }, 200)),
    ).toEqual({
      status: 200,
      code: undefined,
      me: { tier: "admin", email: "a@b.co", season: null, effects: [] },
    });
  });

  it("readMeResult keeps a well-formed member and drops a malformed one", async () => {
    const member = { id: "m", displayName: "a", status: "active", needsProfile: true };
    expect(
      await readMeResult(json({ sub: "s", email: "a@b.co", org: "o", tier: "user", member }, 200)),
    ).toEqual({
      status: 200,
      code: undefined,
      me: {
        tier: "user",
        email: "a@b.co",
        member: { id: "m", displayName: "a", needsProfile: true },
        season: null,
        effects: [],
      },
    });
    for (const bad of [{ displayName: "a" }, { displayName: 1, needsProfile: true }, "x", null]) {
      const out = await readMeResult(
        json({ sub: "s", email: "a@b.co", org: "o", tier: "user", member: bad }, 200),
      );
      expect(out).toMatchObject({ me: { tier: "user", member: undefined } });
    }
  });

  it("readMeResult keeps member.id only when it is a string; a member without id is still kept", async () => {
    for (const id of [7, undefined]) {
      const member = { id, displayName: "a", needsProfile: false };
      const out = await readMeResult(
        json({ sub: "s", email: "a@b.co", org: "o", tier: "user", member }, 200),
      );
      expect(out).toMatchObject({ me: { member: { displayName: "a", needsProfile: false } } });
      expect("id" in ((out as { me: { member: object } }).me.member as object)).toBe(false);
    }
  });

  it("readMeResult season: a listed key is kept; missing, null, unlisted or non-string -> null", async () => {
    const read = async (season?: unknown) =>
      readMeResult(json({ sub: "s", email: "a@b.co", org: "o", tier: "user", season }, 200));
    expect(await read("christmas")).toMatchObject({ me: { season: "christmas" } });
    for (const v of [undefined, null, "easter", 7]) {
      expect(await read(v)).toMatchObject({ me: { season: null } });
    }
  });

  it("readMeResult effects: effective list; missing, garbage or season null -> []", async () => {
    const read = async (season: unknown, effects?: unknown) =>
      readMeResult(
        json({ sub: "s", email: "a@b.co", org: "o", tier: "user", season, effects }, 200),
      );
    expect(await read("christmas", ["season-cursor", "snowfall", "x"])).toMatchObject({
      me: { effects: ["snowfall", "season-cursor"] },
    });
    for (const [s, e] of [
      ["christmas", undefined],
      ["christmas", "snowfall"],
      [null, ["snowfall"]],
      ["easter", ["snowfall"]],
    ] as const) {
      expect(await read(s, e)).toMatchObject({ me: { effects: [] } });
    }
  });

  it("readMeResult keeps a UUID org (lowercased) and drops a non-UUID org", async () => {
    const org = "0A1B2C3D-1111-4222-8333-444455556666";
    const read = async (o: unknown) =>
      readMeResult(json({ sub: "s", email: "a@b.co", org: o, tier: "user" }, 200));
    expect(await read(org)).toMatchObject({ me: { org: org.toLowerCase() } });
    for (const v of ["o", 5, null]) expect((await read(v)) as object).not.toHaveProperty("me.org");
  });

  it("an error body gives its code; a 200 with an unknown tier has no me", async () => {
    expect(await readMeResult(json({ error: { code: "org_required" } }, 403))).toEqual({
      status: 403,
      code: "org_required",
      me: undefined,
    });
    expect(await readMeResult(json({ email: "a@b.co", tier: "root" }, 200))).toMatchObject({
      status: 200,
      me: undefined,
    });
  });

  it("an unreadable body still returns the status", async () => {
    expect(await readMeResult(new Response("<html>", { status: 502 }))).toEqual({
      status: 502,
      code: undefined,
      me: undefined,
    });
  });
});

describe("org_access_denied", () => {
  const ORG = "22222222-2222-4222-8222-222222222222";
  it("with an account and orgId -> pickOrg(error)", () => {
    const err = e("org_access_denied", { orgId: ORG });
    expect(viewForTokenError(err, true)).toEqual({ kind: "pickOrg", error: err });
  });

  it("without an account -> retry(unknown)", () => {
    expect(viewForTokenError(e("org_access_denied", { orgId: ORG }), false)).toEqual({
      kind: "retry",
      error: { code: "unknown" },
    });
  });

  it("without orgId -> retry(unknown), never pickOrg", () => {
    expect(viewForTokenError(e("org_access_denied"), true)).toEqual({
      kind: "retry",
      error: { code: "unknown" },
    });
  });

  describe("superAdmin mapping", () => {
    const json = (body: unknown, status: number) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    const body = (access?: string) => ({
      sub: "s",
      email: "a@b.co",
      org: "o",
      tier: "admin",
      ...(access === undefined ? {} : { access }),
    });
    it("readMeResult sets superAdmin only for access super_admin", async () => {
      const sa = await readMeResult(json(body("super_admin"), 200));
      expect(sa).toMatchObject({ me: { superAdmin: true } });
      for (const access of ["member", undefined]) {
        const out = await readMeResult(json(body(access), 200));
        expect((out as { me: object }).me).not.toHaveProperty("superAdmin");
      }
    });
    it("viewForMe carries the flag through, and omits it otherwise", () => {
      const me = { tier: "admin" as const, email: "a@b.co" };
      expect(viewForMe({ status: 200, me: { ...me, superAdmin: true } })).toMatchObject({
        kind: "ready",
        superAdmin: true,
      });
      expect(viewForMe({ status: 200, me })).not.toHaveProperty("superAdmin");
    });
  });
});

describe("announcement field (NTF-02)", () => {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const base = { sub: "s", email: "a@b.co", org: "o", tier: "user" };
  const ann = {
    id: "0190a000-0000-7000-8000-000000000001",
    title: "t",
    versionLabel: null,
    body: "b",
    publishedAt: "2026-12-10T00:00:00.000000Z",
    closed: false,
  };

  it("readMeResult passes announcement through, null as null, absent as absent", async () => {
    const withObj = await readMeResult(json({ ...base, announcement: ann }));
    expect(withObj.network ? null : withObj.me?.announcement).toEqual(ann);
    const withNull = await readMeResult(json({ ...base, announcement: null }));
    expect(withNull.network ? undefined : withNull.me?.announcement).toBeNull();
    const absent = await readMeResult(json(base));
    expect(absent.network ? true : "announcement" in absent.me!).toBe(false);
  });

  it("malformed announcement is dropped and the gate still reaches ready", async () => {
    const res = await readMeResult(json({ ...base, announcement: { id: "X", title: 1 } }));
    expect(res.network ? true : "announcement" in res.me!).toBe(false);
    expect(viewForMe(res).kind).toBe("ready");
  });

  it("viewForMe copies the field only when present", () => {
    const me = { tier: "user" as const, email: "a@b.co" };
    expect(viewForMe({ status: 200, me: { ...me, announcement: ann } })).toMatchObject({
      announcement: ann,
    });
    expect(viewForMe({ status: 200, me: { ...me, announcement: null } })).toMatchObject({
      announcement: null,
    });
    expect("announcement" in viewForMe({ status: 200, me })).toBe(false);
  });
});

describe("maintenance mapping (SHL-08)", () => {
  const res = (extra: object) =>
    new Response(JSON.stringify({ email: "a@b.co", tier: "admin", ...extra }), { status: 200 });

  it("readMeResult reads only a literal true", async () => {
    expect(await readMeResult(res({ maintenance: true }))).toMatchObject({
      me: { maintenance: true },
    });
    for (const extra of [{}, { maintenance: false }, { maintenance: "true" }, { maintenance: 1 }]) {
      const out = await readMeResult(res(extra));
      expect((out as { me: object }).me).not.toHaveProperty("maintenance");
    }
  });

  it("viewForMe carries the flag through, and omits it otherwise", () => {
    const me = { tier: "admin" as const, email: "a@b.co" };
    expect(viewForMe({ status: 200, me: { ...me, maintenance: true } })).toMatchObject({
      kind: "ready",
      maintenance: true,
    });
    expect(viewForMe({ status: 200, me })).not.toHaveProperty("maintenance");
  });
});
