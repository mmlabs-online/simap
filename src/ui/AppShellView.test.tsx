import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NavId } from "@/lib/nav";
import type { DevBadge } from "@/lib/session";
import type { Tier } from "@/lib/tier";
import { AppShellView } from "./AppShellView";
import { devTokenCopy } from "./copy/dev-token";
import { reportCopy } from "./copy/report";
import { shellCopy } from "./copy/shell";
import { formatPoints } from "./points/history-format";

const render = (tier: Tier | null, pathname = "/") =>
  renderToStaticMarkup(
    <AppShellView
      session={tier ? { tier, email: "an.nguyen@example.invalid", orgName: "Tổ chức" } : null}
      pathname={pathname}
      actions={{}}
    >
      <p>child-marker</p>
    </AppShellView>,
  );

const hrefs = (html: string) =>
  [...(/<nav[\s\S]*<\/nav>/.exec(html)?.[0] ?? "").matchAll(/<a [^>]*href="([^"]+)"/g)].map(
    (m) => m[1],
  );

describe("AppShellView", () => {
  it("keeps the switch-org button and the dev badge outside the clipping header wrapper", () => {
    const html = renderToStaticMarkup(
      <AppShellView
        session={{
          tier: "user",
          email: "a@example.invalid",
          orgName: "Tổ chức",
          devToken: { label: "PROD", tooltip: "t", prod: true },
        }}
        pathname="/"
        actions={{ switchOrg: () => {} }}
      >
        <p>x</p>
      </AppShellView>,
    );
    const header = /<header[\s\S]*<\/header>/.exec(html)![0];
    const wrapper = /<div class="[^"]*overflow-hidden[^"]*">([\s\S]*?)<\/div>/.exec(header)![1];
    expect(wrapper).not.toContain("Tổ chức");
    expect(wrapper).not.toContain(shellCopy.actions.switchOrg);
    expect(wrapper).not.toContain("PROD");
    expect(header).toContain(shellCopy.actions.switchOrg);
    expect(header).toContain("PROD");
  });

  it("shows the org name; the switch button only when switchOrg is given", () => {
    const withAction = renderToStaticMarkup(
      <AppShellView
        session={{ tier: "user", email: "a@example.invalid", orgName: "Tổ chức" }}
        pathname="/"
        actions={{ switchOrg: () => {} }}
      >
        <p>x</p>
      </AppShellView>,
    );
    expect(withAction).toContain("Tổ chức");
    expect(withAction).toContain(shellCopy.actions.switchOrg);
    const without = render("user");
    expect(without).toContain("Tổ chức");
    expect(without).not.toContain(shellCopy.actions.switchOrg);
  });

  it("org chip: caption Organization + org name; a button only with switchOrg", () => {
    const shell = (switchOrg?: () => void) =>
      renderToStaticMarkup(
        <AppShellView
          session={{ tier: "user", email: "a@example.invalid", orgName: "Việt Nam" }}
          pathname="/"
          actions={{ switchOrg }}
        >
          <p>x</p>
        </AppShellView>,
      );
    const withSwitch = shell(() => {});
    expect(withSwitch).toContain(shellCopy.orgChip.caption);
    expect(withSwitch).toContain("Việt Nam");
    expect(withSwitch).toContain(`aria-label="${shellCopy.orgChip.switchLabel("Việt Nam")}"`);
    const plain = shell();
    expect(plain).toContain(shellCopy.orgChip.caption);
    expect(plain).not.toContain("Switch organization");
    expect(/<[a-z]+ [^>]*data-slot="org-chip"/.exec(plain)![0].startsWith("<div")).toBe(true);
  });

  it("the header has the avatar menu trigger and no Sign out or Refresh permissions button", () => {
    const header = /<header[\s\S]*<\/header>/.exec(render("user"))![0];
    expect(header).toContain('data-slot="avatar-menu"');
    expect(header).toContain(`aria-label="${shellCopy.accountMenu.open}"`);
    expect(header).not.toContain(shellCopy.actions.signOut);
    expect(header).not.toContain(shellCopy.actions.refreshPermissions);
    expect(render(null)).not.toContain('data-slot="avatar-menu"');
  });

  it("header avatar initials come from session.displayName; the email local part is the fallback", () => {
    const avatar = (displayName?: string) => {
      const html = renderToStaticMarkup(
        <AppShellView
          session={{ tier: "user", email: "mo.ng@example.invalid", orgName: "Org", displayName }}
          pathname="/"
          actions={{}}
        >
          <p>x</p>
        </AppShellView>,
      );
      return /data-slot="avatar-menu"[\s\S]*?<\/button>/.exec(html)![0];
    };
    expect(avatar("Minh Châu")).toContain(">MC<");
    expect(avatar("Minh Châu")).not.toContain(">MN<");
    expect(avatar()).toContain(">MN<");
  });

  it("photoUrl renders the header avatar as an img; no photoUrl keeps the initials", () => {
    const shell = (photoUrl?: string | null) =>
      renderToStaticMarkup(
        <AppShellView
          session={{ tier: "user", email: "an.nguyen@example.invalid", orgName: "Tổ chức" }}
          pathname="/"
          actions={{}}
          photoUrl={photoUrl}
        >
          <p>x</p>
        </AppShellView>,
      );
    expect(shell("blob:me")).toContain('src="blob:me"');
    const plain = shell(null);
    expect(plain).not.toContain('src="blob:');
    expect(plain).toContain("AN");
  });

  it("help button: every tier, outside header and nav, absent when signed out; no report button, version or Credits link in the header", () => {
    const fab = `aria-label="${shellCopy.help.open}"`;
    for (const tier of ["user", "manager", "admin"] as const) {
      const html = render(tier, "/rooms");
      expect(html).toContain('data-slot="help-fab"');
      expect(html).toContain(fab);
      expect(html).toContain('aria-expanded="false"');
      const header = /<header[\s\S]*<\/header>/.exec(html)?.[0] ?? "";
      const nav = /<nav[\s\S]*<\/nav>/.exec(html)?.[0] ?? "";
      for (const part of [header, nav]) {
        expect(part).not.toContain(fab);
        expect(part).not.toContain(reportCopy.open);
        expect(part).not.toContain('href="/credits"');
      }
      expect(header).not.toContain("simap release");
      expect(hrefs(html)).not.toContain("/credits");
    }
    const out = render(null);
    expect(out).not.toContain(fab);
    expect(out).not.toContain('data-slot="help-fab"');
  });

  it("devToken: badge shown, sign-out and switch absent; prod variant is red and says so", () => {
    const shell = (devToken?: DevBadge) =>
      renderToStaticMarkup(
        <AppShellView
          session={{ tier: "user", email: "a@example.invalid", devToken }}
          pathname="/"
          actions={{ switchOrg: () => {}, signOut: () => {} }}
        >
          <p>x</p>
        </AppShellView>,
      );
    const dev = shell(devTokenCopy.badge);
    expect(dev).toContain(devTokenCopy.badge.label);
    expect(dev).toContain("bg-warning-tint text-warning");
    expect(dev).toContain("border-warning");
    expect(dev).toContain("rounded-sm");
    expect(dev).not.toContain(shellCopy.actions.signOut);
    const prod = shell({ ...devTokenCopy.prodBadge, prod: true });
    expect(prod).toContain("Production data");
    expect(prod).toContain("bg-danger-tint text-danger");
    expect(prod).toContain("border-danger");
    expect(prod).not.toContain(devTokenCopy.badge.label);
    expect(prod).not.toContain(shellCopy.actions.signOut);
  });

  it("no devToken: no badge, sign-out still rendered", () => {
    const html = render("user");
    expect(html).not.toContain(devTokenCopy.badge.label);
    expect(html).not.toContain("bg-warning-tint");
    const header = /<header[\s\S]*<\/header>/.exec(html)![0];
    expect(header).not.toContain(shellCopy.actions.signOut);
  });

  it("signed out shows the sign-in placeholder and no nav", () => {
    const html = render(null);
    expect(html).toContain(shellCopy.signedOut.title);
    expect(html).not.toContain("<nav");
    expect(html).not.toContain(shellCopy.actions.signOut);
    expect(html).not.toContain("child-marker");
  });

  it("rooms link: absent for a user (rail and bottom bar), present for manager and admin", () => {
    expect(render("user")).not.toContain('href="/rooms"');
    for (const tier of ["manager", "admin"] as const) {
      expect(render(tier).split('href="/rooms"').length).toBeGreaterThan(1);
    }
  });

  it("admin on /rooms/A1: nav landmark, 10 links, one aria-current", () => {
    const html = render("admin", "/rooms/A1");
    expect(html).toContain(`<nav aria-label="${shellCopy.navLabel}"`);
    expect(hrefs(html)).toEqual([
      "/",
      "/checkin",
      "/search",
      "/rooms",
      "/members",
      "/portal",
      "/devices",
      "/approvals",
      "/audit",
      "/configurations",
    ]);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(
      /<a [^>]*aria-current="page"[^>]*href="\/rooms"/.test(html) ||
        /<a [^>]*href="\/rooms"[^>]*aria-current="page"/.test(html),
    ).toBe(true);
    expect(html).toContain(shellCopy.tiers.admin);
    expect(html).toContain('href="#main"');
    expect(html).toContain(shellCopy.skipLink);
    expect(html).toContain('<main id="main"');
    expect(html).toContain("child-marker");
  });

  it("role badge is hidden below lg by its wrapper, not by its own class", () => {
    const html = render("admin");
    expect(html).toContain('<span class="hidden lg:inline-flex"><span class="inline-flex');
    expect(html).not.toMatch(/class="inline-flex[^"]*hidden/);
  });

  it("has no room switcher bar: the switcher lives on the check-in page only", () => {
    const html = render("admin");
    expect(html).not.toContain(shellCopy.roomSwitcher.placeholder);
    expect(html.indexOf("<main")).toBeGreaterThan(html.indexOf("</header>"));
    expect(html.slice(html.indexOf("</header>"), html.indexOf("<main"))).not.toContain("<select");
  });

  it("every tier labels the check-in entry Home; user first link is /, manager and admin have /checkin", () => {
    const manager = render("manager");
    expect(hrefs(manager)).toContain("/checkin");
    expect(manager).toContain(`>${shellCopy.nav.checkin}<`);
    const user = render("user");
    expect(hrefs(user)[0]).toBe("/");
    expect(hrefs(user)).not.toContain("/dashboard");
    expect(hrefs(user)).not.toContain("/members");
    expect(hrefs(user)).not.toContain("/checkin");
    expect(/<a [^>]*href="\/"[^>]*>[\s\S]*?Home/.test(user)).toBe(true);
    expect(shellCopy.nav.checkin).toBe("Home");
    const admin = render("admin");
    expect(hrefs(admin)).toContain("/checkin");
    expect(admin).toContain(`>${shellCopy.nav.checkin}<`);
  });

  it("user has no approvals link; manager has it; no tier has a groups link (D65)", () => {
    expect(hrefs(render("user"))).not.toContain("/approvals");
    expect(hrefs(render("manager"))).toContain("/approvals");
    expect(hrefs(render("user"))).not.toContain("/groups");
    expect(hrefs(render("manager"))).not.toContain("/groups");
  });

  it("bell slot renders after the theme toggle and before the refresh button for every tier; not rendered signed out", () => {
    const html = (tier: Tier | null) =>
      renderToStaticMarkup(
        <AppShellView
          session={tier ? { tier, email: "a@example.invalid", orgName: "Org" } : null}
          pathname="/"
          actions={{}}
          bell={<i data-bell="x" />}
        >
          <p>x</p>
        </AppShellView>,
      );
    for (const tier of ["user", "manager", "admin"] as const) {
      const header = /<header[\s\S]*<\/header>/.exec(html(tier))![0];
      const bell = header.indexOf('data-bell="x"');
      expect(bell).toBeGreaterThan(header.indexOf(shellCopy.actions.toggleTheme));
      expect(header.indexOf(shellCopy.actions.toggleTheme)).toBeGreaterThan(-1);
      expect(bell).toBeLessThan(header.indexOf('data-slot="avatar-menu"'));
      expect(header).toContain("has-[[data-slot=notification-panel]]:z-[35]");
    }
    expect(html(null)).not.toContain('data-bell="x"');
  });

  describe("nav badge", () => {
    const withBadges = (
      tier: Tier,
      badges?: Partial<Record<NavId, number>>,
      badgeLabels?: Partial<Record<NavId, string>>,
    ) =>
      renderToStaticMarkup(
        <AppShellView
          session={{ tier, email: "a@example.invalid" }}
          pathname="/"
          actions={{}}
          badges={badges}
          badgeLabels={badgeLabels}
        >
          <p>x</p>
        </AppShellView>,
      );
    const link = (html: string, href: string) =>
      new RegExp(`<a [^>]*href="${href}"[^>]*>.*?</a>`).exec(html)?.[0] ?? "";

    const portalLabel = (decisions: number) =>
      shellCopy.badge.portalBreakdown(
        { incoming: 0, returns: 0, extensions: 0, overdue: 0 },
        decisions,
      );
    it("portal badge: numeral aria-hidden, sr-only text from the label", () => {
      const three = link(withBadges("user", { portal: 3 }, { portal: portalLabel(3) }), "/portal");
      expect(three).toMatch(/<span aria-hidden="true" class="absolute[^>]*>3</);
      expect(three).toContain(`<span class="sr-only">${shellCopy.badge.newDecisions(3)}</span>`);
    });
    it("portal badge caps at 9+ visibly and keeps the exact count for screen readers", () => {
      const many = link(withBadges("user", { portal: 12 }, { portal: portalLabel(12) }), "/portal");
      expect(many).toMatch(/<span aria-hidden="true" class="absolute[^>]*>9\+</);
      expect(many).toContain("12 new decisions");
    });
    it("portal 0 or no prop: no badge markup", () => {
      for (const b of [undefined, { portal: 0 }]) {
        const html = withBadges("user", b);
        expect(link(html, "/portal")).not.toContain('<span aria-hidden="true" class="absolute');
        expect(html).not.toContain("new decision");
      }
    });
    it("no tier has a /requests link (REG-02)", () => {
      for (const tier of ["user", "manager", "admin"] as const)
        expect(withBadges(tier)).not.toContain('href="/requests"');
    });
    it("devices badge: numeral aria-hidden, sr-only '3 incoming transfers' / '1 incoming transfer'", () => {
      const three = link(withBadges("manager", { devices: 3 }), "/devices");
      expect(three).toMatch(/<span aria-hidden="true" class="absolute[^>]*>3</);
      expect(three).toContain(
        `<span class="sr-only">${shellCopy.badge.incomingTransfers(3)}</span>`,
      );
      expect(three).toContain("3 incoming transfers");
      expect(link(withBadges("manager", { devices: 1 }), "/devices")).toContain(
        "1 incoming transfer<",
      );
    });
    it("portal badge: count and label render on My Portal; a User has no Devices entry", () => {
      const label = shellCopy.badge.portalBreakdown(
        { incoming: 2, returns: 0, extensions: 0, overdue: 1 },
        0,
      );
      const html = withBadges("user", { portal: 3 }, { portal: label });
      const portal = link(html, "/portal");
      expect(portal).toMatch(/<span aria-hidden="true" class="absolute[^>]*>3</);
      expect(portal).toContain(`<span class="sr-only">${label}</span>`);
      expect(html).not.toContain('href="/devices"');
    });
    it("devices 12: 9+ visible, '12 incoming transfers' for screen readers", () => {
      const many = link(withBadges("manager", { devices: 12 }), "/devices");
      expect(many).toMatch(/<span aria-hidden="true" class="absolute[^>]*>9\+</);
      expect(many).toContain("12 incoming transfers");
    });
    it("devices 0 or missing: no badge markup, no 'incoming transfer' text", () => {
      for (const b of [undefined, { devices: 0 }]) {
        const html = withBadges("manager", b);
        expect(link(html, "/devices")).not.toContain('<span aria-hidden="true" class="absolute');
        expect(html).not.toContain("incoming transfer");
      }
    });
    it("portal and devices together: each link has its own text", () => {
      const html = withBadges("manager", { portal: 2, devices: 5 }, { portal: portalLabel(2) });
      expect(link(html, "/portal")).toContain("2 new decisions");
      expect(link(html, "/portal")).not.toContain("incoming transfer");
      expect(link(html, "/devices")).toContain("5 incoming transfers");
      expect(link(html, "/devices")).not.toContain("new decision");
    });
    it("devices badge with badgeLabels: numeral is the given count, sr-only is the label; without badgeLabels the old text", () => {
      const label = shellCopy.badge.devicesBreakdown({
        incoming: 2,
        returns: 1,
        extensions: 0,
        overdue: 0,
      });
      const both = link(withBadges("admin", { devices: 3 }, { devices: label }), "/devices");
      expect(both).toMatch(/<span aria-hidden="true" class="absolute[^>]*>3</);
      expect(both).toContain(`<span class="sr-only">${label}</span>`);
      expect(both).not.toContain("3 incoming transfers");
      expect(link(withBadges("admin", { devices: 3 }), "/devices")).toContain(
        "3 incoming transfers",
      );
    });
    it("devicesBreakdown: one part alone, several parts as 'N pending items: ...', zero parts left out", () => {
      const c = (incoming: number, returns: number, extensions: number, overdue: number) =>
        shellCopy.badge.devicesBreakdown({ incoming, returns, extensions, overdue });
      expect(c(2, 0, 0, 0)).toBe(shellCopy.badge.incomingTransfers(2));
      expect(c(0, 1, 0, 0)).toBe("1 pending return");
      expect(c(0, 3, 0, 0)).toBe("3 pending returns");
      expect(c(0, 0, 0, 1)).toBe("1 overdue device");
      expect(c(0, 0, 0, 2)).toBe("2 overdue devices");
      expect(c(2, 1, 0, 0)).toBe("3 pending items: 2 incoming transfers, 1 pending return");
      expect(c(0, 0, 1, 0)).toBe("1 extension request");
      expect(c(0, 0, 3, 0)).toBe("3 extension requests");
      expect(c(2, 1, 3, 1)).toBe(
        "7 pending items: 2 incoming transfers, 1 pending return, 3 extension requests, 1 overdue device",
      );
    });
    it("a badge for a nav id the tier cannot see is not rendered", () => {
      const html = withBadges("user", { approvals: 2 });
      expect(html).not.toContain("/approvals");
      expect(html).not.toContain("2 new decisions");
    });
  });
});

const PALETTE =
  /^(?:[\w-]+:)*(?:bg|text|border)-(?:red|amber|orange|yellow|green|blue|gray|slate|zinc|neutral|stone)-\d{2,3}$/;

const classesOf = (html: string, re: RegExp) => {
  const tag = new RegExp(`<[a-z0-9]+ [^>]*${re.source}[^>]*>`).exec(html)?.[0] ?? "";
  return (/class="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/).filter(Boolean);
};
const navHtml = (html: string) => /<nav[\s\S]*<\/nav>/.exec(html)?.[0] ?? "";
const allClasses = (html: string) =>
  [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean));

describe("AppShellView slice 4: sidebar, controls, tokens", () => {
  it("sidebar from md, no lg: classes in the nav", () => {
    const html = render("admin");
    expect(classesOf(html, /<\/?div/)).toBeDefined();
    expect(html).toContain("flex-col-reverse md:flex-row");
    const nav = classesOf(html, /aria-label="[^"]*"[^>]*class="flex-none/);
    const navTag = /<nav [^>]*>/.exec(html)![0];
    for (const c of [
      "md:w-sidebar",
      "md:flex-col",
      "md:border-r",
      "border-divider",
      "bg-surface",
      "md:overflow-y-auto",
    ]) {
      expect(navTag, c).toContain(c);
    }
    expect(nav).toBeDefined();
    expect(allClasses(navHtml(html)).filter((c) => c.startsWith("lg:"))).toEqual([]);
  });

  it("nav links and labels use the control scale", () => {
    const nav = navHtml(render("admin"));
    const links = [...nav.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) {
      for (const c of ["min-h-16", "md:min-h-control", "md:flex-row", "md:w-full", "rounded-lg"]) {
        expect(l, c).toContain(c);
      }
    }
    const labels = [...nav.matchAll(/<span class="text-caption md:text-label[^"]*"/g)];
    expect(labels).toHaveLength(links.length);
  });

  it("active entry has one indicator inside its link", () => {
    for (const [tier, path, href] of [
      ["admin", "/rooms/A1", "/rooms"],
      ["user", "/", "/"],
    ] as const) {
      const nav = navHtml(render(tier, path));
      const hits = nav.match(/data-slot="nav-indicator"/g) ?? [];
      expect(hits).toHaveLength(1);
      const link = new RegExp(`<a [^>]*href="${href}"[^>]*>([\\s\\S]*?)</a>`).exec(nav)![1];
      expect(link).toContain('data-slot="nav-indicator"');
      expect(link).toMatch(
        /<span aria-hidden="true" data-slot="nav-indicator" class="[^"]*bg-workspace-primary/,
      );
    }
  });

  describe("Configurations group", () => {
    const group = (html: string, slot: string) =>
      new RegExp(
        `<div data-slot="${slot}"[^>]*>([\\s\\S]*?)(?=<div data-slot="nav-group-|</nav>)`,
      ).exec(navHtml(html))![1];

    it("manager and user have no Configurations entry or sub-entry links", () => {
      for (const tier of ["manager", "user"] as const) {
        const html = render(tier, "/");
        for (const h of ["/configurations", "/device-types", "/map-items", "/characters"])
          expect(hrefs(html)).not.toContain(h);
        expect(navHtml(html)).not.toContain(shellCopy.nav.configurations);
      }
    });

    it("expanded group is open on a child page with the child current", () => {
      const html = render("admin", "/map-items");
      const nav = navHtml(html);
      const header = /<button[^>]*aria-controls="([^"]+)"[^>]*>/.exec(
        group(html, "nav-group-expanded"),
      )!;
      expect(header[0]).toContain('aria-expanded="true"');
      expect(group(html, "nav-group-expanded")).toContain(`<ul id="${header[1]}"`);
      const subs = [...nav.matchAll(/<a [^>]*data-slot="nav-subitem"[^>]*>/g)].map((m) => m[0]);
      const subHrefs = subs.map((l) => /href="([^"]+)"/.exec(l)![1]);
      expect(subHrefs).toEqual([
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
      for (const l of subs)
        expect(l).toContain("pl-[calc(var(--space-3)+var(--space-8)+var(--space-3))]");
      expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
      expect(
        subs
          .filter((l) => l.includes('aria-current="page"'))
          .map((l) => /href="([^"]+)"/.exec(l)![1]),
      ).toEqual(["/map-items"]);
      for (const slot of ["nav-group-mobile", "nav-group-expanded", "nav-group-rail"])
        expect(group(html, slot).match(/data-slot="nav-indicator"/g), slot).toHaveLength(1);
    });

    it("admin on /configurations/theme: the Theme sub-item is the current one in the expanded group", () => {
      const html = render("admin", "/configurations/theme");
      const subs = [...navHtml(html).matchAll(/<a [^>]*data-slot="nav-subitem"[^>]*>/g)].map(
        (m) => m[0],
      );
      expect(
        subs
          .filter((l) => l.includes('aria-current="page"'))
          .map((l) => /href="([^"]+)"/.exec(l)![1]),
      ).toEqual(["/configurations/theme"]);
    });

    it("expanded group is closed off its pages", () => {
      const html = render("admin", "/rooms");
      const expanded = group(html, "nav-group-expanded");
      expect(expanded).toContain('aria-expanded="false"');
      expect(expanded).not.toContain("nav-subitem");
      expect(expanded).not.toContain("nav-indicator");
      expect(navHtml(html)).not.toContain("nav-subitem");
    });

    it("mobile Configurations entry links to /configurations and is current there", () => {
      const onPage = group(render("admin", "/configurations"), "nav-group-mobile");
      expect(/<a [^>]*>/.exec(onPage)![0]).toContain('href="/configurations"');
      expect(onPage).toContain('aria-current="page"');
      const onChild = group(render("admin", "/characters"), "nav-group-mobile");
      expect(onChild).not.toContain("aria-current");
      expect(onChild).toContain("nav-indicator");
      expect(onChild).toContain("i f");
    });
  });

  it("header controls and skip link", () => {
    const html = render("user");
    // Full logo at the top of the sidebar (md+); the header logo shows only below md, where the sidebar is the bottom bar.
    const nav = /<nav[\s\S]*<\/nav>/.exec(html)![0];
    expect(nav).toContain(
      '<img src="/brand/simap-logo.svg" alt="simap" class="h-10 w-auto md:rail:hidden"/>',
    );
    const header = /<header[\s\S]*<\/header>/.exec(html)![0];
    expect(header).toContain(
      '<img src="/brand/simap-logo.svg" alt="simap" class="h-8 w-auto flex-none md:hidden"/>',
    );
    // The rail swaps the full logo for the short one instead of dropping it.
    expect(nav).toContain(
      '<img src="/brand/simap-icon.svg" alt="simap" class="hidden size-10 md:rail:block"/>',
    );
    expect(header).not.toContain("simap-icon.svg");
    const out = render(null);
    expect(out).toContain(
      '<img src="/brand/simap-logo.svg" alt="simap" class="h-8 w-auto flex-none"/>',
    );
    expect(/<header [^>]*>/.exec(html)![0]).toContain("md:px-6 bg-surface border-b border-divider");
    const skip = classesOf(html, /href="#main"/);
    for (const c of [
      "sr-only",
      "focus:bg-workspace-action",
      "focus:text-on-action",
      "focus:min-h-control",
      "focus:rounded-lg",
    ]) {
      expect(skip, c).toContain(c);
    }
  });

  it("nav badge uses the danger tint at caption size", () => {
    const html = renderToStaticMarkup(
      <AppShellView
        session={{ tier: "manager", email: "a@example.invalid" }}
        pathname="/"
        actions={{}}
        badges={{ approvals: 3 }}
      >
        <p>x</p>
      </AppShellView>,
    );
    expect(html).toMatch(/class="absolute[^"]*bg-danger-tint text-danger text-caption/);
  });

  it("signed out placeholder sits in the page container", () => {
    expect(render(null)).toContain('<div class="page-content">');
  });

  it("uses tokens only", () => {
    const withDev = (tier: Tier | null, prod: boolean) =>
      renderToStaticMarkup(
        <AppShellView
          session={
            tier
              ? {
                  tier,
                  email: "a@example.invalid",
                  devToken: prod ? { ...devTokenCopy.prodBadge, prod: true } : devTokenCopy.badge,
                }
              : null
          }
          pathname="/rooms/A1"
          actions={{ switchOrg: () => {} }}
          badges={{ approvals: 2 }}
        >
          <p>x</p>
        </AppShellView>,
      );
    const htmls = [
      render("admin"),
      render("manager"),
      render("user"),
      render(null),
      withDev("admin", false),
      withDev("user", true),
    ];
    for (const html of htmls) {
      for (const c of allClasses(html)) {
        expect(c, c).not.toMatch(PALETTE);
        expect(["font-bold", "font-extrabold"]).not.toContain(c);
        expect(c, c).not.toMatch(/^(?:[\w-]+:)*(?:text|rounded|shadow|tracking|leading)-\[/);
        expect(c, c).not.toMatch(/\[[^\]\s]*\d(?:px|rem|em)[^\]\s]*\]/);
      }
      expect(navHtml(html)).not.toMatch(/style="[^"]*(?:background|color)/);
    }
  });
});

describe("AppShellView sidebar rail (SIM-086)", () => {
  const nav = (html: string) => /<nav[\s\S]*<\/nav>/.exec(html)?.[0] ?? "";

  it("renders a toggle with an accessible name and aria-expanded in the sidebar", () => {
    const html = nav(render("admin"));
    expect(html).toMatch(/<button[^>]*aria-label="Collapse menu"[^>]*aria-expanded="true"/);
    expect(html).toContain("md:rail:justify-center");
  });

  it("keeps label, indicator and a tooltip per entry for the rail", () => {
    const html = nav(render("admin", "/rooms"));
    const links = html.match(/<a [\s\S]*?<\/a>/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toContain("md:rail:sr-only");
      expect(link).toMatch(
        /data-slot="nav-tooltip"[^>]*aria-hidden|aria-hidden="true"[^>]*data-slot="nav-tooltip"/,
      );
      expect(link).toContain("group-hover:opacity-100");
      expect(link).toContain("group-focus-visible:opacity-100");
    }
    expect(html).toContain('data-slot="nav-indicator"');
  });

  it("puts the toggle at the bottom, after the nav entries", () => {
    const html = nav(render("admin"));
    const lastLink = html.lastIndexOf("</a>");
    const toggle = html.indexOf('aria-label="Collapse menu"');
    expect(toggle).toBeGreaterThan(lastLink);
    expect(html).toContain("md:mt-auto");
  });

  it("stacks the sidebar above main-page overlays so rail tooltips are not covered", () => {
    // RoomSwitcher sits at z-40 on the check-in view; the dev banner (z-50) and skip link (z-70) stay above.
    expect(/<nav [^>]*>/.exec(render("admin"))![0]).toContain("md:z-[45]");
  });

  it("has no toggle when signed out", () => {
    expect(render(null)).not.toContain("Collapse menu");
  });

  it("pointsOn: a /missions link with the label Missions; without it none", () => {
    const shell = (pointsOn?: boolean) =>
      renderToStaticMarkup(
        <AppShellView
          session={{ tier: "user", email: "a@example.invalid", orgName: "Tổ chức" }}
          pathname="/"
          actions={{}}
          pointsOn={pointsOn}
        >
          <p>x</p>
        </AppShellView>,
      );
    const on = shell(true);
    expect(hrefs(on)).toContain("/missions");
    expect(/<nav[\s\S]*<\/nav>/.exec(on)![0]).toContain(shellCopy.nav.missions);
    expect(on).not.toContain("cookie.png");
    expect(hrefs(shell())).not.toContain("/missions");
    expect(hrefs(shell(false))).not.toContain("/missions");
  });

  it("missions item has aria-current on /missions/rules and /missions/ranking", () => {
    for (const pathname of ["/missions/rules", "/missions/ranking"]) {
      const html = renderToStaticMarkup(
        <AppShellView
          session={{ tier: "user", email: "a@example.invalid", orgName: "Tổ chức" }}
          pathname={pathname}
          actions={{}}
          pointsOn
        >
          <p>x</p>
        </AppShellView>,
      );
      const current = (/<nav[\s\S]*<\/nav>/.exec(html)![0].match(/<a [^>]*>/g) ?? []).filter((l) =>
        l.includes('aria-current="page"'),
      );
      expect(current.length, pathname).toBeGreaterThan(0);
      for (const l of current) expect(l).toContain('href="/missions"');
    }
  });
});

describe("AppShellView cookie balance (BUG-024)", () => {
  const shell = (props: { cookieBalance?: number | null }, signedIn = true) =>
    renderToStaticMarkup(
      <AppShellView
        session={
          signedIn ? { tier: "user", email: "an.nguyen@example.invalid", orgName: "Tổ chức" } : null
        }
        pathname="/"
        actions={{}}
        {...props}
      >
        <p>x</p>
      </AppShellView>,
    );
  const header = (html: string) => /<header[\s\S]*<\/header>/.exec(html)![0];
  const link = 'href="/portal?tab=points"';

  it("cookieBalance renders in the header, before the theme toggle, with accessible name and Cookies-tab link", () => {
    const h = header(shell({ cookieBalance: 120 }));
    expect(h).toContain(link);
    expect(h).toContain(`aria-label="${shellCopy.cookieBalance.label(formatPoints(120))}"`);
    expect(h).toContain('aria-label="Cookies: 120"');
    expect(h).toContain("/sprites/cookie.png");
    expect(h).toContain(`>${formatPoints(120)}<`);
    expect(h.indexOf(link)).toBeLessThan(h.indexOf(shellCopy.actions.toggleTheme));
  });

  it("no cookie balance when cookieBalance is null or omitted", () => {
    expect(header(shell({ cookieBalance: null }))).not.toContain(link);
    expect(header(shell({}))).not.toContain(link);
  });

  it("cookie balance 0 still renders", () => {
    expect(header(shell({ cookieBalance: 0 }))).toContain('aria-label="Cookies: 0"');
  });

  it("no cookie balance when signed out", () => {
    expect(header(shell({ cookieBalance: 120 }, false))).not.toContain(link);
  });

  it("large balance uses formatPoints grouping", () => {
    expect(header(shell({ cookieBalance: 12345 }))).toContain(`>${formatPoints(12345)}<`);
  });

  it("sidebar headings per tier; hidden below md and sr-only in the rail", () => {
    const headings = (tier: Tier) =>
      [...render(tier).matchAll(/<p id="nav-section-([a-z]+)"[^>]*>([^<]*)<\/p>/g)].map(
        (m) => m[2],
      );
    expect(headings("user")).toEqual(["Workspace", "Me"]);
    expect(headings("manager")).toEqual(["Workspace", "Me", "Admin"]);
    expect(headings("admin")).toEqual(["Workspace", "Me", "Admin"]);
    const p = /<p id="nav-section-workspace"[^>]*>/.exec(render("user"))![0];
    expect(p).toContain("hidden md:block md:rail:sr-only");
  });
});

describe("maintenance notice (SHL-08)", () => {
  const shell = (tier: Tier | null, maintenance: boolean) =>
    renderToStaticMarkup(
      <AppShellView
        session={
          tier
            ? { tier, email: "a@example.invalid", ...(maintenance && { maintenance: true }) }
            : null
        }
        pathname="/"
        actions={{}}
      >
        <p>x</p>
      </AppShellView>,
    );

  it("an Admin with the flag sees a labelled section with a link, before main", () => {
    const html = shell("admin", true);
    const copy = shellCopy.maintenanceNotice;
    const notice = new RegExp(`<section aria-label="${copy.label}"[\\s\\S]*?</section>`).exec(
      html,
    )!;
    expect(notice[0]).toContain(copy.body);
    expect(notice[0]).toContain('href="/configurations/maintenance"');
    expect(notice.index).toBeLessThan(html.indexOf("<main"));
    expect(notice.index).toBeGreaterThan(html.indexOf("</header>"));
  });

  it("is not shown without the flag, to Managers and Users, or signed out", () => {
    for (const html of [
      shell("admin", false),
      shell("manager", true),
      shell("user", true),
      shell(null, true),
    ])
      expect(html).not.toContain(shellCopy.maintenanceNotice.label);
  });
});
