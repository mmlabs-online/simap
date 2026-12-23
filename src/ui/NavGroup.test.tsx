import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { navItemsFor } from "@/lib/nav";
import { shellCopy } from "./copy/shell";
import { NavGroup } from "./NavGroup";

const item = navItemsFor("admin").find((i) => i.id === "configurations")!;
const render = (initialFlyoutOpen = false, pathname = "/rooms") =>
  renderToStaticMarkup(
    <NavGroup item={item} pathname={pathname} initialFlyoutOpen={initialFlyoutOpen} />,
  );
const rail = (html: string) => /<div data-slot="nav-group-rail"[\s\S]*$/.exec(html)![0];

describe("NavGroup", () => {
  it("rail trigger is a disclosure button named by its label", () => {
    const trigger = /<button[^>]*>[\s\S]*?<\/button>/.exec(rail(render()))![0];
    expect(trigger).toContain('aria-expanded="false"');
    expect(trigger).not.toContain("aria-haspopup");
    expect(trigger).not.toContain("aria-label");
    expect(trigger).toContain(`<span class="sr-only">${shellCopy.nav.configurations}</span>`);
    expect(trigger).toContain('data-slot="nav-tooltip"');
  });

  it("open rail flyout lists the sub-entries with a visible heading and hides the tooltip", () => {
    const html = rail(render(true));
    const trigger = /<button[^>]*>[\s\S]*?<\/button>/.exec(html)![0];
    expect(trigger).toContain('aria-expanded="true"');
    expect(trigger).not.toContain("nav-tooltip");
    const flyoutId = /aria-controls="([^"]+)"/.exec(trigger)![1];
    const flyout = new RegExp(`<div id="${flyoutId}"[^>]*class="([^"]*)"`).exec(html)!;
    expect(flyout[1]).toContain("fixed");
    expect(flyout[1]).toContain("z-50");
    const headingId = /<p id="([^"]+)"[^>]*>Configurations<\/p>/.exec(html)![1];
    expect(html).toContain(`<ul aria-labelledby="${headingId}"`);
    const links = [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    expect(links.map((m) => m[1])).toEqual([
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
    for (const m of links) expect(m[2]).toContain('class="i');
  });

  it("variant containers are CSS-exclusive", () => {
    const html = render();
    const cls = (slot: string) => new RegExp(`data-slot="${slot}" class="([^"]*)"`).exec(html)![1];
    expect(cls("nav-group-mobile")).toContain("md:hidden");
    expect(cls("nav-group-expanded")).toBe("hidden md:block md:rail:hidden");
    expect(cls("nav-group-rail")).toContain("hidden md:rail:block");
  });
});
