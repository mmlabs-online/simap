"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { CrossOrgSource } from "@/lib/points/cross-org";
import type { IdentityClient } from "./identityClient";
import type { TokenStore } from "./tokenStore";

const CrossOrgContext = createContext<CrossOrgSource | null>(null);

export function CrossOrgSourceProvider({
  value,
  children,
}: {
  value: CrossOrgSource;
  children: ReactNode;
}) {
  return <CrossOrgContext.Provider value={value}>{children}</CrossOrgContext.Provider>;
}

/** `null` outside a signed-in Identity session (for example the dev gate). */
export function useCrossOrgSource(): CrossOrgSource | null {
  return useContext(CrossOrgContext);
}

/** One source object per store and client: a new identity would re-run the cross-org load (mints and calls). */
export function useCrossOrgSourceFor(store: TokenStore, client: IdentityClient): CrossOrgSource {
  return useMemo(
    () => ({
      listOrgs: () => {
        const acct = store.accountId();
        return acct ? client.orgs(acct) : Promise.reject(new Error("signed_out"));
      },
      mintForOrg: store.mintForOrg,
    }),
    [store, client],
  );
}
