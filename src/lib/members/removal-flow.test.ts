import { describe, expect, it, vi } from "vitest";
import { isPermanentRemovalRefusal, runRemoval, type RemovalDeps } from "./removal-flow";
import type { MemberDto } from "./types";

const SUB = "22222222-2222-4222-8222-222222222222";
const member = { id: "m1", displayName: "Nguyễn Thị Hạnh" } as MemberDto;

function deps(over: Partial<RemovalDeps> = {}) {
  const calls: string[] = [];
  const d = {
    requestRemoval: vi.fn(async () => {
      calls.push("request");
      return { ok: true as const, value: { sub: SUB, member } };
    }),
    removeInIdentity: vi.fn(async (_sub: string) => {
      calls.push("identity");
    }),
    recordRemoved: vi.fn(async () => {
      calls.push("record");
      return { ok: true as const, value: member };
    }),
    ...over,
  } satisfies RemovalDeps;
  return { d, calls };
}

describe("runRemoval", () => {
  it("happy path calls request, Identity, record in that order with the returned sub", async () => {
    const { d, calls } = deps();
    expect(await runRemoval(d)).toEqual({ kind: "done" });
    expect(calls).toEqual(["request", "identity", "record"]);
    expect(d.removeInIdentity).toHaveBeenCalledWith(SUB);
  });

  it("request failure: Identity and record never called; outcome releaseFailed with the code", async () => {
    const { d } = deps({
      requestRemoval: async () => ({ ok: false, code: "cannot_deactivate_self" }),
    });
    expect(await runRemoval(d)).toEqual({ kind: "releaseFailed", code: "cannot_deactivate_self" });
    expect(d.removeInIdentity).not.toHaveBeenCalled();
    expect(d.recordRemoved).not.toHaveBeenCalled();
  });

  it("Identity failure (each non-404 code, network): outcome identityFailed, record never called", async () => {
    for (const code of [
      "last_org_owner",
      "rate_limited",
      "network",
      "session_invalid",
      "unknown",
    ]) {
      const { d } = deps({
        removeInIdentity: async () => {
          throw { code };
        },
      });
      expect(await runRemoval(d)).toEqual({ kind: "identityFailed", error: { code } });
      expect(d.recordRemoved).not.toHaveBeenCalled();
    }
  });

  it("member_not_found counts as done and records", async () => {
    const { d, calls } = deps({
      removeInIdentity: async () => {
        throw { code: "member_not_found" };
      },
    });
    expect(await runRemoval(d)).toEqual({ kind: "done" });
    expect(calls).toEqual(["request", "record"]);
  });

  it("record failure: outcome recordFailed; a second run reaches done", async () => {
    let n = 0;
    const { d } = deps({
      recordRemoved: async () =>
        n++ === 0 ? { ok: false, code: "unavailable" } : { ok: true, value: member },
    });
    expect(await runRemoval(d)).toEqual({ kind: "recordFailed", code: "unavailable" });
    // The retry: request is a no-op server side, Identity answers 404, record succeeds.
    expect(
      await runRemoval({
        ...d,
        removeInIdentity: async () => {
          throw { code: "member_not_found" };
        },
      }),
    ).toEqual({ kind: "done" });
  });

  it("a thrown dep never escapes: request throw -> releaseFailed internal; Identity throw -> identityFailed unknown", async () => {
    const a = deps({
      requestRemoval: async () => {
        throw new Error("boom");
      },
    });
    expect(await runRemoval(a.d)).toEqual({ kind: "releaseFailed", code: "internal" });
    const b = deps({
      removeInIdentity: async () => {
        throw new Error("boom");
      },
    });
    expect(await runRemoval(b.d)).toEqual({ kind: "identityFailed", error: { code: "unknown" } });
    const c = deps({
      recordRemoved: async () => {
        throw new Error("boom");
      },
    });
    expect(await runRemoval(c.d)).toEqual({ kind: "recordFailed", code: "internal" });
  });

  it("isPermanentRemovalRefusal: true for last_org_owner, member_outranks_caller, self_removal_forbidden; false for rate_limited, session_invalid, network", () => {
    for (const c of ["last_org_owner", "member_outranks_caller", "self_removal_forbidden"]) {
      expect(isPermanentRemovalRefusal(c)).toBe(true);
    }
    for (const c of ["rate_limited", "session_invalid", "network"]) {
      expect(isPermanentRemovalRefusal(c)).toBe(false);
    }
  });
});
