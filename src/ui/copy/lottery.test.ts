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

describe("lotteryCopy.buy.success", () => {
  it("lists up to 10 numbers, else the count", () => {
    expect(lotteryCopy.buy.success(["042", "117"], 10)).toBe("Bought 042, 117 for 10 cookies.");
    const ten = Array.from({ length: 10 }, (_, i) => String(i).padStart(3, "0"));
    expect(lotteryCopy.buy.success(ten, 50)).toContain("000, 001");
    expect(lotteryCopy.buy.success([...ten, "010"], 55)).toBe("Bought 11 tickets for 55 cookies.");
  });
});

describe("lotteryCopy.sheet.yourNumber", () => {
  it("uses 'blank' for unset digits", () => {
    expect(lotteryCopy.sheet.yourNumber([0, 4, null])).toBe("Your number: 0 4 blank");
    expect(lotteryCopy.sheet.yourNumber([null, null, null])).toBe("Your number: blank blank blank");
  });
});
