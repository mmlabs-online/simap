export const ROOM_TABS = ["seats", "map"] as const;
export type RoomTab = (typeof ROOM_TABS)[number];
export const DEFAULT_ROOM_TAB: RoomTab = ROOM_TABS[0];

/** Exactly one known value is kept; anything else (none, unknown, duplicate) is the default tab. */
export function parseRoomTab(values: string[]): RoomTab {
  const [only] = values;
  return values.length === 1 && (ROOM_TABS as readonly string[]).includes(only)
    ? (only as RoomTab)
    : DEFAULT_ROOM_TAB;
}

/** The room URL for a tab and an optional open seat; the default tab and no seat keep it clean. */
export function roomHref(
  pathname: string,
  { tab, seat }: { tab: RoomTab; seat: string | null },
): string {
  const params: string[] = [];
  if (tab !== DEFAULT_ROOM_TAB) params.push(`tab=${tab}`);
  if (seat !== null) params.push(`seat=${encodeURIComponent(seat)}`);
  return params.length === 0 ? pathname : `${pathname}?${params.join("&")}`;
}

export const tabId = (tab: RoomTab) => `room-tab-${tab}`;
export const panelId = (tab: RoomTab) => `room-panel-${tab}`;

/** The map loads on the first visit to its tab and stays enabled after that. */
export const mapEnabled = (openedBefore: boolean, tab: RoomTab): boolean =>
  openedBefore || tab === "map";
