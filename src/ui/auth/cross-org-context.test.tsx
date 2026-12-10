import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdentityClient } from "./identityClient";
import type { TokenStore } from "./tokenStore";

// No DOM renderer here: emulate useMemo (same deps array contents -> same value) to test re-render stability.
let slot: { deps: unknown[]; value: unknown } | null = null;
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  useMemo: (fn: () => unknown, deps: unknown[]) => {
    if (!slot || slot.deps.length !== deps.length || slot.deps.some((d, i) => d !== deps[i]))
      slot = { deps, value: fn() };
    return slot.value;
  },
}));

import { useCrossOrgSourceFor } from "./cross-org-context";

const mk = () =>
  ({
    store: { accountId: () => "acct", mintForOrg: vi.fn() } as unknown as TokenStore,
    client: { orgs: vi.fn(async () => []) } as unknown as IdentityClient,
  }) as const;

describe("useCrossOrgSourceFor", () => {
  beforeEach(() => {
    slot = null;
  });

  it("returns the same source across re-renders with the same store and client", () => {
    const { store, client } = mk();
    const first = useCrossOrgSourceFor(store, client);
    const second = useCrossOrgSourceFor(store, client);
    expect(second).toBe(first);
    expect(first.mintForOrg).toBe(store.mintForOrg);
  });

  it("builds a new source for a different store", () => {
    const a = mk();
    const b = mk();
    const first = useCrossOrgSourceFor(a.store, a.client);
    expect(useCrossOrgSourceFor(b.store, b.client)).not.toBe(first);
  });
});
