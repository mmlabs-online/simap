"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createApiFetch } from "@/lib/api/fetch";
import {
  mapWithLimit,
  sumCrossOrg,
  type CrossOrgOrgResult,
  type CrossOrgSource,
  type CrossOrgTotal,
} from "@/lib/points/cross-org";
import { createPointsMemberApi } from "./points-member-api";

const CONCURRENCY = 3;

/**
 * Reads the account's own balance in each org with that org's own token and sums it here (PTS-08, D161).
 * Nothing is stored or sent back; each token lives only inside its call. A 401/403 is not retried.
 */
export async function loadCrossOrgTotal(
  source: CrossOrgSource,
  fetchFn?: typeof fetch,
): Promise<CrossOrgTotal & { orgCount: number }> {
  const orgs = await source.listOrgs();
  if (orgs.length < 2) return { total: 0, counted: [], skipped: [], orgCount: orgs.length };
  const results = await mapWithLimit(orgs, CONCURRENCY, async (o): Promise<CrossOrgOrgResult> => {
    try {
      const token = await source.mintForOrg(o.id);
      const apiFetch = createApiFetch({
        getToken: async (rejected) => (rejected ? null : token),
        onAuthLost: () => {},
        fetchFn,
      });
      const r = await createPointsMemberApi(apiFetch).me();
      if (r.ok)
        return { id: o.id, name: o.name, status: "ok", earnedAllTime: r.value.earnedAllTime };
      return { id: o.id, name: o.name, status: r.code === "points_off" ? "points_off" : "failed" };
    } catch {
      return { id: o.id, name: o.name, status: "failed" };
    }
  });
  return { ...sumCrossOrg(results), orgCount: orgs.length };
}

export type CrossOrgState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: CrossOrgTotal; orgCount: number };

export function useCrossOrgTotal(source: CrossOrgSource | null) {
  const [state, setState] = useState<CrossOrgState>({ status: "loading" });
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!source) return;
    const my = ++seq.current;
    setState({ status: "loading" });
    let next: CrossOrgState;
    try {
      const { orgCount, ...data } = await loadCrossOrgTotal(source);
      next = { status: "ready", data, orgCount };
    } catch {
      next = { status: "error" };
    }
    if (my === seq.current) setState(next);
  }, [source]);

  useEffect(() => {
    void reload();
    return () => {
      seq.current += 1;
    };
  }, [reload]);

  return { state, reload };
}
