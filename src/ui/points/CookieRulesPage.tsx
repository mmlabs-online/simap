"use client";

import { useCallback, useEffect, useMemo } from "react";
import type { PointsPublicSettings } from "@/lib/points/history";
import { useApiFetch } from "../auth/api-fetch-context";
import { createWardrobeApi } from "../characters/wardrobe-api";
import { useLoaded } from "../characters/useLoaded";
import { createPetBattleApi } from "../gaming/pet-battle-api";
import { createTugApi } from "../gaming/tug-api";
import { createXidachApi } from "../gaming/xidach-api";
import { createMissionsApi } from "../missions/missions-api";
import {
  battleRule,
  buildCookieRules,
  type BattleRule,
  type LotteryRule,
  type OpenMissions,
  type PricedItem,
  tugRule,
  xidachRule,
} from "./cookie-rules-rows";
import { CookieRulesView } from "./CookieRulesView";
import { usePointsGate } from "./points-gate";
import { createPointsMemberApi } from "./points-member-api";

type Loaded = {
  settings: PointsPublicSettings;
  missions: OpenMissions | null;
  items: PricedItem[] | null;
  lottery: LotteryRule | null;
  battle: BattleRule | null;
  xidach: boolean;
  tug: boolean;
};

/** Cookie rules (PTS-13): the public settings, the open missions, the wardrobe prices and the game settings, read when the page opens. No write. */
export function CookieRulesPage() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const missionsApi = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const wardrobeApi = useMemo(() => createWardrobeApi(apiFetch), [apiFetch]);
  const petBattleApi = useMemo(() => createPetBattleApi(apiFetch), [apiFetch]);
  const xidachApi = useMemo(() => createXidachApi(apiFetch), [apiFetch]);
  const tugApi = useMemo(() => createTugApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();

  const load = useCallback(async () => {
    const [settings, missions, wardrobe, lottery, battle, xidach, tug] = await Promise.all([
      api.publicSettings(),
      missionsApi.open(),
      wardrobeApi.load(),
      api.lotteryRules(),
      petBattleApi.get(),
      xidachApi.get(),
      tugApi.get(),
    ]);
    if (!settings.ok) return { ok: false as const, code: settings.code };
    if (!missions.ok && missions.code === "points_off") {
      return { ok: false as const, code: "points_off" };
    }
    const value: Loaded = {
      settings: settings.value,
      missions: missions.ok
        ? {
            count: missions.value.items.length,
            more: missions.value.nextCursor !== null,
          }
        : null,
      lottery: lottery.ok ? lottery.value.on : null,
      battle: battle.ok ? battleRule(battle.value) : null,
      xidach: xidach.ok && xidachRule(xidach.value),
      tug: tug.ok && tugRule(tug.value),
      items: wardrobe.ok ? Object.values(wardrobe.value.items).flat() : null,
    };
    return { ok: true as const, value };
  }, [api, missionsApi, wardrobeApi, petBattleApi, xidachApi, tugApi]);
  const loaded = useLoaded(load);

  const markOff = gate.markOff;
  const off = loaded.errorCode === "points_off" || loaded.data?.settings.enabled === false;
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);

  const rules = useMemo(
    () =>
      loaded.data
        ? buildCookieRules(
            loaded.data.settings,
            loaded.data.missions,
            loaded.data.items,
            loaded.data.lottery,
            loaded.data.battle,
            loaded.data.xidach,
            loaded.data.tug,
          )
        : null,
    [loaded.data],
  );

  return (
    <CookieRulesView
      gate={gate.state}
      status={loaded.status}
      rules={rules}
      errorCode={loaded.errorCode}
      onRetry={() => void loaded.reload()}
    />
  );
}
