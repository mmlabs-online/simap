import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnouncementCard } from "./AnnouncementCard";

const render = (props: Partial<Parameters<typeof AnnouncementCard>[0]> = {}) =>
  renderToStaticMarkup(
    <AnnouncementCard
      title="New rooms"
      versionLabel={null}
      body="a\nb\nc"
      titleId="tid"
      onClose={() => {}}
      {...props}
    />,
  );

describe("AnnouncementCard", () => {
  it("h2 title with the given id; label; chip only with a version; full body, no clamp", () => {
    const html = render({ versionLabel: "v1.2", body: "a\nb\nc\n- x" });
    expect(html).toMatch(/<h2 id="tid"[^>]*>New rooms<\/h2>/);
    expect(html).toContain(">What&#x27;s new<");
    expect(html).toContain(">v1.2<");
    expect(html).toContain(">c<");
    expect(html).toContain("<li>");
    expect(html).not.toContain("aria-expanded");
    expect(html).not.toContain("Show more");
    expect(render()).not.toContain("font-mono");
  });

  it("x is a plain button named Close What's new, first in DOM; Got it button; both only with onClose", () => {
    const html = render();
    expect(html).toMatch(/<button type="button" aria-label="Close What&#x27;s new"/);
    expect(html.indexOf("<button")).toBeLessThan(html.indexOf("<h2"));
    expect(html).toContain("Got it");
    const bare = render({ onClose: undefined });
    expect(bare).not.toContain("<button");
    expect(bare).not.toContain("Got it");
  });

  it("no alert role, live region, landmark or banner slot", () => {
    const html = render();
    for (const s of ['role="alert"', "aria-live", "<section", 'data-slot="announcement-banner"'])
      expect(html).not.toContain(s);
  });

  it("escapes markup; links open in a new tab without referrer; long title wraps; diacritics as-is", () => {
    const html = render({
      title: "<script>x</script> Phòng mới",
      body: "<script>y</script> https://x.org/a",
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Phòng mới");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('referrerPolicy="no-referrer"');
    expect(html).toContain("[overflow-wrap:anywhere]");
  });
});
