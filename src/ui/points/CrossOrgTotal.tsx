"use client";

import { useCrossOrgSource } from "../auth/cross-org-context";
import { CrossOrgTotalView } from "./CrossOrgTotalView";
import { useCrossOrgTotal } from "./useCrossOrgTotal";

/** The Points tab's "All my orgs" total; hidden without an Identity session or with fewer than 2 orgs. */
export function CrossOrgTotal() {
  const source = useCrossOrgSource();
  const { state, reload } = useCrossOrgTotal(source);
  if (!source) return null;
  if (state.status === "ready" && state.orgCount < 2) return null;
  if (state.status === "ready") return <CrossOrgTotalView status="ready" data={state.data} />;
  if (state.status === "error") {
    return <CrossOrgTotalView status="error" onRetry={() => void reload()} />;
  }
  return <CrossOrgTotalView status="loading" />;
}
