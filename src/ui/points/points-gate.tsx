"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useSession } from "../session";
import { gateFromSettings, isPointsOn, type PointsGate } from "./points-gate-state";
import { createPointsMemberApi } from "./points-member-api";

type GateValue = {
  state: PointsGate;
  on: boolean;
  markOff: () => void;
  refresh: () => void;
};

const CLOSED: GateValue = { state: "off", on: false, markOff: () => {}, refresh: () => {} };
const GateContext = createContext<GateValue>(CLOSED);

/** One `GET /api/points/settings` per signed-in org; `unknown` until it answers. Hiding is UX only. */
export function PointsGateProvider({ children }: { children: ReactNode }) {
  const apiFetch = useApiFetch();
  const session = useSession();
  const signedIn = session !== null;
  const orgId = session?.orgId;
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const [state, setState] = useState<PointsGate>("unknown");
  const counter = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++counter.current;
    const result = await api.settings();
    if (id === counter.current) setState(gateFromSettings(result));
  }, [api]);

  useEffect(() => {
    if (!signedIn) return;
    setState("unknown");
    void refresh();
    return () => {
      counter.current++;
    };
  }, [signedIn, orgId, refresh]);

  const markOff = useCallback(() => {
    counter.current++;
    setState("off");
  }, []);

  const value = useMemo(
    () => ({ state, on: isPointsOn(state), markOff, refresh }),
    [state, markOff, refresh],
  );
  return <GateContext.Provider value={value}>{children}</GateContext.Provider>;
}

/** Outside the provider the gate is closed. */
export const usePointsGate = (): GateValue => useContext(GateContext);
