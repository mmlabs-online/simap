import type { HandoffCountDto } from "@/lib/devices/types";
import type { NavId } from "@/lib/nav";
import type { Tier } from "@/lib/tier";

const newDecisions = (n: number) => (n === 1 ? "1 new decision" : `${n} new decisions`);
const incomingTransfers = (n: number) =>
  n === 1 ? "1 incoming transfer" : `${n} incoming transfers`;
const pendingReturns = (n: number) => (n === 1 ? "1 pending return" : `${n} pending returns`);
const extensionRequests = (n: number) =>
  n === 1 ? "1 extension request" : `${n} extension requests`;
const overdueDevices = (n: number) => (n === 1 ? "1 overdue device" : `${n} overdue devices`);
/** The Devices badge text: incoming transfers, pending returns, extension requests and overdue devices, zero parts left out. */
const devicesBreakdown = (c: HandoffCountDto) => {
  const parts: [number, string][] = [
    [c.incoming, incomingTransfers(c.incoming)],
    [c.returns, pendingReturns(c.returns)],
    [c.extensions, extensionRequests(c.extensions)],
    [c.overdue, overdueDevices(c.overdue)],
  ];
  const shown = parts.filter(([n]) => n > 0);
  if (shown.length === 0) return incomingTransfers(0);
  if (shown.length === 1) return shown[0][1];
  const total = shown.reduce((sum, [n]) => sum + n, 0);
  return `${total} pending items: ${shown.map(([, text]) => text).join(", ")}`;
};

/** The My Portal badge text: incoming transfers, the caller's overdue devices and unseen decisions, zero parts left out. */
const portalBreakdown = (c: HandoffCountDto, decisions: number) => {
  const parts: [number, string][] = [
    [c.incoming, incomingTransfers(c.incoming)],
    [c.overdue, overdueDevices(c.overdue)],
    [decisions, newDecisions(decisions)],
  ];
  const shown = parts.filter(([n]) => n > 0);
  if (shown.length === 0) return incomingTransfers(0);
  if (shown.length === 1) return shown[0][1];
  const total = shown.reduce((sum, [n]) => sum + n, 0);
  return `${total} pending items: ${shown.map(([, text]) => text).join(", ")}`;
};

/** English strings for the app shell and the route skeletons (D36). */
export const shellCopy = {
  brand: "simap",
  help: {
    open: "Help and app info",
    close: "Close help menu",
    credits: "Credits",
    versionLabel: "Version",
    version: (v: string) =>
      v === "dev" ? "Development build (no release tag)" : `simap release ${v}`,
  },
  sidebar: { collapse: "Collapse menu", expand: "Expand menu" },
  navLabel: "Main navigation",
  skipLink: "Skip to main content",
  nav: {
    dashboard: "Dashboard",
    checkin: "Home",
    search: "Search",
    rooms: "Rooms",
    devices: "Devices",
    members: "Members",
    portal: "My Portal",
    missions: "Missions",
    approvals: "Approvals",
    groups: "Groups",
    audit: "Audit log",
    configurations: "Configurations",
    deviceTypes: "Device types",
    mapItems: "Map items",
    characters: "Characters",
    theme: "Theme",
    music: "Music",
    points: "Cookies",
    gaming: "Gaming",
    announcements: "Announcements",
    ai: "AI",
    maintenance: "Maintenance",
    roomEditor: "Edit room layout",
  } satisfies Record<NavId, string>,
  tiers: {
    user: "User",
    manager: "Manager",
    admin: "Admin",
  } satisfies Record<Tier, string>,
  actions: {
    switchOrg: "Switch organization",
    refreshPermissions: "Refresh permissions",
    signOut: "Sign out",
    toggleTheme: "Toggle light/dark theme",
    profile: "Open my profile",
  },
  /** The Admin bar while the org is in maintenance (SHL-08). */
  maintenanceNotice: {
    label: "Maintenance notice",
    body: "Maintenance is on. Only admins can use this organization.",
    link: "Manage",
  },
  navSections: { workspace: "Workspace", me: "Me", admin: "Admin" },
  /** The labelled organization chip in the header (SIM-225). */
  orgChip: {
    caption: "Organization",
    switchLabel: (org: string) => `Switch organization, current: ${org}`,
  },
  /** The avatar menu in the header (SIM-225). */
  accountMenu: { open: "Account menu", close: "Close account menu", profile: "Profile" },
  /** The header cookie balance (BUG-024); `amount` is already formatted with formatPoints. */
  cookieBalance: { label: (amount: string) => `Cookies: ${amount}` },
  roomSwitcher: {
    label: "Room",
    placeholder: "Select a room",
    noMatch: "No rooms match",
    option: (code: string, name: string) => `${code} - ${name}`,
    lobbyOption: (code: string, name: string) => `${code} - ${name} (Lobby)`,
  },
  signedOut: {
    title: "Signed out",
    body: "Sign in with your mmlabs account to continue.",
    signIn: "Sign in",
  },
  badge: {
    newDecisions,
    incomingTransfers,
    pendingReturns,
    extensionRequests,
    overdueDevices,
    devicesBreakdown,
    portalBreakdown,
    /** Screen-reader text per nav entry; an entry not listed falls back to `newDecisions`. */
    byNav: {
      devices: incomingTransfers,
      portal: incomingTransfers,
    } as Partial<Record<NavId, (n: number) => string>>,
    overflow: "9+",
  },
  pages: {
    dashboard: { title: "Dashboard", empty: "No data yet." },
    checkin: { title: "Check in", empty: "No data yet." },
    rooms: { title: "Rooms", empty: "No rooms yet." },
    roomDetail: { title: "Room details", empty: "No data yet." },
    deviceDetail: { title: "Device details", empty: "No data yet." },
    roomEditor: { title: "Edit room layout", empty: "No data yet." },
    members: { title: "Members", empty: "No members yet." },
    devices: { title: "Devices", empty: "No devices yet." },
    myRequests: { title: "My requests", empty: "You have no seat requests yet." },
    portal: { title: "My Portal", empty: "Nothing to show yet." },
    approvals: { title: "Approvals", empty: "No pending requests." },
    groups: { title: "Groups and projects", empty: "No groups or projects yet." },
    audit: { title: "Audit log", empty: "No audit entries yet." },
    deviceTypes: { title: "Device types", empty: "No device types yet." },
    mapItems: { title: "Map items", empty: "No map items yet." },
  },
} as const;
