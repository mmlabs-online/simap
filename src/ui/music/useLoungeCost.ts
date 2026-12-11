"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePointsGate } from "../points/points-gate";
import type { PointsMemberApi } from "../points/points-member-api";
import { costFromSettings, costWithBalance, type LoungeCost } from "./lounge-cost";

/**
 * The lounge prices and the member's balance (PTS-12). Reads `/api/points/settings` and, while points are on,
 * `/api/points/me` of the current org. Newer reads make older answers stale. `reload` re-reads both. Off while `enabled`
 * is false (not checked in here: no priced action shows).
 */
export function useLoungeCost(pointsApi: PointsMemberApi, enabled: boolean) {
  const gate = usePointsGate();
  const latest = useRef(gate);
  latest.current = gate;
  const [cost, setCost] = useState<LoungeCost>({ kind: "loading" });
  const generation = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const id = ++generation.current;
    const live = () => mounted.current && id === generation.current;
    const settings = await pointsApi.settings();
    if (!live()) return;
    const base = costFromSettings(settings);
    // Keep the last balance on screen while the new one loads.
    setCost((prev) =>
      prev.kind === "on" && base.kind === "on" && prev.balance === "ready"
        ? { ...base, spend: prev.spend, balance: "ready" }
        : base,
    );
    if (settings.ok && settings.value.enabled !== latest.current.on) latest.current.refresh();
    if (base.kind !== "on") return;
    const me = await pointsApi.me();
    if (!live()) return;
    const next = costWithBalance(base, me);
    setCost(next.cost);
    if (next.pointsOff) latest.current.markOff();
  }, [pointsApi]);

  useEffect(() => {
    if (enabled) void reload();
    else generation.current++;
  }, [enabled, reload]);

  return { cost: enabled ? cost : ({ kind: "off" } as LoungeCost), reload: () => void reload() };
}
