import { describe, expect, it } from "vitest";
import { cookieCelebrationCopy as c } from "./cookie-celebration";

describe("cookie celebration copy", () => {
  it("title is singular and plural", () => {
    expect(c.title(0)).toBe("+0 cookies!");
    expect(c.title(1)).toBe("+1 cookie!");
    expect(c.title(2)).toBe("+2 cookies!");
    expect(c.title(1250)).toBe("+1,250 cookies!");
  });

  it("static labels, and the copy never says points", () => {
    expect(c.more(2)).toBe("and 2 more");
    expect(c.seeHistory).toBe("See history");
    expect(c.yay).toBe("Yay!");
    expect(c.close).toBe("Close cookie celebration");
    const all = [
      c.title(3),
      c.first(2),
      c.early(5, "09:00"),
      c.early(5, null),
      c.pair(2, 5, "09:00"),
      c.pair(2, 5, null),
      c.onDate("10 Dec"),
      c.kudos("Lan", 1),
      c.kudos(null, 3),
      c.grant("Minh", 5),
      c.grantAdmin(1),
      c.grantSystem(2),
      c.mission(20),
      c.lottery(12, 1234),
      c.lottery(null, 5),
      c.auto("Profile complete", 10),
      c.more(1),
      c.seeHistory,
      c.yay,
      c.close,
    ].join(" ");
    expect(all.toLowerCase()).not.toContain("point");
  });
});
