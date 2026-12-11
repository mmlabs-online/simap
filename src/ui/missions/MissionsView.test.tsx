import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MissionsView, type MissionsViewProps } from "./MissionsView";

const render = (over: Partial<MissionsViewProps> = {}) =>
  renderToStaticMarkup(
    <MissionsView
      gate="on"
      tabs={["open", "claims"]}
      active="open"
      waiting={null}
      superAdmin={false}
      onSelect={() => {}}
      {...over}
    >
      <p>panel-marker</p>
    </MissionsView>,
  );

describe("MissionsView", () => {
  it("gate unknown -> aria-busy, no tabs", () => {
    const html = render({ gate: "unknown" });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain("panel-marker");
  });

  it("gate off -> Cookies are turned off, no tabs", () => {
    const html = render({ gate: "off" });
    expect(html).toContain("Cookies are turned off");
    expect(html).not.toContain('role="tab"');
  });

  it("on, user: h1, tabs Open and My claims, no Manage, the not-evaluated line", () => {
    const html = render();
    expect(html).toMatch(/<h1[^>]*>Missions<\/h1>/);
    expect(html).toContain(">Open<");
    expect(html).toContain("My claims");
    expect(html).not.toContain("Manage");
    expect(html).toContain("never used to evaluate your work");
    expect(html).toContain("panel-marker");
    expect(html).toContain('aria-selected="true"');
  });

  it("manager with waiting 3: the line and the Manage tab count with a spoken label", () => {
    const html = render({ tabs: ["open", "claims", "manage"], waiting: 3 });
    expect(html).toContain("3 claims are waiting for your decision");
    expect(html).toContain("Manage");
    expect(html).toContain('<span aria-hidden="true" class="font-mono text-caption">3</span>');
    expect(html).toContain('<span class="sr-only">3 claims waiting for your decision</span>');
  });

  it("waiting 0 or null -> no line", () => {
    for (const waiting of [0, null]) {
      expect(render({ waiting })).not.toContain("waiting for your decision");
    }
  });

  it("super-admin: no My claims tab and the note", () => {
    const html = render({ tabs: ["open"], superAdmin: true });
    expect(html).not.toContain("My claims");
    expect(html).toContain("Super-admin accounts cannot claim missions");
  });

  it("shortcut cards when on; none when off or unknown", () => {
    expect(render()).toContain('href="/missions/ranking"');
    expect(render()).toContain('href="/missions/rules"');
    for (const gate of ["off", "unknown"] as const) {
      expect(render({ gate })).not.toContain("/missions/ranking");
      expect(render({ gate })).not.toContain("/missions/rules");
    }
  });
});
