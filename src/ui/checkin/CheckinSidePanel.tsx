"use client";

import { useId, type ReactNode } from "react";
import { Card } from "../Card";
import { chatCopy } from "../copy/chat";
import { TabBar } from "../TabBar";

export type SidePanelTab = "chat" | "whos";

/** The check-in side panel: Chat (default) and Who's here (PRE-01, D92). Both panels stay mounted; the inactive one is hidden. */
export function CheckinSidePanel({
  tab,
  onTab,
  unread,
  present,
  chat,
  whosHere,
}: {
  tab: SidePanelTab;
  onTab: (tab: SidePanelTab) => void;
  /** Unread messages of the shown room; undefined or 0 shows no count. */
  unread: number | undefined;
  /** Members present in the shown room; undefined while unknown. */
  present: number | undefined;
  chat: ReactNode;
  whosHere: ReactNode;
}) {
  const base = useId();
  const tabId = (id: SidePanelTab) => `${base}-tab-${id}`;
  const panelId = (id: SidePanelTab) => `${base}-panel-${id}`;
  const showUnread = unread !== undefined && unread > 0;
  return (
    <Card className="flex min-h-0 flex-1 flex-col p-4 lg:overflow-hidden">
      <TabBar
        ariaLabel={chatCopy.tabsLabel}
        active={tab}
        onSelect={onTab}
        tabIdOf={tabId}
        panelIdOf={panelId}
        tabs={[
          {
            id: "chat",
            label: chatCopy.tabChat,
            ...(showUnread ? { count: unread, countLabel: chatCopy.unreadSr(unread) } : {}),
          },
          {
            id: "whos",
            label: chatCopy.tabWhosHere,
            ...(present !== undefined
              ? { count: present, countLabel: chatCopy.presentSr(present) }
              : {}),
          },
        ]}
      />
      <div
        role="tabpanel"
        id={panelId("chat")}
        aria-labelledby={tabId("chat")}
        hidden={tab !== "chat"}
        className="mt-3 flex min-h-0 flex-1 flex-col"
      >
        {chat}
      </div>
      <div
        role="tabpanel"
        id={panelId("whos")}
        aria-labelledby={tabId("whos")}
        hidden={tab !== "whos"}
        className="mt-1 min-h-0 flex-1 lg:overflow-auto"
      >
        {whosHere}
      </div>
    </Card>
  );
}
