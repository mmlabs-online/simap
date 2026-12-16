import { describe, expect, it } from "vitest";
import { bubbleText } from "@/lib/chat/bubbles";
import { lotteryCopy } from "./lottery";

describe("lotteryCopy.kiosk.result", () => {
  const r = lotteryCopy.kiosk.result;
  it("spaces the digits and adds the winners", () => {
    expect(r(12, "472", null, 0)).toBe("Draw #12: 4 7 2");
    expect(r(12, "472", null, 1)).toBe("Draw #12: 4 7 2 · 1 winner");
    expect(r(12, "472", null, 2)).toBe("Draw #12: 4 7 2 · 2 winners");
    expect(r(12, "472", ["An", "Bình"], 2)).toBe("Draw #12: 4 7 2 · An, Bình");
    expect(r(12, "472", [], 0)).toBe("Draw #12: 4 7 2");
  });
  it("keeps Vietnamese names in NFC and cuts long names to 40 code points", () => {
    const nfd = "Bế".normalize("NFD");
    expect(bubbleText(r(1, "000", [nfd], 1))).toContain("Bế");
    const cut = Array.from(bubbleText(r(1, "000", ["N".repeat(60)], 1)));
    expect(cut).toHaveLength(41);
    expect(cut.at(-1)).toBe("…");
  });
});

describe("lotteryCopy.kiosk.prize", () => {
  it("shows the cookies with thousands separators", () => {
    expect(lotteryCopy.kiosk.prize(5)).toBe("+5 cookies!");
    expect(lotteryCopy.kiosk.prize(1234)).toBe("+1,234 cookies!");
  });
});
