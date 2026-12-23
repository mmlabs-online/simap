import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { configurationItemsFor } from "@/lib/nav";
import { configurationsCopy } from "../copy/configurations";
import { shellCopy } from "../copy/shell";
import { ConfigurationsView } from "./ConfigurationsView";

describe("ConfigurationsView", () => {
  it("admin sees one card link per sub-page in model order", () => {
    const html = renderToStaticMarkup(
      <ConfigurationsView access="ok" items={configurationItemsFor("admin")} />,
    );
    expect([...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])).toEqual([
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
    expect(html).toContain(`>${configurationsCopy.title}</h1>`);
    expect(shellCopy.nav.points).toBe("Cookies");
    expect(configurationsCopy.descriptions.points).toBe(
      "Turn cookies on or off and set how many cookies each rule gives.",
    );
    expect(shellCopy.nav.gaming).toBe("Gaming");
    expect(configurationsCopy.descriptions.gaming).toBe(
      "Set up SiLoteri and other games played with cookies.",
    );
    expect(html).not.toContain("cookie.png");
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
    ] as const) {
      expect(html).toContain(shellCopy.nav[id]);
      expect(html).toContain(configurationsCopy.descriptions[id].replaceAll("'", "&#x27;"));
    }
  });

  it("non-admin sees the no-access message and no links", () => {
    const html = renderToStaticMarkup(<ConfigurationsView access="forbidden" items={[]} />);
    expect(html).toContain(configurationsCopy.noAccess);
    expect(html).not.toContain("<a ");
  });
});
