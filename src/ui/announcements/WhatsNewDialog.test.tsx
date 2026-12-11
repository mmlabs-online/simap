import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { WhatsNewDialog } from "./WhatsNewDialog";

const A: MemberAnnouncement = {
  id: "0190a000-0000-7000-8000-000000000001",
  title: "Big news",
  versionLabel: "v2",
  body: "intro\n- one\n- two https://x.org/a\nlast",
  publishedAt: "2026-12-10T00:00:00.000000Z",
  closed: true,
};

describe("WhatsNewDialog", () => {
  it("shows title, chip and full body of a closed announcement", () => {
    const html = renderToStaticMarkup(<WhatsNewDialog open announcement={A} onClose={() => {}} />);
    const id = /aria-labelledby="([^"]+)"/.exec(html)![1];
    expect(html).toMatch(
      new RegExp(`<h2 id="${id}"[^>]*>Big <span class="aw-serif">news</span></h2>`),
    );
    expect(html).toContain(">v2<");
    expect(html).toContain("<li>");
    expect(html).toContain('href="https://x.org/a"');
    expect(html).toContain(">last<");
  });

  it("empty state", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog open announcement={null} onClose={() => {}} />,
    );
    expect(html).toContain("What&#x27;s new</h2>");
    expect(html).toContain("Nothing new right now");
  });

  it("renders nothing when closed", () => {
    expect(
      renderToStaticMarkup(<WhatsNewDialog open={false} announcement={A} onClose={() => {}} />),
    ).toBe("");
  });

  it("read-again hint is on by default and hidden with showReadAgain={false}", () => {
    const on = renderToStaticMarkup(<WhatsNewDialog open announcement={A} onClose={() => {}} />);
    const off = renderToStaticMarkup(
      <WhatsNewDialog open announcement={A} onClose={() => {}} showReadAgain={false} />,
    );
    expect(on).toContain("Read again");
    expect(off).not.toContain("Read again");
  });

  it("announcement has x and Got it; the empty state has Close and no x", () => {
    const withA = renderToStaticMarkup(<WhatsNewDialog open announcement={A} onClose={() => {}} />);
    expect(withA).toContain("Close What&#x27;s new");
    expect(withA).toContain("Got it");
    const empty = renderToStaticMarkup(
      <WhatsNewDialog open announcement={null} onClose={() => {}} />,
    );
    expect(empty).toContain(">Close<");
    expect(empty).not.toContain("Close What&#x27;s new");
  });

  it("closeOnBackdrop={false} still renders the dialog", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog open announcement={A} onClose={() => {}} closeOnBackdrop={false} />,
    );
    expect(html).toContain("<dialog");
  });
});
