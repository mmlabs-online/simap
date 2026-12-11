"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useSession } from "../session";
import { balanceFromResult } from "./own-balance-state";
import { usePointsGate } from "./points-gate";
import { createPointsMemberApi } from "./points-member-api";

/**
 * The member's own spend balance in the current org for the header (BUG-024); null while loading, while
 * points are off and on any error. Refetched on every navigation, org change, gate change and `refreshKey` bump (own check-in or a new unread notification, BUG-026).
 */
export function useOwnBalance(pathname: string, refreshKey = 0): number | null {
  const apiFetch = useApiFetch();
  const session = useSession();
  const gateOn = usePointsGate().on;
  const signedIn = session !== null;
  const orgId = session?.orgId;
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const [balance, setBalance] = useState<number | null>(null);
  const counter = useRef(0);

  useEffect(() => {
    const id = ++counter.current;
    if (!signedIn || !gateOn) {
      setBalance(null);
      return;
    }
    api
      .me()
      .then((r) => {
        if (id === counter.current) setBalance(balanceFromResult(r));
      })
      .catch(() => {
        if (id === counter.current) setBalance(null);
      });
    return () => {
      counter.current++;
    };
  }, [api, signedIn, gateOn, orgId, pathname, refreshKey]);

  return signedIn && gateOn ? balance : null;
}
