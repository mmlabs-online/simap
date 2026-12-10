import { describe, expect, it } from "vitest";
import { cookieNumber, cookieWord, cookies, signedCookies } from "./cookies";

describe("cookies(n)", () => {
  it.each([
    [1, "1 cookie"],
    [0, "0 cookies"],
    [2, "2 cookies"],
    [-1, "−1 cookie"],
    [-3, "−3 cookies"],
    [1250, "1,250 cookies"],
    [-1250, "−1,250 cookies"],
  ])("cookies(%i) = %s", (n, text) => {
    expect(cookies(n)).toBe(text);
  });

  it("cookieWord is singular only for 1 and -1; cookieNumber uses the true minus", () => {
    expect(cookieWord(1)).toBe("cookie");
    expect(cookieWord(-1)).toBe("cookie");
    expect(cookieWord(0)).toBe("cookies");
    expect(cookieWord(2)).toBe("cookies");
    expect(cookieNumber(-3)).toBe("−3");
    expect(cookieNumber(10000)).toBe("10,000");
  });

  it("signedCookies has a plus for 0 and above and the U+2212 minus below", () => {
    expect(signedCookies(1)).toBe("+1 cookie");
    expect(signedCookies(0)).toBe("+0 cookies");
    expect(signedCookies(5)).toBe("+5 cookies");
    expect(signedCookies(-3)).toBe("−3 cookies");
    expect(signedCookies(-1)).toBe("−1 cookie");
  });
});
