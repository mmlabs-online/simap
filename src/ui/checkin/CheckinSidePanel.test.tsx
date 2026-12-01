import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { chatCopy } from "../copy/chat";
import { CheckinSidePanel, type SidePanelTab } from "./CheckinSidePanel";

const render = (
  over: Partial<{
    tab: SidePanelTab;
    unread: number | undefined;
    present: number | undefined;
  }> = {},
) =>
  renderToStaticMarkup(
    <CheckinSidePanel
      tab="chat"
      onTab={() => {}}
      unread={undefined}
      present={undefined}
      chat={<p>chat-marker</p>}
      whosHere={<p>whos-marker</p>}
      {...over}
    />,
  );

describe("CheckinSidePanel", () => {
  it("Chat is selected by default, tabs in order Chat, Who's here", () => {
    const html = render();
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((m) => m[0]);
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toContain('aria-selected="true"');
    expect(tabs[1]).toContain('aria-selected="false"');
    expect(html.indexOf(chatCopy.tabChat)).toBeLessThan(html.indexOf("Who&#x27;s here"));
    expect(html).toContain('role="tablist"');
  });
  it("panels are tabpanels labelled by their tab and controlled by it", () => {
    const html = render();
    const tabIds = [...html.matchAll(/<button[^>]*role="tab"[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    const ctl = [...html.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
    const panels = [
      ...html.matchAll(/<div role="tabpanel" id="([^"]+)" aria-labelledby="([^"]+)"/g),
    ];
    expect(panels).toHaveLength(2);
    expect(panels.map((p) => p[2])).toEqual(tabIds);
    expect(panels.map((p) => p[1])).toEqual(ctl);
  });
  it("inactive panel is hidden, both stay mounted", () => {
    const chat = render({ tab: "chat" });
    expect(chat).toContain("chat-marker");
    expect(chat).toContain("whos-marker");
    expect(/role="tabpanel"[^>]*hidden/.exec(chat)).not.toBeNull();
    expect(chat.match(/hidden=""/g)).toHaveLength(1);
    const whos = render({ tab: "whos" });
    expect(whos.match(/hidden=""/g)).toHaveLength(1);
    expect(whos.indexOf('hidden=""')).toBeLessThan(whos.indexOf("chat-marker"));
  });
  it("Chat tab shows unread with a spoken label, hidden at 0", () => {
    const html = render({ unread: 3 });
    expect(html).toContain('aria-hidden="true" class="font-mono text-caption">3<');
    expect(html).toContain(`<span class="sr-only">${chatCopy.unreadSr(3)}</span>`);
    expect(render({ unread: 0 })).not.toContain("font-mono");
    expect(render()).not.toContain("font-mono");
  });
  it("Who's here tab shows the present count, also 0, none while unknown", () => {
    expect(render({ present: 4 })).toContain(chatCopy.presentSr(4));
    expect(render({ present: 0 })).toContain(chatCopy.presentSr(0));
    expect(render()).not.toContain("font-mono");
  });
});
