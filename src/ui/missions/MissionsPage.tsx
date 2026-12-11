"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useApiFetch } from "../auth/api-fetch-context";
import { Card } from "../Card";
import { usePointsGate } from "../points/points-gate";
import { useSession } from "../session";
import { createMissionsApi } from "./missions-api";
import { ManageTab } from "./ManageView";
import { MyClaimsTab } from "./MyClaimsView";
import { OpenMissionsTab } from "./OpenMissionsTab";
import { MissionsView } from "./MissionsView";
import { missionsTabHref, missionsTabsFor, resolveMissionsTab } from "./missions-state";
import { useMissionPages } from "./useMissionPages";

const skeleton = (
  <div className="page-content">
    <Card className="h-48 animate-pulse">
      <div aria-busy="true" />
    </Card>
  </div>
);

function MissionsLoaded() {
  const router = useRouter();
  const pathname = usePathname() ?? "/missions";
  const searchParams = useSearchParams();
  const apiFetch = useApiFetch();
  const gate = usePointsGate();
  const session = useSession();
  const superAdmin = session?.superAdmin === true;
  const api = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const [waiting, setWaiting] = useState<number | null>(null);
  const open = useMissionPages(api.open, (page) => setWaiting(page.waiting));

  const markOff = gate.markOff;
  const off = open.errorCode === "points_off" || open.moreErrorCode === "points_off";
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);

  const tabs = missionsTabsFor(session?.tier ?? "user", superAdmin);
  const tab = resolveMissionsTab(searchParams.getAll("tab"), tabs);
  const refreshOpen = open.refresh;
  const onChanged = useCallback(() => void refreshOpen(), [refreshOpen]);

  return (
    <MissionsView
      gate={gate.state}
      tabs={tabs}
      active={tab}
      waiting={waiting}
      superAdmin={superAdmin}
      onSelect={(next) => router.replace(missionsTabHref(pathname, next), { scroll: false })}
    >
      {tab === "open" && (
        <OpenMissionsTab list={open} superAdmin={superAdmin} onPointsOff={markOff} />
      )}
      {tab === "claims" && <MyClaimsTab onChanged={onChanged} onPointsOff={markOff} />}
      {tab === "manage" && (
        <ManageTab superAdmin={superAdmin} onChanged={onChanged} onPointsOff={markOff} />
      )}
    </MissionsView>
  );
}

/** Missions page (PTS-06). `useSearchParams` sits inside `<Suspense>`. Renders only below `AuthGate`. */
export function MissionsPage() {
  return (
    <Suspense fallback={skeleton}>
      <MissionsLoaded />
    </Suspense>
  );
}
