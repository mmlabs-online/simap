import { describe, expect, it } from "vitest";
import {
  configurationItemsFor,
  deviceDetailHref,
  homeFor,
  isActive,
  isGroupActive,
  navItemsFor,
  navSectionsFor,
  roomDetailHref,
  roomEditorAiHref,
  roomEditorHref,
  aiRunParam,
  ANNOUNCEMENTS_PATH,
  MUSIC_PATH,
  GAMING_PATH,
  MAINTENANCE_PATH,
  POINTS_PATH,
  THEME_PATH,
} from "./nav";

const ids = (tier: Parameters<typeof navItemsFor>[0]) => navItemsFor(tier).map((i) => i.id);

describe("navItemsFor", () => {
  it("user sees check in, search, portal (no rooms: D108; no devices, dashboard or members: D97)", () => {
    expect(ids("user")).toEqual(["checkin", "search", "portal"]);
    expect(ids("manager")).toContain("rooms");
    expect(ids("admin")).toContain("rooms");
  });
  it("manager adds approvals but not the editor", () => {
    expect(ids("manager")).toEqual([
      "dashboard",
      "checkin",
      "search",
      "rooms",
      "devices",
      "members",
      "portal",
      "approvals",
    ]);
  });
  it("groups is hidden from the nav for every tier (D65)", () => {
    for (const tier of ["user", "manager", "admin"] as const)
      expect(ids(tier)).not.toContain("groups");
  });
  it("admin sees all items incl. roomEditor", () => {
    expect(ids("admin")).toHaveLength(11);
    expect(ids("admin")).toContain("roomEditor");
  });
  it("audit is admin only", () => {
    expect(ids("admin")).toContain("audit");
    expect(ids("manager")).not.toContain("audit");
    expect(ids("user")).not.toContain("audit");
  });
  it("configurations and its children are admin only", () => {
    expect(ids("admin")).toContain("configurations");
    for (const tier of ["manager", "user"] as const)
      for (const id of [
        "configurations",
        "deviceTypes",
        "mapItems",
        "characters",
        "theme",
        "music",
        "points",
        "gaming",
        "announcements",
        "ai",
        "maintenance",
      ])
        expect(ids(tier)).not.toContain(id);
    for (const id of [
      "deviceTypes",
      "mapItems",
      "characters",
      "theme",
      "music",
      "points",
      "gaming",
      "announcements",
      "ai",
      "maintenance",
    ])
      expect(ids("admin")).not.toContain(id);
  });
  it("configurations children in spec order", () => {
    const group = navItemsFor("admin").find((i) => i.id === "configurations")!;
    expect(group.href).toBe("/configurations");
    expect(group.icon).toBe("tune");
    expect(group.children!.map((c) => c.id)).toEqual([
      "deviceTypes",
      "mapItems",
      "characters",
      "theme",
      "music",
      "points",
      "gaming",
      "announcements",
      "ai",
      "maintenance",
    ]);
    expect(group.children!.at(-6)).toMatchObject({ href: MUSIC_PATH, icon: "library_music" });
    expect(group.children!.at(-5)).toMatchObject({ href: POINTS_PATH, icon: "star" });
    expect(group.children!.at(-4)).toMatchObject({ href: GAMING_PATH, icon: "sports_esports" });
    expect(group.children!.at(-3)).toMatchObject({
      href: ANNOUNCEMENTS_PATH,
      icon: "auto_awesome",
    });
    expect(group.children!.at(-1)).toMatchObject({ href: MAINTENANCE_PATH, icon: "lock" });
    expect(MAINTENANCE_PATH).toBe("/configurations/maintenance");
    expect(POINTS_PATH).toBe("/configurations/points");
    expect(MUSIC_PATH).toBe("/configurations/music");
    expect(THEME_PATH).toBe("/configurations/theme");
  });
  it("child hrefs keep their URLs", () => {
    const hrefs = navItemsFor("admin").find((i) => i.id === "configurations")!.children!;
    expect(hrefs.map((c) => c.href)).toEqual([
      "/device-types",
      "/map-items",
      "/characters",
      "/configurations/theme",
      "/configurations/music",
      "/configurations/points",
      "/configurations/gaming",
      "/configurations/announcements",
      "/configurations/ai",
      "/configurations/maintenance",
    ]);
  });
  it("rail items keep seatMGT order", () => {
    const items = navItemsFor("admin");
    expect(items.filter((i) => i.placement === "rail").map((i) => i.id)).toEqual([
      "dashboard",
      "checkin",
      "search",
      "rooms",
      "devices",
      "members",
      "portal",
      "approvals",
      "audit",
      "configurations",
    ]);
    expect(items.find((i) => i.id === "roomEditor")?.placement).toBe("room");
  });
});

describe("isActive", () => {
  const item = (id: string) => navItemsFor("admin").find((i) => i.id === id)!;
  it("matches by path prefix, dashboard only exactly", () => {
    expect(isActive(item("dashboard"), "/")).toBe(true);
    expect(isActive(item("dashboard"), "/rooms")).toBe(false);
    for (const p of ["/rooms", "/rooms/A1", "/rooms/A1/edit", "/rooms/"]) {
      expect(isActive(item("rooms"), p)).toBe(true);
    }
    expect(isActive(item("rooms"), "/roomsx")).toBe(false);
  });
  it("there is no My requests entry for any tier (REG-02, D74)", () => {
    for (const tier of ["user", "manager", "admin"] as const)
      expect(navItemsFor(tier).some((i) => i.href === "/requests")).toBe(false);
  });
  it("isActive: /search and /search/x active, /searchx not", () => {
    expect(isActive(item("search"), "/search")).toBe(true);
    expect(isActive(item("search"), "/search/x")).toBe(true);
    expect(isActive(item("search"), "/searchx")).toBe(false);
  });
});

describe("isGroupActive", () => {
  const group = navItemsFor("admin").find((i) => i.id === "configurations")!;
  it("is active on its own and its children's pages only", () => {
    for (const p of [
      "/device-types",
      "/device-types/x",
      "/map-items",
      "/characters",
      "/configurations",
      "/configurations/theme",
      "/configurations/music",
      "/configurations/points",
      "/configurations/gaming",
      "/configurations/announcements",
      "/configurations/ai",
      "/configurations/maintenance",
    ])
      expect(isGroupActive(group, p), p).toBe(true);
    for (const p of ["/device-typesx", "/configurationsx", "/rooms", "/"])
      expect(isGroupActive(group, p), p).toBe(false);
  });
  it("a non-group item behaves as isActive", () => {
    const rooms = navItemsFor("admin").find((i) => i.id === "rooms")!;
    expect(isGroupActive(rooms, "/rooms/A1")).toBe(true);
    expect(isGroupActive(rooms, "/roomsx")).toBe(false);
  });
});

describe("configurationItemsFor", () => {
  it("admin gets the children in order; manager and user get none", () => {
    expect(configurationItemsFor("admin").map((i) => i.id)).toEqual([
      "deviceTypes",
      "mapItems",
      "characters",
      "theme",
      "music",
      "points",
      "gaming",
      "announcements",
      "ai",
      "maintenance",
    ]);
    expect(configurationItemsFor("manager")).toEqual([]);
    expect(configurationItemsFor("user")).toEqual([]);
  });
});

describe("home per tier", () => {
  const href = (tier: Parameters<typeof navItemsFor>[0], id: string) =>
    navItemsFor(tier).find((i) => i.id === id)!.href;
  it("homeFor: user → checkin, manager/admin → dashboard", () => {
    expect(homeFor("user")).toBe("checkin");
    expect(homeFor("manager")).toBe("dashboard");
    expect(homeFor("admin")).toBe("dashboard");
  });
  it("user: check in at / first, no dashboard entry (D97); manager/admin: dashboard at /, check in at /checkin second", () => {
    expect(ids("user")[0]).toBe("checkin");
    expect(href("user", "checkin")).toBe("/");
    expect(ids("user")).not.toContain("dashboard");
    for (const tier of ["manager", "admin"] as const) {
      expect(ids(tier).slice(0, 2)).toEqual(["dashboard", "checkin"]);
      expect(href(tier, "dashboard")).toBe("/");
      expect(href(tier, "checkin")).toBe("/checkin");
    }
  });
  it("isActive: user's check in active on /; manager's check in active on /checkin, dashboard only on /", () => {
    const find = (tier: Parameters<typeof navItemsFor>[0], id: string) =>
      navItemsFor(tier).find((i) => i.id === id)!;
    expect(isActive(find("user", "checkin"), "/")).toBe(true);
    expect(isActive(find("manager", "checkin"), "/checkin")).toBe(true);
    expect(isActive(find("manager", "dashboard"), "/checkin")).toBe(false);
    expect(isActive(find("manager", "dashboard"), "/")).toBe(true);
  });
});

describe("roomEditorHref", () => {
  it("encodes the code", () => {
    expect(roomEditorHref("A 1")).toBe("/rooms/A%201/edit");
    expect(roomEditorHref("Phòng")).toBe(`/rooms/${encodeURIComponent("Phòng")}/edit`);
    expect(roomEditorHref("Phòng")).not.toContain("ò");
  });
});

describe("roomEditorAiHref and aiRunParam", () => {
  const RUN = "11111111-1111-4111-8111-111111111111";
  it("roomEditorAiHref encodes the code and appends ?ai=", () => {
    expect(roomEditorAiHref("A 1", RUN)).toBe(`/rooms/A%201/edit?ai=${RUN}`);
  });
  it("aiRunParam accepts only canonical UUIDs", () => {
    expect(aiRunParam(RUN)).toBe(RUN);
    expect(aiRunParam("AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA")).toBeNull();
    expect(aiRunParam("not-a-uuid")).toBeNull();
    expect(aiRunParam("")).toBeNull();
    expect(aiRunParam(null)).toBeNull();
  });
});

describe("roomDetailHref", () => {
  it("encodes the code", () => {
    expect(roomDetailHref("C302")).toBe("/rooms/C302");
    expect(roomDetailHref("A 1")).toBe("/rooms/A%201");
  });
  it("returns null for dot segments and keeps A..B", () => {
    expect(roomDetailHref(".")).toBeNull();
    expect(roomDetailHref("..")).toBeNull();
    expect(roomDetailHref("A..B")).toBe("/rooms/A..B");
  });
});

describe("deviceDetailHref", () => {
  it("deviceDetailHref encodes the id; isActive marks Devices on /devices/<id>", () => {
    expect(deviceDetailHref("abc")).toBe("/devices/abc");
    expect(deviceDetailHref("a/b c")).toBe("/devices/a%2Fb%20c");
    const devices = navItemsFor("manager").find((i) => i.id === "devices")!;
    expect(isActive(devices, "/devices/abc")).toBe(true);
  });
  it("every tier has portal; isActive on /portal", () => {
    for (const tier of ["user", "manager", "admin"] as const) expect(ids(tier)).toContain("portal");
    const portal = navItemsFor("user").find((i) => i.id === "portal")!;
    expect(isActive(portal, "/portal")).toBe(true);
    expect(isActive(portal, "/requests")).toBe(false);
  });
});

describe("missions nav entry (PTS-06)", () => {
  it("missions active on /missions/rules and /missions/ranking, not on /mission", () => {
    const missions = navItemsFor("user", { pointsOn: true }).find((i) => i.id === "missions")!;
    expect(isActive(missions, "/missions/rules")).toBe(true);
    expect(isActive(missions, "/missions/ranking")).toBe(true);
    expect(isActive(missions, "/mission")).toBe(false);
  });

  const TIERS = ["user", "manager", "admin"] as const;
  it("missions is hidden by default and when pointsOn is false (every tier)", () => {
    for (const tier of TIERS) {
      expect(ids(tier)).not.toContain("missions");
      expect(navItemsFor(tier, { pointsOn: false }).map((i) => i.id)).not.toContain("missions");
      expect(navItemsFor(tier, {}).map((i) => i.id)).not.toContain("missions");
    }
  });
  it("with pointsOn, missions sits right after portal for user, manager and admin; href /missions, icon flag", () => {
    for (const tier of TIERS) {
      const items = navItemsFor(tier, { pointsOn: true });
      const at = items.findIndex((i) => i.id === "missions");
      expect(at).toBeGreaterThan(0);
      expect(items[at - 1].id).toBe("portal");
      expect(items[at].href).toBe("/missions");
      expect(items[at].icon).toBe("flag");
    }
  });
  it("pointsOn does not change any other item", () => {
    for (const tier of TIERS) {
      const on = navItemsFor(tier, { pointsOn: true })
        .map((i) => i.id)
        .filter((id) => id !== "missions");
      expect(on).toEqual(ids(tier));
    }
  });
});

describe("navSectionsFor", () => {
  const sec = (tier: Parameters<typeof navSectionsFor>[0], pointsOn = false) =>
    Object.fromEntries(
      navSectionsFor(tier, { pointsOn }).map((s) => [s.id, s.items.map((i) => i.id)]),
    );
  it("user: workspace [checkin, search], me [portal]; pointsOn adds missions; no admin", () => {
    expect(sec("user")).toEqual({ workspace: ["checkin", "search"], me: ["portal"] });
    expect(sec("user", true).me).toEqual(["portal", "missions"]);
  });
  it("manager and admin: the ticket's grouping, order of navItemsFor kept, empty sections dropped", () => {
    expect(sec("manager")).toEqual({
      workspace: ["dashboard", "checkin", "search", "rooms", "members"],
      me: ["portal"],
      admin: ["devices", "approvals"],
    });
    expect(sec("admin", true)).toEqual({
      workspace: ["dashboard", "checkin", "search", "rooms", "members"],
      me: ["portal", "missions"],
      admin: ["devices", "approvals", "audit", "configurations"],
    });
  });
  it("covers every rail entry exactly once", () => {
    const flat = navSectionsFor("admin", { pointsOn: true }).flatMap((s) =>
      s.items.map((i) => i.id),
    );
    const rail = navItemsFor("admin", { pointsOn: true }).filter((i) => i.placement === "rail");
    expect([...flat].sort()).toEqual(rail.map((i) => i.id).sort());
  });
});
