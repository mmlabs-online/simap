import type { ReactNode } from "react";
import { Card } from "../Card";
import { missionsCopy } from "../copy/missions";
import { pointsCopy } from "../copy/points";
import { CookieShortcutCards } from "../points/ShortcutCards";
import type { PointsGate } from "../points/points-gate-state";
import { TabBar, type TabBarItem } from "../TabBar";
import { panelId, tabId, type MissionsTab } from "./missions-state";

export type MissionsViewProps = {
  gate: PointsGate;
  tabs: readonly MissionsTab[];
  active: MissionsTab;
  /** Pending claims on the caller's own missions; null or 0 shows nothing. */
  waiting: number | null;
  superAdmin: boolean;
  onSelect: (tab: MissionsTab) => void;
  /** The active tab's panel content. */
  children: ReactNode;
};

/** The Missions page shell: heading, gate states, the not-evaluated line, the waiting line and the tabs. */
export function MissionsView(p: MissionsViewProps) {
  const heading = <h1 className="text-display text-text-primary">{missionsCopy.title}</h1>;
  if (p.gate === "unknown") {
    return (
      <div className="page-content flex flex-col gap-4">
        {heading}
        <Card className="h-48 animate-pulse">
          <div aria-busy="true" />
        </Card>
      </div>
    );
  }
  if (p.gate === "off") {
    return (
      <div className="page-content flex flex-col gap-4">
        {heading}
        <Card className="flex flex-col gap-1 p-4">
          <h2 className="text-title text-text-primary">{missionsCopy.off.title}</h2>
          <p className="text-body text-text-secondary">{missionsCopy.off.body}</p>
        </Card>
      </div>
    );
  }
  const waiting = p.waiting ?? 0;
  const items: TabBarItem<MissionsTab>[] = p.tabs.map((id) => ({
    id,
    label: missionsCopy.tabs[id],
    ...(id === "manage" && waiting > 0
      ? { count: waiting, countLabel: missionsCopy.waitingCountLabel(waiting) }
      : {}),
  }));
  return (
    <div className="page-content flex flex-col gap-4">
      {heading}
      <p className="text-caption text-text-secondary">{pointsCopy.tab.notEvaluated}</p>
      <CookieShortcutCards />
      {p.superAdmin && (
        <p className="text-label text-text-secondary">{missionsCopy.superAdminNote}</p>
      )}
      {waiting > 0 && (
        <p role="status" className="text-label font-semibold text-text-primary">
          {missionsCopy.waitingLine(waiting)}
        </p>
      )}
      <TabBar
        tabs={items}
        active={p.active}
        onSelect={p.onSelect}
        ariaLabel={missionsCopy.tabsLabel}
        tabIdOf={tabId}
        panelIdOf={panelId}
      />
      <div role="tabpanel" id={panelId(p.active)} aria-labelledby={tabId(p.active)} tabIndex={0}>
        <h2 className="sr-only">{missionsCopy.tabs[p.active]}</h2>
        {p.children}
      </div>
    </div>
  );
}
