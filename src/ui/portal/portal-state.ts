import type { HandoffCountDto } from "@/lib/devices/types";
import type { IconName } from "@/lib/icons";
import type { Tier } from "@/lib/tier";
import { apiErrorMessage } from "../copy/api";
import { portalCopy } from "../copy/portal";
import type { PointsGate } from "../points/points-gate-state";
import type { DeviceRowHandlers } from "../devices/device-actions";
import type { PatchOutcome } from "../org/profile-form";

/** Profile first and the default (Ming, 2026-12-10). */
export const PORTAL_TABS = ["profile", "seat", "devices", "points"] as const;
export type PortalTab = (typeof PORTAL_TABS)[number];
export const DEFAULT_PORTAL_TAB: PortalTab = PORTAL_TABS[0];

/** The tabs to show: Points only while points are on (POR-01). */
export const portalTabsFor = (pointsOn: boolean): readonly PortalTab[] =>
  pointsOn ? PORTAL_TABS : PORTAL_TABS.filter((t) => t !== "points");

/** Exactly one known value is kept; anything else (none, unknown, duplicate, `points` while off) is the default tab. */
export function parsePortalTab(values: string[], pointsOn = false): PortalTab {
  const [only] = values;
  return values.length === 1 && (portalTabsFor(pointsOn) as readonly string[]).includes(only)
    ? (only as PortalTab)
    : DEFAULT_PORTAL_TAB;
}

export type PortalView =
  | { kind: "pending" }
  | { kind: "tab"; tab: PortalTab; tabs: readonly PortalTab[] };

/** `?tab=points` waits (no Profile flash) until the points gate has answered; other URLs never wait. */
export function resolvePortalView(values: string[], gate: PointsGate): PortalView {
  if (gate === "unknown" && values.length === 1 && values[0] === "points") {
    return { kind: "pending" };
  }
  const on = gate === "on";
  return { kind: "tab", tab: parsePortalTab(values, on), tabs: portalTabsFor(on) };
}

/** The page URL for a tab; the default tab keeps the URL clean. */
export function portalTabHref(pathname: string, tab: PortalTab): string {
  return tab === DEFAULT_PORTAL_TAB ? pathname : `${pathname}?tab=${tab}`;
}

export const tabId = (tab: PortalTab) => `portal-tab-${tab}`;
export const panelId = (tab: PortalTab) => `portal-panel-${tab}`;

export { nextTabIndex } from "../tab-keys";

/** The Cookies tab shows the cookie sprite instead (PortalTabs, OQ-189). */
export const PORTAL_TAB_ICONS: Record<Exclude<PortalTab, "points">, IconName> = {
  seat: "chair",
  devices: "desktop_windows",
  profile: "person",
};

/** The owner actions only: Edit, Delete, Take back, Assign and Edit holding stay on the Devices page. */
export const portalHandlers = (h: DeviceRowHandlers): DeviceRowHandlers => ({
  onPlace: h.onPlace,
  onTransfer: h.onTransfer,
  onReturn: h.onReturn,
  onExtend: h.onExtend,
  onCancelHandoff: h.onCancelHandoff,
});

/** The My Portal badge (OQ-59): transfers waiting for me, my overdue devices and my unseen request decisions. */
export const portalBadgeTotal = (c: HandoffCountDto, decisions: number): number =>
  c.incoming + c.overdue + decisions;

/** Only opening the My seat tab marks request decisions seen (POR-02). */
export const marksDecisionsSeen = (tab: PortalTab): boolean => tab === "seat";

/** `/requests` has no page of its own any more (REG-02, D74). */
export const requestsPageRedirect = "/portal?tab=seat";

/** Users have no Devices list; `/devices` sends them to My devices. */
export const devicesPageRedirect = (tier: Tier | undefined): string | null =>
  tier === "user" ? "/portal?tab=devices" : null;

type Notice = { tone: "status" | "error"; text: string };
export type StampedNotice = { seq: number; notice: Notice | null };

/** Of two stamped notice sources the one set last wins (even when it is a clear); a tie prefers `b`. */
export const latestNotice = (a: StampedNotice, b: StampedNotice): Notice | null =>
  a.seq > b.seq ? a.notice : b.notice;

/** An error notice when the incoming list or the devices list failed to refresh; null when both refreshed. */
export function refreshFailureNotice(
  incoming: unknown[] | null,
  devices: { ok: true } | { ok: false; code: string },
): Notice | null {
  if (devices.ok === false) return { tone: "error", text: apiErrorMessage(devices.code) };
  if (incoming === null) return { tone: "error", text: portalCopy.devices.refreshFailed };
  return null;
}

export type ProfileOutcomeView = {
  notice: { tone: "status" | "error"; text: string } | null;
  fieldError: "invalid" | null;
};

/** What the Profile tab shows after the PATCH answered. */
export function profileOutcome(out: PatchOutcome): ProfileOutcomeView {
  switch (out.kind) {
    case "saved":
      return { notice: { tone: "status", text: portalCopy.profile.saved }, fieldError: null };
    case "invalid":
      return { notice: null, fieldError: "invalid" };
    case "retry":
      return { notice: { tone: "error", text: portalCopy.profile.errors.retry }, fieldError: null };
    case "access": {
      const code = (out.error as { code?: unknown } | null)?.code;
      return {
        notice: {
          tone: "error",
          text: apiErrorMessage(typeof code === "string" ? code : "internal"),
        },
        fieldError: null,
      };
    }
  }
}
