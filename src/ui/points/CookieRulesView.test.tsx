import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toPublicSettings } from "@/lib/points/history";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { pointsCopy } from "../copy/points";
import { buildCookieRules } from "./cookie-rules-rows";
import { CookieRulesView, type CookieRulesViewProps } from "./CookieRulesView";

const rules = buildCookieRules(
  { ...toPublicSettings(POINTS_DEFAULTS), enabled: true },
  { count: 2, more: false },
  [{ price: 5, hidden: false }],
);
const base: CookieRulesViewProps = {
  gate: "on",
  status: "ready",
  rules,
  errorCode: null,
  onRetry: () => {},
};
const render = (p: Partial<CookieRulesViewProps> = {}) =>
  renderToStaticMarkup(<CookieRulesView {...base} {...p} />);

describe("CookieRulesView", () => {
  it("gate off: h1 and the off card only, no rules", () => {
    const html = render({ gate: "off" });
    expect(html).toContain("<h1");
    expect(html).toContain("Cookies are turned off");
    expect(html).not.toContain("How to earn cookies");
  });

  it("gate unknown or loading: skeleton with aria-busy", () => {
    for (const html of [render({ gate: "unknown" }), render({ status: "loading", rules: null })]) {
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain("animate-pulse");
      expect(html).not.toContain("How to earn cookies");
    }
  });

  it("error: role=alert and a retry button", () => {
    const html = render({ status: "error", rules: null, errorCode: "internal" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });

  it("renders only the rows it is given", () => {
    const html = render({
      rules: { earn: [], earnEmpty: true, costs: [], refunds: [], fairPlay: [] },
    });
    expect(html).toContain("No automatic rules are on right now.");
    expect(html).not.toContain("Complete your profile");
  });

  it("one h1 and three h2, each list labelled by its h2", () => {
    const html = render();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/<h2/g)).toHaveLength(3);
    for (const id of ["rules-earn", "rules-costs", "rules-fair"]) {
      expect(html).toContain(`<h2 id="${id}"`);
      expect(html).toContain(`<ul aria-labelledby="${id}"`);
    }
  });

  it("amount cell is right-aligned and never wraps; no table", () => {
    const html = render();
    expect(html).toContain("shrink-0 items-center gap-1 whitespace-nowrap text-right");
    expect(html).toContain("+5 cookies");
    expect(html).toContain("free");
    expect(html).not.toContain("<table");
  });

  it("links: /missions and the profile tab, descriptive text, 44 px", () => {
    const html = render();
    expect(html).toMatch(/class="[^"]*min-h-11[^"]*" href="\/missions"/);
    expect(html).toContain("See open missions");
    expect(html).toMatch(/class="[^"]*min-h-11[^"]*" href="\/portal"/);
    expect(html).toContain("Open the character picker");
  });

  it("fair play lines", () => {
    const html = render();
    expect(html).toContain(pointsCopy.tab.notEvaluated);
    expect(html).toContain("Cookies cannot be bought, sold or turned into money.");
    expect(html).toContain(pointsCopy.tab.browserNote);
  });

  it("battle row renders its amount and both lines", () => {
    const html = render({
      rules: buildCookieRules(
        { ...toPublicSettings(POINTS_DEFAULTS), enabled: true },
        null,
        [],
        null,
        { maxStake: 20, dailyStakeCap: 50 },
      ),
    });
    expect(html).toContain("pet at an arena");
    expect(html).toContain("1–20 cookies");
    expect(html).toContain("and the winner takes both stakes; a draw returns them.");
    expect(html).toContain("You can stake up to 50 cookies a day (UTC+7).");
  });

  it("lists the gift rows", () => {
    const html = render();
    expect(html).toContain("A colleague gives you some of their cookies");
    expect(html).toContain("Give cookies to a colleague");
  });

  it("xì dách row renders its lines without a price", () => {
    const html = render({
      rules: buildCookieRules(
        { ...toPublicSettings(POINTS_DEFAULTS), enabled: true },
        null,
        [],
        null,
        null,
        true,
      ),
    });
    const row = html.slice(html.indexOf("Play a round of xì dách at a table"));
    const rowHtml = row.slice(0, row.indexOf("</li>"));
    expect(rowHtml).toContain("A tie moves nothing.");
    expect(rowHtml).toContain("2 × your bet is held until the round ends.");
    expect(rowHtml).not.toContain("Price:");
  });

  it("tug-of-war row renders its price and both lines", () => {
    const html = render({
      rules: buildCookieRules(
        { ...toPublicSettings(POINTS_DEFAULTS), enabled: true },
        null,
        [],
        null,
        null,
        false,
        true,
      ),
    });
    const row = html.slice(html.indexOf("Play a match on a tug-of-war machine"));
    const rowHtml = row.slice(0, row.indexOf("</li>"));
    expect(rowHtml).toContain("Price:");
    expect(rowHtml).toContain("50 cookies");
    expect(rowHtml).toContain("Dragon 500 cookies.");
    expect(rowHtml).toContain("Each opponent pays once a week (Monday to Sunday, UTC+7).");
  });
});
