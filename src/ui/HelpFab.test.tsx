import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { reportCopy } from "./copy/report";
import { shellCopy } from "./copy/shell";
import { HelpFab } from "./HelpFab";

const render = (props: Partial<Parameters<typeof HelpFab>[0]> = {}) =>
  renderToStaticMarkup(<HelpFab version="v1.2.3" pathname="/rooms" {...props} />);

describe("HelpFab", () => {
  it("closed: only the round trigger, fixed bottom right above the bottom bar, md corner", () => {
    const html = render();
    expect(html).toContain(`aria-label="${shellCopy.help.open}"`);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("aria-controls");
    expect(html).not.toContain(reportCopy.open);
    expect(html).toContain("question_mark");
    const root = /<div [^>]*data-slot="help-fab"[^>]*>/.exec(html)![0];
    for (const c of ["fixed", "right-4", "md:right-6", "md:bottom-6", "z-30"])
      expect(root).toContain(c);
    expect(root).toContain("bottom-[calc(--spacing(20)+env(safe-area-inset-bottom))]");
    expect(root).toContain("max-md:[body:has([data-slot=checkin-button])_&amp;]:bottom-");
  });

  it("lifts above a save bar via body:has rule on phone and md", () => {
    const root = /<div [^>]*data-slot="help-fab"[^>]*>/.exec(render())![0];
    expect(root).toContain("[body:has([data-slot=save-bar])_&amp;]:bottom-[calc(--spacing(48)");
    expect(root).toContain("md:[body:has([data-slot=save-bar])_&amp;]:bottom-24");
  });

  it("open: version, Credits and report pills stacked above the trigger", () => {
    const html = render({ initialOpen: true, onReport: () => {} });
    expect(html).toContain(`aria-label="${shellCopy.help.close}"`);
    expect(html).toContain('aria-expanded="true"');
    const id = /aria-controls="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${id}"`);
    expect(/<button[^>]*>Report a problem/.exec(html)![0]).not.toContain('disabled=""');
    const link = /<a [^>]*href="\/credits"[^>]*>/.exec(html)![0];
    expect(link).not.toContain("aria-current");
    expect(html).toMatch(new RegExp(`href="/credits"[^>]*>${shellCopy.help.credits}<`));
    expect(html).toContain('title="simap release v1.2.3"');
    expect(html).toContain('<span class="font-mono font-semibold">v1.2.3</span>');
    const at = (t: string) => html.indexOf(t);
    expect(at(shellCopy.help.versionLabel)).toBeLessThan(at(shellCopy.help.credits));
    expect(at(shellCopy.help.credits)).toBeLessThan(at(reportCopy.open));
    expect(at(reportCopy.open)).toBeLessThan(at("aria-expanded"));
  });

  it("report entry disabled without onReport; aria-current on /credits; dev build text", () => {
    const html = render({ initialOpen: true, pathname: "/credits", version: "dev" });
    expect(/<button type="button" class="[^"]*" disabled=""/.test(html)).toBe(true);
    expect(/<a [^>]*href="\/credits"[^>]*>/.exec(html)![0]).toContain('aria-current="page"');
    expect(html).toContain('title="Development build (no release tag)"');
  });

  it("What's new entry renders with onWhatsNew, absent without", () => {
    const withIt = render({ initialOpen: true, onWhatsNew: () => {} });
    expect(withIt).toContain("What&#x27;s new");
    expect(withIt).toContain("auto_awesome");
    expect(render({ initialOpen: true })).not.toContain("auto_awesome");
  });
});
