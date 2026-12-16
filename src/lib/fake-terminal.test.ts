import { describe, expect, it } from "vitest";
import {
  buildRound,
  fileOfRound,
  formatKb,
  lightsKeyAction,
  revealPlan,
  type TerminalData,
} from "./fake-terminal";

const data: TerminalData = {
  prompt: "$",
  pid: 7,
  props: ["a", "b", "c"],
  files: [
    { name: "F1", was: 281.34, nows: [255.1, 100, 90] },
    { name: "F2", was: 300, nows: [200, 100, 50.5] },
    { name: "F3", was: 10, nows: [9, 8, 7] },
  ],
  outputs: [".ttf", ".zopfli.woff", ".woff2"],
  command: (f) => `run ${f}`,
  warning: (pid, p) => `w${pid}:${p}`,
  subset: (from, to) => [`${from}>${to} (was `, ", now ", ")"],
};
const text = (l: { parts: { text: string }[] }) => l.parts.map((p) => p.text).join("");

describe("buildRound", () => {
  it("orders prompt+command, warnings, three subset lines, final prompt with cursor", () => {
    const lines = buildRound(0, data);
    expect(lines.map((l) => l.kind)).toEqual([
      "command",
      "warning",
      "warning",
      "warning",
      "subset",
      "subset",
      "subset",
      "cursor",
    ]);
    expect(text(lines[0])).toBe("$ run F1.ttf");
    expect(lines[0].parts[0]).toEqual({ text: "$", tone: "prompt" });
    expect(text(lines[4])).toBe("F1.ttf>F1-subset.ttf (was 281.34 KB, now 255.1 KB)");
    expect(text(lines[5])).toContain("F1-subset.zopfli.woff");
    expect(text(lines[6])).toContain("F1-subset.woff2");
    expect(lines[7].parts).toEqual([{ text: "$", tone: "prompt" }]);
  });

  it("warnings are one per pool entry, in pool order, with the fixed pid", () => {
    const lines = buildRound(1, data).filter((l) => l.kind === "warning");
    expect(lines.map(text)).toEqual(["w7:a", "w7:b", "w7:c"]);
    expect(buildRound(1, data)).toEqual(buildRound(1, data));
  });

  it("subset sizes: now < was, tagged red (was) / green (now)", () => {
    for (const l of buildRound(0, data).filter((x) => x.kind === "subset")) {
      expect(l.parts.map((p) => p.tone)).toEqual([undefined, "was", undefined, "now", undefined]);
      expect(parseFloat(l.parts[3].text)).toBeLessThan(parseFloat(l.parts[1].text));
    }
    expect(buildRound(0, data)[4].parts[1].text).toBe("281.34 KB");
  });

  it("rounds loop: k and k+n use the same file, consecutive rounds differ, odd rounds are safe", () => {
    const n = data.files.length;
    expect(fileOfRound(2, data.files)).toBe(fileOfRound(2 + n, data.files));
    expect(fileOfRound(0, data.files)).not.toBe(fileOfRound(1, data.files));
    expect(fileOfRound(-1, data.files)).toBe(data.files[n - 1]);
    expect(fileOfRound(1e15, data.files)).toBeDefined();
    expect(fileOfRound(NaN, data.files)).toBe(data.files[0]);
  });
});

describe("formatKb", () => {
  it("trims trailing zeros and keeps two decimals", () => {
    expect(formatKb(281.34)).toBe("281.34 KB");
    expect(formatKb(255.1)).toBe("255.1 KB");
    expect(formatKb(0)).toBe("0 KB");
    expect(formatKb(1234567.891)).toBe("1234567.89 KB");
  });
});

describe("revealPlan", () => {
  it("reduced reveals all lines in one step; otherwise delays increase", () => {
    const lines = buildRound(0, data);
    expect(revealPlan(lines, true)).toEqual(lines.map(() => 0));
    const at = revealPlan(lines, false);
    expect(at[0]).toBe(0);
    for (let i = 2; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
    expect(at[1]).toBeGreaterThan(0);
  });
});

describe("lightsKeyAction", () => {
  const ev = (over: Record<string, unknown> = {}) => ({
    key: "`",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    target: null,
    ...over,
  });
  it("backtick toggles", () => {
    expect(lightsKeyAction(ev())).toBe("toggle");
    expect(lightsKeyAction(ev({ target: { tagName: "BUTTON" } }))).toBe("toggle");
  });
  it("ignores other keys", () => {
    expect(lightsKeyAction(ev({ key: "a" }))).toBe("ignore");
  });
  it("ignored in input, textarea, select, contenteditable", () => {
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      expect(lightsKeyAction(ev({ target }))).toBe("ignore");
    }
  });
  it("ignored with ctrl/meta/alt and on repeat", () => {
    for (const k of ["ctrlKey", "metaKey", "altKey", "repeat"]) {
      expect(lightsKeyAction(ev({ [k]: true }))).toBe("ignore");
    }
  });
});
