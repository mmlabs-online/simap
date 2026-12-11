"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card } from "../Card";
import { shellCopy } from "../copy/shell";
import { usePointsGate } from "../points/points-gate";
import { PointsTab } from "../points/PointsTab";
import { useProfileCheckOnce } from "../points/useProfileCheckOnce";
import { useSession } from "../session";
import { MyDevicesTab } from "./MyDevicesTab";
import { MySeatTab } from "./MySeatTab";
import { PortalTabs } from "./PortalTabs";
import { ProfileTab } from "./ProfileTab";
import {
  marksDecisionsSeen,
  panelId,
  portalTabHref,
  resolvePortalView,
  tabId,
} from "./portal-state";

const skeleton = (
  <div className="page-content">
    <Card className="h-48 animate-pulse">
      <div aria-busy="true" />
    </Card>
  </div>
);

function PortalLoaded() {
  const router = useRouter();
  const pathname = usePathname() ?? "/portal";
  const searchParams = useSearchParams();
  const gate = usePointsGate();
  const session = useSession();
  // A super-admin has no member row and each of their POSTs writes an access audit row: no profile check for them.
  useProfileCheckOnce(gate.on && !session?.superAdmin);
  const view = resolvePortalView(searchParams.getAll("tab"), gate.state);
  if (view.kind === "pending") return skeleton;
  const { tab, tabs } = view;
  return (
    <div className="page-content flex flex-col gap-4">
      <h1 className="text-display text-text-primary">{shellCopy.pages.portal.title}</h1>
      <PortalTabs
        tabs={tabs}
        active={tab}
        onSelect={(next) => router.replace(portalTabHref(pathname, next), { scroll: false })}
      />
      <div role="tabpanel" id={panelId(tab)} aria-labelledby={tabId(tab)} tabIndex={0}>
        {tab === "seat" && <MySeatTab markSeen={marksDecisionsSeen(tab)} />}
        {tab === "devices" && <MyDevicesTab />}
        {tab === "profile" && <ProfileTab />}
        {tab === "points" && <PointsTab />}
      </div>
    </div>
  );
}

/** My Portal. `useSearchParams` sits inside `<Suspense>`. Renders only below `AuthGate`. */
export function PortalPage() {
  return (
    <Suspense fallback={skeleton}>
      <PortalLoaded />
    </Suspense>
  );
}
