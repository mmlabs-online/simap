import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { announcementsCopy } from "../copy/announcements";
import { AnnouncementBannerView } from "./AnnouncementBanner";

const render = (props: Partial<Parameters<typeof AnnouncementBannerView>[0]> = {}) =>
  renderToStaticMarkup(
    <AnnouncementBannerView
      title="New rooms"
      versionLabel={null}
      body="line one"
      onClose={() => {}}
      {...props}
    />,
  );

describe("AnnouncementBannerView", () => {
  it("section labelled by the visible label; title is an h2; chip only with a version", () => {
    const html = render({ versionLabel: "v1.2" });
    expect(html).toContain("<section");
    const id = /aria-labelledby="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`>What&#x27;s new</span>`);
    expect(html).toMatch(/<h2[^>]*>New rooms<\/h2>/);
    expect(html).toContain(">v1.2<");
    expect(render()).not.toContain("font-mono");
  });

  it("no alert role and no live region", () => {
    const html = render();
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("aria-live");
  });

  it("Show more is collapsed by default and Show less when expanded, with all lines", () => {
    const body = "a\nb\nc";
    const collapsed = render({ body });
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).toContain(announcementsCopy.banner.showMore);
    expect(collapsed).not.toContain(">c<");
    const bodyId = /aria-controls="([^"]+)"/.exec(collapsed)![1];
    expect(collapsed).toContain(`id="${bodyId}"`);
    const open = render({ body, initialExpanded: true });
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain(announcementsCopy.banner.showLess);
    expect(open).toContain(">c<");
  });

  it("no Show more button for a short body", () => {
    expect(render({ body: "a\nb" })).not.toContain("aria-expanded");
  });

  it("close button is named and a plain button", () => {
    const html = render();
    expect(html).toContain(`aria-label="Close What&#x27;s new"`);
    expect(html).toMatch(/<button type="button" aria-label="Close/);
  });

  it("escapes markup; links open in a new tab without referrer", () => {
    const html = render({
      title: "<script>x</script>",
      body: "<script>y</script> https://x.org/a",
      initialExpanded: true,
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('referrerPolicy="no-referrer"');
  });

  it("region={false} without onClose: no landmark, no close button", () => {
    const html = render({ region: false, onClose: undefined });
    expect(html).not.toContain("<section");
    expect(html).not.toContain("aria-label=");
    expect(html).not.toContain("aria-labelledby");
  });
});
