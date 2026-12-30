// Heuristic regex scan (it cannot see strings built in code): user-facing text must live in src/ui/copy.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const PROPS =
  "aria-label|title|placeholder|alt|label|subtitle|submitLabel|cancelLabel|emptyText|description";
const JSX_TEXT = />([^<>{}();=]*\p{L}[^<>{}();=]*)</gu;
const PROP_LITERAL = new RegExp(`\\b(?:${PROPS})=(?:"[^"]*"|'[^']*')`);

function findLiterals(source: string): string[] {
  const found: string[] = [];
  const lines = source.split("\n").filter((l) => !/\/\/ copy-ok: \S/.test(l));
  for (const m of lines.join("\n").matchAll(JSX_TEXT)) {
    if (m[1].trim()) found.push(m[1].trim());
  }
  for (const l of lines) {
    const m = PROP_LITERAL.exec(l);
    if (m) found.push(m[0]);
  }
  return found;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const norm = (p: string) => p.replace(/\\/g, "/");

const D226_TITLES = ["Top đại gia", "Top Hoa Hậu", "Kẻ hủy diệt cookie"];
// The game's Vietnamese name, as GAM-17 *History* spells these labels (exception to D36), only in points.ts.
const XIDACH_LABELS = ["Xì dách held", "Xì dách returned"];
// D255: the same exception for the API messages and the settings section (GAM-13, GAM-15), per file.
const XIDACH_STRINGS: Record<string, string[]> = {
  "movement.ts": ["You are at the xì dách table"],
  "api.ts": [
    "A room can have only one xì dách table. Remove the one that is there first.",
    "Xì dách is not turned on for this organization.",
    "There is no xì dách table in this room.",
    "Too many xì dách requests at once. Try again in a moment.",
    "A xì dách round is open or running. Turn xì dách off and try again in about two minutes.",
  ],
  "cookie-rules.ts": [
    "Play a round of xì dách at a table",
    "A winning hand pays 1 × the bet; ngũ linh, xì dách and xì bàng pay 2 × the bet. The same applies when the banker wins.",
  ],
  "roomlayout.ts": ["A room can have only one xì dách table. Remove the one that is there first."],
  "xidach.ts": [
    "Xì dách",
    "Turn xì dách on",
    "No xì dách table is placed. Nobody can play until you place one in a room's layout.",
    "Loading Xì dách settings…",
    "Xì dách settings saved.",
    "Xì bàng",
    "Ngũ linh",
    "Quắc",
    "xì dách",
    // GAM-16 *Quick lines*: the six fixed lines.
    "Hên quá!",
    "Xui ghê!",
    "Rút nữa đi!",
    "Dằn thôi!",
    "Nhanh lên nào!",
    "Ván nữa không?",
  ],
};

// PRE-17 (G1, D268): the texts of the two Tết scenes keep "Tết", as the spec spells them; only in scene.ts.
const SCENE_STRINGS = [
  "Step into the Tết corner",
  "The Tết corner is full",
  "Sit on the Tết bamboo bench",
  "The Tết bamboo bench is full",
];

describe("copy rules", () => {
  it("components contain no user-facing literals", () => {
    expect(findLiterals("<p>Hello</p>")).toEqual(["Hello"]);
    expect(findLiterals('<a aria-label="Hi" />')).toEqual(['aria-label="Hi"']);
    expect(findLiterals("<b>\n  Hello\n</b>")).toEqual(["Hello"]);
    expect(findLiterals("<p>{shellCopy.x}</p>")).toEqual([]);
    expect(findLiterals('<a aria-label="Hi" /> // copy-ok: fixture')).toEqual([]);

    const files = [...walk(join(ROOT, "src/ui")), ...walk(join(ROOT, "src/app"))]
      .map(norm)
      .filter((p) => p.endsWith(".tsx") && !/\.test\./.test(p) && !p.includes("/src/app/api/"));
    expect(files.length).toBeGreaterThan(5);
    const offenders = files.flatMap((f) =>
      findLiterals(readFileSync(f, "utf8")).map((x) => `${f}: ${x}`),
    );
    expect(offenders).toEqual([]);
  });

  it("copy files contain no Vietnamese diacritics", () => {
    const dir = join(ROOT, "src/ui/copy");
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(2);
    for (const f of files) {
      let s = readFileSync(join(dir, f), "utf8");
      // D226: Ming's three board titles keep their Vietnamese names (exception to D36), only in ranking.ts.
      if (f === "ranking.ts") for (const t of D226_TITLES) s = s.replaceAll(t, "");
      if (f === "points.ts") for (const t of XIDACH_LABELS) s = s.replaceAll(t, "");
      // Whole string literals only, with their quotes.
      for (const t of XIDACH_STRINGS[f] ?? []) s = s.replaceAll(`"${t}"`, "");
      if (f === "scene.ts") for (const t of SCENE_STRINGS) s = s.replaceAll(`"${t}"`, "");
      expect(s.normalize("NFD"), f).not.toMatch(/[̀-ͯ]|[đĐ]/);
    }
  });

  it("ranking.ts still contains the three D226 titles (the exemption cannot go stale)", () => {
    const s = readFileSync(join(ROOT, "src/ui/copy/ranking.ts"), "utf8");
    for (const t of D226_TITLES) expect(s).toContain(`"${t}"`);
  });

  it("points.ts still contains the two xì dách labels (the exemption cannot go stale)", () => {
    const s = readFileSync(join(ROOT, "src/ui/copy/points.ts"), "utf8");
    for (const t of XIDACH_LABELS) expect(s).toContain(`"${t}"`);
  });

  it("the xì dách strings are still in their files (the exemption cannot go stale)", () => {
    for (const [f, strings] of Object.entries(XIDACH_STRINGS)) {
      const s = readFileSync(join(ROOT, "src/ui/copy", f), "utf8");
      for (const t of strings) expect(s, f).toContain(`"${t}"`);
    }
  });

  it("scene.ts still contains the Tết scene texts (the exemption cannot go stale)", () => {
    const s = readFileSync(join(ROOT, "src/ui/copy/scene.ts"), "utf8");
    for (const t of SCENE_STRINGS) expect(s).toContain(`"${t}"`);
  });

  it("root layout declares lang en", () => {
    const s = readFileSync(join(ROOT, "src/app/layout.tsx"), "utf8");
    expect(s).toContain('lang="en"');
    expect(s).not.toContain('lang="vi"');
  });
});
