import { describe, expect, it } from "vitest";
import { cookieRulesCopy as c } from "./cookie-rules";

describe("cookieRulesCopy", () => {
  it("count and range wording", () => {
    expect(c.earn.missions.open(1)).toBe("1 open mission");
    expect(c.earn.missions.open(2)).toBe("2 open missions");
    expect(c.earn.missions.open(0)).toBe("0 open missions");
    expect(c.costs.shop.pricedItems(1)).toBe("1 priced item");
    expect(c.costs.shop.pricedItems(2)).toBe("2 priced items");
    expect(c.priceRange(5, 5)).toBe("5 cookies");
    expect(c.priceRange(1, 1)).toBe("1 cookie");
    expect(c.priceRange(1, 1000)).toBe("1–1,000 cookies");
    expect(c.free).toBe("free");
    expect(c.reward(5)).toBe("+5 cookies");
    expect(c.earn.kudos.budget(1)).toBe(
      "You can send a cookie 1 time per week (Monday to Sunday).",
    );
    expect(c.earn.kudos.budget(3)).toBe(
      "You can send a cookie 3 times per week (Monday to Sunday).",
    );
    expect(c.earn.kudos.pair(1)).toContain("1 send per month");
    expect(c.earn.kudos.pair(2)).toContain("2 sends per month");
  });
});
