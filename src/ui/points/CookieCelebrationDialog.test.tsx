import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CelebrationLine } from "@/lib/points/celebration";
import { CookieCelebrationDialog, LAST_RAIN_INDEX } from "./CookieCelebrationDialog";

const LINES: CelebrationLine[] = [
  { kind: "checkin", date: "2026-12-11", isToday: true, first: 2, early: 5 },
  { kind: "kudos", amount: 3, from: { kind: "person", name: "Lan" }, reason: "Great demo" },
];

const render = (o: Partial<Parameters<typeof CookieCelebrationDialog>[0]> = {}) =>
  renderToStaticMarkup(
    <CookieCelebrationDialog
      open
      title="+10 cookies!"
      lines={LINES}
      more={0}
      cutoff="09:00"
      reducedMotion={false}
      onClose={() => {}}
      {...o}
    />,
  );

describe("CookieCelebrationDialog", () => {
  it("modal dialog semantics", () => {
    const html = render();
    expect(html).toContain("<dialog");
    const labelled = /aria-labelledby="([^"]+)"/.exec(html)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelled}"[^>]*>\\+10 cookies!</h2>`));
    const described = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html).toMatch(new RegExp(`<ul id="${described}"`));
    expect(html).not.toContain('role="alert"');
  });

  it("content", () => {
    const html = render({ more: 2 });
    expect(html).toContain("First check-in +2 and before 09:00 +5");
    expect(html).toContain("Lan sent you 3 cookies");
    expect(html).toContain("“Great demo”");
    expect(html).toContain("and 2 more");
    expect(html).toContain('aria-label="Close cookie celebration"');
    expect(html).toContain('href="/portal?tab=points"');
    expect(html.indexOf("See history")).toBeLessThan(html.indexOf("Yay!"));
    expect(render({ more: 0 })).not.toContain("more");
  });

  it("a lottery line with both parts renders its text; reducedMotion has no rain and no pop", () => {
    const lines: CelebrationLine[] = [
      {
        kind: "lottery",
        amount: 1534,
        drawNo: 12,
        parts: { jackpot: 1234, twoDigitCount: 3, twoDigitAmount: 300 },
      },
    ];
    const text = "SiLoteri draw #12: jackpot +1,234, 2 digits × 3 tickets +300";
    expect(render({ lines })).toContain(text);
    const still = render({ lines, reducedMotion: true });
    expect(still).toContain(text);
    expect(still).not.toContain("cc-rain");
    expect(still).not.toContain("cc-hero-pop");
  });

  it("motion", () => {
    const moving = render();
    expect(moving.match(/class="cc-rain"/g)).toHaveLength(10);
    expect(moving.match(/width="16"/g)).toHaveLength(10);
    expect(moving).toContain('width="48"');
    expect(moving).toContain("cc-hero-pop");
    const still = render({ reducedMotion: true });
    expect(still).not.toContain("cc-rain");
    expect(still).not.toContain("cc-hero-pop");
    expect(still.match(/<img/g)).toHaveLength(1);
    for (const html of [moving, still]) {
      const imgs = html.match(/<img[^>]*>/g)!;
      for (const img of imgs) {
        expect(img).toContain('alt=""');
        expect(img).toContain('aria-hidden="true"');
      }
    }
  });

  it("the rain ends with the cookie that lands last", () => {
    expect(LAST_RAIN_INDEX).toBe(3);
  });

  it("closed renders nothing", () => {
    expect(render({ open: false })).toBe("");
  });
});
