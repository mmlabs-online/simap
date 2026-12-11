"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { shellCopy } from "./copy/shell";
import { AppShellView } from "./AppShellView";
import { badgeTotal } from "./devices/incoming-transfer";
import { portalBadgeTotal } from "./portal/portal-state";
import { OwnPhotoProvider, useOwnPhoto } from "./portal/useOwnPhoto";
import { HandoffBadgeProvider, useHandoffBadge } from "./devices/useHandoffBadge";
import { AnnouncementsProvider, useAnnouncements } from "./announcements/AnnouncementsProvider";
import { NotificationBell } from "./notifications/NotificationBell";
import { NotificationsProvider, useNotifications } from "./notifications/NotificationsProvider";
import { RequestBadgeProvider, useRequestBadge } from "./requests/useRequestBadge";
import { ReportProvider, useReport } from "./report/ReportProvider";
import { PointsGateProvider, usePointsGate } from "./points/points-gate";
import { CookieCelebrationProvider } from "./points/CookieCelebrationProvider";
import { useOwnBalance } from "./points/useOwnBalance";
import { useSession, useShellActions } from "./session";
import { SeasonController } from "./shell/SeasonController";
import { FirstRoomResolver } from "./shell/FirstRoomResolver";
import { ShownRoomProvider, useShownRoom } from "./shell/ShownRoomProvider";
import { usePushOpenRoom } from "./push/usePushOpenRoom";
import { useTabTitle } from "./shell/useTabTitle";

function ShellWithBadge({ children }: { children: ReactNode }) {
  const session = useSession();
  const actions = useShellActions();
  const pathname = usePathname() ?? "/";
  const count = useRequestBadge(pathname);
  const handoffs = useHandoffBadge(pathname);
  const photo = useOwnPhoto();
  const { openReport } = useReport();
  const { openWhatsNew } = useAnnouncements();
  const { roomId } = useShownRoom();
  const pointsOn = usePointsGate().on;
  const [balanceTick, setBalanceTick] = useState(0);
  const arrivals = useNotifications()?.arrivals ?? 0;
  const cookieBalance = useOwnBalance(pathname, balanceTick + arrivals);
  useTabTitle();
  usePushOpenRoom();
  return (
    <>
      <SeasonController />
      {roomId === null && <FirstRoomResolver />}
      <CookieCelebrationProvider
        balance={cookieBalance}
        pathname={pathname}
        pointsOn={pointsOn}
        onOwnCheckIn={() => setBalanceTick((n) => n + 1)}
      >
        <AppShellView
          session={session}
          pathname={pathname}
          actions={actions}
          pointsOn={pointsOn}
          badges={{
            devices: badgeTotal(handoffs),
            portal: portalBadgeTotal(handoffs, count),
          }}
          badgeLabels={{
            devices: shellCopy.badge.devicesBreakdown(handoffs),
            portal: shellCopy.badge.portalBreakdown(handoffs, count),
          }}
          photoUrl={photo?.url ?? null}
          onReport={() => openReport()}
          bell={<NotificationBell pathname={pathname} />}
          onWhatsNew={openWhatsNew}
          cookieBalance={cookieBalance}
        >
          {children}
        </AppShellView>
      </CookieCelebrationProvider>
    </>
  );
}

/** Connects the presentational shell to the session context, the router and the request badge. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <PointsGateProvider>
      <OwnPhotoProvider>
        <RequestBadgeProvider>
          <HandoffBadgeProvider>
            <NotificationsProvider>
              <ReportProvider>
                <AnnouncementsProvider>
                  <ShownRoomProvider>
                    <ShellWithBadge>{children}</ShellWithBadge>
                  </ShownRoomProvider>
                </AnnouncementsProvider>
              </ReportProvider>
            </NotificationsProvider>
          </HandoffBadgeProvider>
        </RequestBadgeProvider>
      </OwnPhotoProvider>
    </PointsGateProvider>
  );
}
