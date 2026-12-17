import { describe, expect, it } from "vitest";
import { expectedCookiesPerTicket } from "@/lib/lottery/two-digit";

describe("expectedCookiesPerTicket", () => {
  it("shows one decimal", () => {
    expect(expectedCookiesPerTicket(100)).toBe("12.4");
    expect(expectedCookiesPerTicket(0)).toBe("0.0");
    expect(expectedCookiesPerTicket(10000)).toBe("1244.7");
    expect(expectedCookiesPerTicket(1)).toBe("0.1");
    expect(expectedCookiesPerTicket(200)).toBe("24.9");
  });
});
