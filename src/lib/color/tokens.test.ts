import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SEASONS } from "../season";
import { contrastRatio, isOpaque, mixSrgb } from "./contrast";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const tokensCss = read("../../styles/tokens.css").replace(/\/\*[\s\S]*?\*\//g, "");
const globalsCss = read("../../app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");

type Decl = { name: string; value: string };

/** tokens.css has no nested rules, so a flat `selector { declarations }` parse is enough. */
function parseBlocks(css: string) {
  const light: Decl[] = [];
  const dark: Decl[] = [];
  const lightScope: Decl[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const target = m[1].includes('data-theme="dark"')
      ? dark
      : m[1].includes('data-theme="light"')
        ? lightScope
        : light;
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      target.push({ name: d[1], value: d[2].trim() });
    }
  }
  return { light, dark, lightScope };
}

const { light, dark, lightScope } = parseBlocks(tokensCss);
const lightMap = new Map(light.map((d) => [d.name, d.value]));
const darkMap = new Map(dark.map((d) => [d.name, d.value]));

const BRIEF_TOKENS = [
  "--color-workspace-primary",
  "--color-workspace-hover",
  "--color-pixel-primary",
  "--color-pixel-hover",
  "--color-canvas",
  "--color-surface",
  "--color-cream",
  "--color-tile",
  "--color-text-primary",
  "--color-text-secondary",
  "--color-text-pixel",
  "--color-border",
  "--color-divider",
  "--color-focus",
  "--color-success",
  "--color-warning",
  "--color-danger",
  "--color-info",
  "--color-room-floor",
  "--color-room-green",
  "--font-family-sans",
  "--font-family-mono",
  "--space-1",
  "--space-2",
  "--space-3",
  "--space-4",
  "--space-5",
  "--space-6",
  "--space-8",
  "--space-12",
  "--radius-sm",
  "--radius-md",
  "--radius-lg",
  "--radius-xl",
  "--radius-2xl",
  "--radius-full",
  "--shadow-card",
  "--shadow-dialog",
  "--shadow-pixel",
  "--breakpoint-md",
  "--breakpoint-lg",
  "--breakpoint-xl",
  "--size-control-min",
  "--size-sidebar",
  "--size-sidebar-rail",
  "--width-content",
  "--width-library",
  "--duration-ui",
  "--duration-step",
  "--duration-arrival",
];
const DERIVED_TOKENS = [
  "--color-workspace-action",
  "--color-workspace-action-hover",
  "--color-on-action",
  "--color-border-strong",
  "--color-success-tint",
  "--color-warning-tint",
  "--color-danger-tint",
  "--color-info-tint",
  "--color-ink-tint",
  "--color-scrim",
  "--font-family-icon",
  "--shadow-px-scene",
];

describe("tokens.css", () => {
  it("defines every brief token exactly once (light)", () => {
    for (const name of [...BRIEF_TOKENS, ...DERIVED_TOKENS]) {
      expect(light.filter((d) => d.name === name).length, name).toBe(1);
    }
    for (const name of ["caption", "label", "body", "subtitle", "title", "display", "hero"]) {
      for (const suffix of ["", "--line-height", "--font-weight"]) {
        expect(lightMap.has(`--text-${name}${suffix}`), `--text-${name}${suffix}`).toBe(true);
      }
    }
    expect(lightMap.get("--size-control-min")).toBe("44px");
    expect(new Set(light.map((d) => d.name)).size).toBe(light.length);
  });

  it("every --color-* token has a value in dark, and dark defines nothing that light lacks", () => {
    const colours = light.filter((d) => d.name.startsWith("--color-")).map((d) => d.name);
    for (const name of colours) expect(darkMap.has(name), name).toBe(true);
    for (const name of darkMap.keys()) expect(lightMap.has(name), name).toBe(true);
  });
});

/** Resolves a token to an opaque hex; tints are color-mix(in srgb, <fg> N%, <bg>) of other tokens. */
function resolve(map: Map<string, string>, name: string): string {
  const value = map.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  const mix = /^color-mix\(in srgb,\s*var\((--[\w-]+)\)\s+(\d+)%,\s*var\((--[\w-]+)\)\)$/.exec(
    value,
  );
  if (mix) return mixSrgb(resolve(map, mix[1]), resolve(map, mix[3]), Number(mix[2]) / 100);
  if (!isOpaque(value)) throw new Error(`${name} is not an opaque hex: ${value}`);
  return value;
}

const t = (n: string) => `--color-${n}`;
const TEXT_PAIRS: [string, string][] = [
  ["text-primary", "canvas"],
  ["text-primary", "surface"],
  ["text-secondary", "canvas"],
  ["text-secondary", "surface"],
  ["text-pixel", "cream"],
  ["text-pixel", "tile"],
  ["text-primary", "tile"],
  ["text-primary", "warning-tint"],
  ["text-primary", "cream"],
  ["text-secondary", "cream"],
  ["text-secondary", "tile"],
  ["disabled-fg", "disabled-bg"],
  ["text-primary", "readonly"],
  ["text-secondary", "readonly"],
  ["on-action", "workspace-action"],
  ["on-action", "workspace-action-hover"],
  ["on-action", "pixel-primary"],
  ["on-action", "pixel-hover"],
  ["text-primary", "ink-tint"],
  ["on-action", "status-busy"],
  ["on-action", "status-call"],
  ["on-action", "status-chill"],
  ["on-action", "status-help"],
];
for (const f of ["success", "warning", "danger", "info"]) {
  for (const bg of ["surface", "canvas", `${f}-tint`]) TEXT_PAIRS.push([f, bg]);
}
// Xì dách felt (SIM-310)
const FELTS = ["felt", "felt-idle", "felt-lost", "felt-tie"];
for (const bg of [...FELTS, "felt-pill", "felt-alert"]) TEXT_PAIRS.push(["on-action", bg]);
TEXT_PAIRS.push(
  ["felt-alert", "on-action"],
  ["felt-ink", "tape-win"],
  ["felt-ink", "tape-tie"],
  ["amount-lost", "felt-lost"],
);
const NON_TEXT_PAIRS: [string, string][] = [
  ["focus", "canvas"],
  ["focus", "surface"],
  ["focus", "cream"],
  ["focus", "tile"],
  ["border-strong", "surface"],
  ["border-strong", "canvas"],
  ["workspace-primary", "surface"],
  ["workspace-primary", "canvas"],
  ["workspace-action", "surface"],
  ["workspace-action", "canvas"],
  ["pixel-primary", "cream"],
  ["pixel-primary", "tile"],
  ["pixel-primary", "surface"],
];
for (const bg of [...FELTS, "felt-rim"]) NON_TEXT_PAIRS.push(["on-action", bg]);
// serif part of the sign-in headline, Display/Hero >= 24 px (WCAG large text)
// and the xì dách amount of a win, never under 24 px
const LARGE_TEXT_PAIRS: [string, string][] = [
  ["pixel-primary", "cream"],
  ["amount-win", "felt"],
];

/** The AA pair checks on one resolved token map; shared by the base themes and the season overlays. */
function checkPairs(theme: string, map: Map<string, string>) {
  const ratio = (a: string, b: string) => contrastRatio(resolve(map, t(a)), resolve(map, t(b)));

  it(`${theme} pairs pass AA (text 4.5:1)`, () => {
    for (const [fg, bg] of TEXT_PAIRS) {
      expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it(`${theme}: large text pairs pass 3:1`, () => {
    for (const [fg, bg] of LARGE_TEXT_PAIRS) {
      expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  it(`${theme}: focus ring and control border pass 3:1 (WCAG 1.4.11)`, () => {
    for (const [fg, bg] of NON_TEXT_PAIRS) {
      expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
}

describe.each([
  ["light", lightMap],
  ["dark", darkMap],
] as const)("%s theme contrast", (theme, own) => {
  // dark inherits any token it does not override (none today, but stay correct)
  checkPairs(theme, new Map([...lightMap, ...own]));
});

it("the xì dách felt is the same in light and dark", () => {
  const felt = [...lightMap.keys()].filter((n) => /^--color-(felt|tape|amount)\b/.test(n));
  expect(felt).toHaveLength(12);
  for (const name of felt) expect(darkMap.get(name), name).toBe(lightMap.get(name));
});

const SEASON_TOKENS = [
  "--color-workspace-primary",
  "--color-workspace-hover",
  "--color-workspace-action",
  "--color-workspace-action-hover",
  "--color-pixel-primary",
  "--color-pixel-hover",
  "--color-focus",
];
const seasonDir = new URL("../../styles/seasons/", import.meta.url);

describe("light scope", () => {
  it('one :where([data-theme="light"]) block', () => {
    const selectors = [...tokensCss.matchAll(/([^{}]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((sel) => sel.includes('data-theme="light"'));
    expect(selectors).toEqual(['@where([data-theme="light"])'.replace("@", ":")]);
  });

  it("sets exactly the tokens the dark block sets, each with the light value", () => {
    expect(lightScope.map((d) => d.name).sort()).toEqual([...darkMap.keys()].sort());
    for (const d of lightScope) expect(d.value, d.name).toBe(lightMap.get(d.name));
  });
});

describe("seasons", () => {
  const files = readdirSync(seasonDir)
    .filter((f) => f.endsWith(".css"))
    .map((f) => f.slice(0, -4))
    .sort();

  it("every SEASONS key has src/styles/seasons/<key>.css and every file is a SEASONS key", () => {
    expect(files).toEqual(SEASONS.map((s) => s.key).sort());
  });

  describe.each(SEASONS.map((s) => s.key))("%s", (key) => {
    // The season token blocks only; an effect block in `@layer base` (SIM-144 cursor) is tested by its own script.
    const css = read(`../../styles/seasons/${key}.css`)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/@layer base \{[\s\S]*\n\}\n?/, "");
    const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selector: m[1].trim(),
      decls: [...m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
        (d) => [d[1], d[2].trim()] as const,
      ),
    }));
    const lightBlocks = blocks.filter((b) => !b.selector.includes("data-theme"));
    const darkBlocks = blocks.filter((b) => b.selector.includes("data-theme"));

    it("imported in globals.css after tokens.css", () => {
      const tokensAt = globalsCss.indexOf('@import "../styles/tokens.css"');
      const seasonAt = globalsCss.indexOf(`@import "../styles/seasons/${key}.css"`);
      expect(tokensAt).toBeGreaterThanOrEqual(0);
      expect(seasonAt).toBeGreaterThan(tokensAt);
    });

    it("light block selector is exactly [data-season], dark block adds [data-theme=dark]; one of each", () => {
      expect(blocks.length).toBe(2);
      expect(lightBlocks.map((b) => b.selector)).toEqual([`[data-season="${key}"]`]);
      expect(darkBlocks.map((b) => b.selector)).toEqual([
        `[data-season="${key}"][data-theme="dark"]`,
      ]);
    });

    it("light and dark set only the 7 allowed tokens and the same set", () => {
      const names = (b: (typeof blocks)[number]) => b.decls.map(([n]) => n).sort();
      expect(names(lightBlocks[0])).toEqual([...SEASON_TOKENS].sort());
      expect(names(darkBlocks[0])).toEqual([...SEASON_TOKENS].sort());
    });

    const seasonLight = new Map(lightBlocks[0].decls);
    const seasonDark = new Map(darkBlocks[0].decls);
    checkPairs(`${key} light`, new Map([...lightMap, ...seasonLight]));
    checkPairs(`${key} dark`, new Map([...lightMap, ...darkMap, ...seasonLight, ...seasonDark]));
  });
});

describe("globals.css", () => {
  it("focus ring uses --color-focus, 2px, with an offset", () => {
    const rule = /:focus-visible\s*\{([^}]*)\}/.exec(globalsCss);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/outline:\s*2px solid var\(--color-focus\)/);
    expect(rule![1]).toMatch(/outline-offset:\s*2px/);
  });

  it("field box ring, checkbox accent, state layer and no status-dot", () => {
    const field = /\.field-box:focus-within\s*\{([^}]*)\}/.exec(globalsCss);
    expect(field).not.toBeNull();
    expect(field![1]).toMatch(/outline:\s*2px solid var\(--color-focus\)/);
    expect(field![1]).toMatch(/outline-offset:\s*2px/);
    expect(globalsCss.indexOf(".field-box:focus-within")).toBeGreaterThan(
      globalsCss.search(/:focus-visible\s*\{/),
    );
    expect(globalsCss).toContain("accent-color: var(--color-workspace-action)");
    expect(globalsCss).toContain(".state-layer:not(:disabled):hover::after");
    expect(globalsCss).not.toContain(".status-dot");
  });

  it("state layer child rule sits in a cascade layer", () => {
    // Unlayered CSS beats Tailwind utilities (absolute, sr-only, z-*) on the children.
    expect(globalsCss).toMatch(
      /@layer components\s*\{\s*\.state-layer > \*\s*\{\s*position: relative;\s*z-index: 1;\s*\}\s*\}/,
    );
  });

  it("state layer root position sits in a cascade layer", () => {
    // Unlayered CSS beats Tailwind utilities, so `state-layer absolute` would stay relative.
    expect(globalsCss).toMatch(
      /@layer components\s*\{\s*\.state-layer\s*\{\s*position: relative;\s*\}\s*\}/,
    );
    expect(globalsCss).not.toMatch(/^\.state-layer\s*\{[^}]*position:/m);
  });

  it("page containers cap the width and pad from the space scale", () => {
    const rule = (n: string) =>
      new RegExp(`@utility ${n}\\s*\\{([\\s\\S]*?\\n\\})`).exec(globalsCss)?.[1] ?? "";
    const content = rule("page-content");
    expect(content).toContain("max-width: var(--width-content)");
    expect(content).toContain("margin-inline: auto");
    expect(content).toContain("var(--space-6)");
    expect(content).toContain("var(--space-8)");
    expect(rule("page-library")).toContain("max-width: var(--width-library)");
    expect(globalsCss).not.toContain("--accent-shadow");
  });

  it("reduced-motion block sets animation and transition to none", () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\n\})/.exec(globalsCss);
    expect(block).not.toBeNull();
    expect(block![1]).toMatch(/animation:\s*none\s*!important/);
    expect(block![1]).toMatch(/transition:\s*none\s*!important/);
  });

  it("@theme inline does not redefine any token defined in tokens.css", () => {
    const inline = /@theme inline\s*\{([^}]*)\}/.exec(globalsCss);
    expect(inline).not.toBeNull();
    const names = [...inline![1].matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
    for (const name of names) {
      expect(lightMap.has(name), name).toBe(false);
    }
  });
});

describe("auth world and pixel chrome (replaces world-palette.test.ts)", () => {
  const aw = globalsCss.slice(globalsCss.indexOf(".aw-stage"));
  const rule = (selector: string) => {
    const start = globalsCss.indexOf(`${selector} {`);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return globalsCss.slice(start, globalsCss.indexOf("}", start));
  };

  it("defines no --aw- tokens", () => {
    expect(globalsCss).not.toContain("--aw-");
  });

  it("the aw rules read tokens only and have no motion", () => {
    expect(aw).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(aw).not.toMatch(/animation|transition|@keyframes/);
    for (const m of aw.matchAll(/var\((--[\w-]+)/g)) {
      expect(m[1]).toMatch(/^--(color|text|space|radius|shadow)-|^--font-serif$/);
    }
  });

  it("the aw block comes once, before the aw-world rules", () => {
    expect(globalsCss.split(".aw-stage {")).toHaveLength(2);
    expect(globalsCss.indexOf(".aw-world {")).toBeGreaterThan(globalsCss.indexOf(".aw-stage {"));
  });

  it("surfaces use cream and tile", () => {
    expect(rule(".aw-stage")).toContain("background: var(--color-cream)");
    expect(rule(".aw-card")).toContain("background: var(--color-cream)");
    expect(rule(".aw-strip")).toContain("var(--color-tile)");
  });

  it("the headline is Display below 1024 px and Hero from 1024 px", () => {
    expect(rule(".aw-headline")).toContain("var(--text-display)");
    const media = /@media \(width >= 1024px\)\s*\{\s*\.aw-headline\s*\{([^}]*)\}/.exec(globalsCss);
    expect(media).not.toBeNull();
    expect(media![1]).toContain("var(--text-hero)");
  });

  it("the serif word keeps Fraunces in pixel green", () => {
    const r = rule(".aw-serif");
    expect(r).toContain("font-family: var(--font-serif)");
    expect(r).toContain("color: var(--color-pixel-primary)");
  });

  it("filled buttons in the auth card are pixel green with hover and ledge", () => {
    const base = rule('.aw-card [data-variant="filled"]');
    expect(base).toContain("var(--color-pixel-primary)");
    expect(base).toContain("box-shadow: var(--shadow-pixel)");
    expect(rule('.aw-card [data-variant="filled"]:enabled:hover')).toContain(
      "var(--color-pixel-hover)",
    );
    expect(rule('.aw-card [data-variant="filled"]:disabled')).toContain("box-shadow: none");
  });

  it(".px-frame is a pixel-green frame with the pixel ledge", () => {
    const r = rule(".px-frame");
    expect(r).toContain("var(--color-pixel-primary)");
    expect(r).toContain("box-shadow: var(--shadow-pixel)");
  });

  it("the old pixel button, strip and title rules are gone", () => {
    expect(globalsCss).not.toMatch(/\.px-(card|strip|title)\b/);
  });
});

describe("compat layer removed (slice 7)", () => {
  const ws = (s?: string) => s?.replace(/\s+/g, " ").trim();
  const names = (decls: Decl[], prefix: string) =>
    decls.filter((d) => d.name.startsWith(prefix)).map((d) => d.name);
  const values = (decls: Decl[], prefix: string) =>
    decls.filter((d) => d.name.startsWith(prefix)).map((d) => d.value);

  it("globals.css defines no colour value", () => {
    expect(globalsCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
  });

  it(":root and dark blocks only set color-scheme", () => {
    expect(ws(/:root\s*\{([^}]*)\}/.exec(globalsCss)?.[1])).toBe("color-scheme: light;");
    expect(ws(/\[data-theme="dark"\]\s*\{([^}]*)\}/.exec(globalsCss)?.[1])).toBe(
      "color-scheme: dark;",
    );
  });

  it('[data-theme="light"] sets only color-scheme: light', () => {
    expect(ws(/\[data-theme="light"\]\s*\{([^}]*)\}/.exec(globalsCss)?.[1])).toBe(
      "color-scheme: light;",
    );
  });

  it("@theme inline keeps only the art outline and layout sizes", () => {
    const inline = /@theme inline\s*\{([^}]*)\}/.exec(globalsCss);
    const found = [...(inline?.[1] ?? "").matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
    expect(found).toEqual([
      "--color-px-outline",
      "--container-content",
      "--container-library",
      "--spacing-control",
      "--spacing-sidebar",
      "--spacing-sidebar-rail",
    ]);
  });

  it("every var() in globals.css is a tokens.css token", () => {
    for (const m of globalsCss.matchAll(/var\((--[\w-]+)/g)) {
      expect(lightMap.has(m[1]) || m[1] === "--font-serif", m[1]).toBe(true);
    }
  });

  it("dead rules are gone and the last literals read tokens", () => {
    expect(globalsCss).not.toMatch(/\.(?:font-heading|text-h2|px-stage|px-heading)\b/);
    expect(globalsCss).toMatch(/(?:^|\n)\.i\s*\{[^}]*font-family:\s*var\(--font-family-icon\);/);
    expect(globalsCss).toMatch(/\.px-scene\s*\{[^}]*box-shadow:\s*var\(--shadow-px-scene\);/);
    expect(globalsCss).toMatch(/dialog::backdrop\s*\{[^}]*background:\s*var\(--color-scrim\);/);
    expect(globalsCss).toMatch(
      /(?:^|\n)body\s*\{[^}]*background-color:\s*var\(--color-canvas\);\s*color:\s*var\(--color-text-primary\);/,
    );
  });

  it("moved values are unchanged", () => {
    const ink = "color-mix(in srgb, var(--color-text-primary) 5%, var(--color-surface))";
    expect(ws(lightMap.get("--color-ink-tint"))).toBe(ink);
    expect(ws(darkMap.get("--color-ink-tint"))).toBe(ink);
    expect(lightMap.get("--color-scrim")).toBe("rgba(28, 28, 28, 0.32)");
    expect(darkMap.get("--color-scrim")).toBe("rgba(0, 0, 0, 0.6)");
    expect(lightMap.get("--font-family-icon")).toBe('"Material Symbols Outlined"');
    const frame =
      "0 -2px 0 0 var(--px-outline), 0 2px 0 0 var(--px-outline), -2px 0 0 0 var(--px-outline), 2px 0 0 0 var(--px-outline)";
    expect(ws(lightMap.get("--shadow-px-scene"))).toBe(frame);
    expect(ws(darkMap.get("--shadow-px-scene"))).toBe(frame);
  });

  it("pixel art palette lives in tokens.css only", () => {
    expect(globalsCss).not.toMatch(/--px-[\w-]+\s*:/);
    expect(names(light, "--px-")).toEqual([
      "--px-outline",
      "--px-accent",
      "--px-floor",
      "--px-wall",
    ]);
    expect(values(light, "--px-")).toEqual(["#2a3140", "#14b8a6", "#d9dee5", "#eef1f5"]);
    expect(names(dark, "--px-")).toEqual(["--px-outline", "--px-floor", "--px-wall"]);
    expect(values(dark, "--px-")).toEqual(["#8b95a7", "#1e2228", "#2a2f37"]);
  });
});
