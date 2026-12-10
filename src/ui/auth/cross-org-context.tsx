"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { CrossOrgSource } from "@/lib/points/cross-org";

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
