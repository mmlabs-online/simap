import { describe, expect, it } from "vitest";
import { nameLines, pictureDate, pictureFileName, shorten } from "./text";

/** Ten units a code point, so an NFD string that is not composed would measure wider. */
const measure = (t: string) => [...t].length * 10;

describe("nameLines", () => {
  it("is one line when it fits, else two balanced lines", () => {
    expect(nameLines("Trần Đức Anh", 130, measure)).toEqual(["Trần Đức Anh"]);
    expect(nameLines("Nguyễn Hoàng Phương Thảo", 150, measure)).toEqual([
      "Nguyễn Hoàng",
      "Phương Thảo",
    ]);
    expect(nameLines("  ", 100, measure)).toEqual([]);
  });

  it("keeps the last words of a name too long for two lines", () => {
    const lines = nameLines("Công Tằng Tôn Nữ Hoàng Phương Thảo Nguyên", 140, measure);
    expect(lines).toEqual(["Công Tằng Tôn", "… Thảo Nguyên"]);
  });

  it("cuts a very long word with an ellipsis, alone or among others", () => {
    expect(nameLines("Abcdefghijklmnop", 80, measure)).toEqual(["Abcdefg…"]);
    for (const name of ["Abcdefghijklmnop Anh", "Anh Abcdefghijklmnop"]) {
      const lines = nameLines(name, 80, measure);
      expect(lines).toHaveLength(2);
      for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(80);
    }
    expect(nameLines("Abcdefghijklmnop Anh", 80, measure)).toEqual(["Abcdefg…", "Anh"]);
  });

  it("draws NFD input as NFC and never cuts a letter from its marks", () => {
    const nfd = "Đỗ Thị Huyền".normalize("NFD");
    expect(nameLines(nfd, 130, measure)).toEqual(["Đỗ Thị Huyền"]);
    // A letter with a mark that has no composed form stays whole.
    const marked = "q̃q̃q̃q̃q̃";
    expect(shorten(marked, 50, measure)).toBe("q̃q̃…");
  });
});

describe("pictureDate", () => {
  it("is the day in UTC+7", () => {
    expect(pictureDate(Date.UTC(2026, 11, 29, 16, 59))).toEqual({
      label: "29 Dec 2026",
      iso: "2026-12-29",
    });
    expect(pictureDate(Date.UTC(2026, 11, 31, 17, 0))).toEqual({
      label: "1 Jan 2027",
      iso: "2027-01-01",
    });
  });
});

describe("pictureFileName", () => {
  const iso = "2026-12-29";
  it("is the scene name and the date, with characters file names refuse replaced", () => {
    expect(pictureFileName("Góc Tết", iso)).toBe("Góc Tết 2026-12-29.png");
    expect(pictureFileName('a/b:c?d*e"f<g>h|i\\j', iso)).toBe("a-b-c-d-e-f-g-h-i-j 2026-12-29.png");
    expect(pictureFileName("..hidden.", iso)).toBe("hidden 2026-12-29.png");
    expect(pictureFileName("...", iso)).toBe("picture 2026-12-29.png");
    expect(pictureFileName("", iso)).toBe("picture 2026-12-29.png");
  });

  it("is at most 80 characters and keeps the date", () => {
    const name = pictureFileName("Tết ".repeat(40), iso);
    expect(name.length).toBeLessThanOrEqual(80);
    expect(name.endsWith(" 2026-12-29.png")).toBe(true);
  });
});
