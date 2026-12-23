import type { IconName } from "./icons";
import { atLeastTier, type Tier } from "./tier";
import { isCanonicalUuid } from "./validate/uuid";

export type NavId =
  | "dashboard"
  | "checkin"
  | "search"
  | "rooms"
  | "devices"
  | "members"
  | "portal"
  | "missions"
  | "approvals"
  | "groups"
  | "audit"
  | "configurations"
  | "deviceTypes"
  | "mapItems"
  | "characters"
  | "theme"
  | "music"
  | "points"
  | "gaming"
  | "announcements"
  | "ai"
  | "maintenance"
  | "roomEditor";

/** Ids of the Configurations sub-entries, in nav order. */
export type ConfigChildId =
  | "deviceTypes"
  | "mapItems"
  | "characters"
  | "theme"
  | "music"
  | "points"
  | "gaming"
  | "announcements"
  | "ai"
  | "maintenance";

export type NavItem = {
  id: NavId;
  href: string;
  icon: IconName;
  minTier: Tier;
  /** `rail`: shown in the nav rail / bottom bar. `room`: contextual action on Room detail. */
  placement: "rail" | "room";
  /** Shown only while the org has points turned on (PTS-06). */
  needsPoints?: true;
  /** Sub-entries of a nav group (Configurations, SHL-05); the group itself is a top-level item. */
  children?: readonly NavItem[];
};

export const CHECKIN_PATH = "/checkin";
export const DASHBOARD_PATH = "/dashboard";
export const CONFIGURATIONS_PATH = "/configurations";
export const THEME_PATH = "/configurations/theme";
export const MUSIC_PATH = "/configurations/music";
export const POINTS_PATH = "/configurations/points";
export const GAMING_PATH = "/configurations/gaming";
export const ANNOUNCEMENTS_PATH = "/configurations/announcements";
export const AI_SETTINGS_PATH = "/configurations/ai";
export const MAINTENANCE_PATH = "/configurations/maintenance";
export const MISSIONS_PATH = "/missions";
/** The Theme page (SHL-04, SIM-139) exists, so its entry is shown. */
export const THEME_PAGE_READY = true;

const CONFIGURATION_CHILDREN: readonly NavItem[] = [
  {
    id: "deviceTypes",
    href: "/device-types",
    icon: "category",
    minTier: "admin",
    placement: "rail",
  },
  { id: "mapItems", href: "/map-items", icon: "chair", minTier: "admin", placement: "rail" },
  { id: "characters", href: "/characters", icon: "palette", minTier: "admin", placement: "rail" },
  { id: "theme", href: THEME_PATH, icon: "contrast", minTier: "admin", placement: "rail" },
  { id: "music", href: MUSIC_PATH, icon: "library_music", minTier: "admin", placement: "rail" },
  { id: "points", href: POINTS_PATH, icon: "star", minTier: "admin", placement: "rail" },
  {
    id: "gaming",
    href: GAMING_PATH,
    icon: "sports_esports",
    minTier: "admin",
    placement: "rail",
  },
  {
    id: "announcements",
    href: ANNOUNCEMENTS_PATH,
    icon: "auto_awesome",
    minTier: "admin",
    placement: "rail",
  },
  { id: "ai", href: AI_SETTINGS_PATH, icon: "smart_toy", minTier: "admin", placement: "rail" },
  { id: "maintenance", href: MAINTENANCE_PATH, icon: "lock", minTier: "admin", placement: "rail" },
].filter((item) => THEME_PAGE_READY || item.id !== "theme") as readonly NavItem[];

const NAV_ITEMS: readonly NavItem[] = [
  // Dashboard and Members are hidden from a User's nav (D97); the pages and API stay open to them.
  { id: "dashboard", href: "/", icon: "space_dashboard", minTier: "manager", placement: "rail" },
  { id: "checkin", href: CHECKIN_PATH, icon: "meeting_room", minTier: "user", placement: "rail" },
  { id: "search", href: "/search", icon: "search", minTier: "user", placement: "rail" },
  { id: "rooms", href: "/rooms", icon: "grid_view", minTier: "manager", placement: "rail" },
  { id: "devices", href: "/devices", icon: "lan", minTier: "manager", placement: "rail" },
  { id: "members", href: "/members", icon: "group", minTier: "manager", placement: "rail" },
  { id: "portal", href: "/portal", icon: "person", minTier: "user", placement: "rail" },
  {
    id: "missions",
    href: MISSIONS_PATH,
    icon: "flag",
    minTier: "user",
    placement: "rail",
    needsPoints: true,
  },
  {
    id: "approvals",
    href: "/approvals",
    icon: "fact_check",
    minTier: "manager",
    placement: "rail",
  },
  // "groups" (/groups) is hidden from the nav while Group/Project features are on hold (D65); the page stays.
  { id: "audit", href: "/audit", icon: "history", minTier: "admin", placement: "rail" },
  {
    id: "configurations",
    href: CONFIGURATIONS_PATH,
    icon: "tune",
    minTier: "admin",
    placement: "rail",
    children: CONFIGURATION_CHILDREN,
  },
  {
    id: "roomEditor",
    href: "/rooms/[roomCode]/edit",
    icon: "edit_square",
    minTier: "admin",
    placement: "room",
  },
];

/** Hiding is UX only; the API enforces permissions (spec SYS-01). */
export function navItemsFor(tier: Tier, opts: { pointsOn?: boolean } = {}): NavItem[] {
  const items = NAV_ITEMS.filter(
    (item) => atLeastTier(tier, item.minTier) && (!item.needsPoints || opts.pointsOn === true),
  );
  if (homeFor(tier) !== "checkin") return items;
  // A User's home is the check-in view at "/"; the Dashboard moves to its own path (PRE-01, D76).
  const mapped = items.map((item) =>
    item.id === "checkin"
      ? { ...item, href: "/" }
      : item.id === "dashboard"
        ? { ...item, href: DASHBOARD_PATH }
        : item,
  );
  return [...mapped.filter((i) => i.id === "checkin"), ...mapped.filter((i) => i.id !== "checkin")];
}

export type NavSectionId = "workspace" | "me" | "admin";

/** Sidebar headings (SIM-225): which rail entries sit under which heading. */
export const NAV_SECTIONS: readonly { id: NavSectionId; items: readonly NavId[] }[] = [
  { id: "workspace", items: ["dashboard", "checkin", "search", "rooms", "members"] },
  { id: "me", items: ["portal", "missions"] },
  { id: "admin", items: ["devices", "approvals", "audit", "configurations"] },
];

/** The rail entries of `navItemsFor`, grouped under the sidebar headings; empty sections are dropped. */
export function navSectionsFor(
  tier: Tier,
  opts: { pointsOn?: boolean } = {},
): { id: NavSectionId; items: NavItem[] }[] {
  const rail = navItemsFor(tier, opts).filter((item) => item.placement === "rail");
  return NAV_SECTIONS.map((section) => ({
    id: section.id,
    items: rail.filter((item) => section.items.includes(item.id)),
  })).filter((section) => section.items.length > 0);
}

/** The view at "/": a User lands on check-in, Manager and Admin on the Dashboard (PRE-01, D76). */
export function homeFor(tier: Tier): "checkin" | "dashboard" {
  return atLeastTier(tier, "manager") ? "dashboard" : "checkin";
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** True on the item's own pages or on any page of one of its sub-entries. */
export function isGroupActive(item: NavItem, pathname: string): boolean {
  return isActive(item, pathname) || (item.children ?? []).some((c) => isActive(c, pathname));
}

/** The Configurations sub-entries an Admin sees, in order; none for lower tiers (SYS-01: UX only). */
export function configurationItemsFor(tier: Tier): NavItem[] {
  return (
    navItemsFor(tier)
      .find((i) => i.id === "configurations")
      ?.children?.slice() ?? []
  );
}

export function roomEditorHref(code: string): string {
  return `/rooms/${encodeURIComponent(code)}/edit`;
}

/** The editor with a one-shot hand-over of the floor plan suggest run (SIM-119.7c); the run id is not a secret. */
export function roomEditorAiHref(code: string, runId: string): string {
  return `${roomEditorHref(code)}?ai=${encodeURIComponent(runId)}`;
}

/** The `ai` query value when it is a canonical UUID, else null. */
export function aiRunParam(raw: string | null): string | null {
  return isCanonicalUuid(raw) ? raw : null;
}

/** Link to the room detail page, or null for a dot segment a browser would collapse out of the URL. */
export function roomDetailHref(code: string): string | null {
  if (code === "." || code === "..") return null;
  return `/rooms/${encodeURIComponent(code)}`;
}

export function deviceDetailHref(id: string): string {
  return `/devices/${encodeURIComponent(id)}`;
}
