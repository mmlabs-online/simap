// `pnpm demo:tug`: the tug-of-war demo (`/dev/tug`) as one HTML file that plays with no server and no network, to judge
// the game on a phone before it is switched on (OQ-383, SIM-294). Writes .cache/tug-demo.html.
// The bundler is the Vite that Vitest already installs; the two fonts are downloaded while building and put inside.
// Run with Node's type stripping: the icon list is read from src/lib/icons.ts.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import tailwind from "@tailwindcss/postcss";
import { iconFontHref } from "../src/lib/icons.ts";
import { assembleHtml } from "./tug-demo/html.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = resolve(ROOT, ".cache/tug-demo.html");
const APP_FONT =
  "https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap";
/** Google Fonts sends woff2 to a current browser only. */
const BROWSER =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

// Vite is Vitest's own dependency and PostCSS is Vite's, so each is resolved from where the other is installed.
const vitest = createRequire(import.meta.url).resolve("vitest/package.json");
const vitePath = createRequire(vitest).resolve("vite");
const load = async (/** @type {string} */ path) => import(pathToFileURL(path).href);

async function download(/** @type {string} */ url) {
  const res = await fetch(url, { headers: { "user-agent": BROWSER } }).catch((e) => {
    throw new Error(`Could not download the fonts (${url}): ${e.cause?.code ?? e.message}`);
  });
  if (!res.ok) throw new Error(`Could not download the fonts (${url}): HTTP ${res.status}`);
  return res;
}

/** The `@font-face` rules of a Google Fonts stylesheet with their files inside; `subset` keeps one of them. */
async function inlineFonts(/** @type {string} */ url, /** @type {string=} */ subset) {
  const sheet = await (await download(url)).text();
  const rules = [...sheet.matchAll(/(?:\/\*\s*([\w-]+)\s*\*\/\s*)?(@font-face\s*\{[^}]*\})/g)]
    .filter((m) => !subset || m[1] === subset)
    .map((m) => m[2]);
  if (rules.length === 0) throw new Error(`Could not download the fonts: no face in ${url}`);
  const inlined = rules.map(async (rule) => {
    const file = rule.match(/url\((https:[^)]+)\)/)?.[1];
    if (!file) throw new Error(`Could not download the fonts: no file in ${url}`);
    const bytes = Buffer.from(await (await download(file)).arrayBuffer());
    return rule.replace(file, `data:font/woff2;base64,${bytes.toString("base64")}`);
  });
  return (await Promise.all(inlined)).join("\n");
}

/** One classic script, so that the file also works from `file://`. */
async function script() {
  const vite = await load(vitePath);
  const result = await vite.build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    logLevel: "error",
    resolve: { alias: { "@": resolve(ROOT, "src") } },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      modulePreload: false,
      chunkSizeWarningLimit: 2000,
      rolldownOptions: {
        input: resolve(ROOT, "scripts/tug-demo/main.tsx"),
        output: { format: "iife" },
      },
    },
  });
  const chunks = [result]
    .flat()
    .flatMap((r) => r.output)
    .filter((o) => o.type === "chunk");
  if (chunks.length !== 1) throw new Error(`Expected one script, got ${chunks.length}`);
  return chunks[0].code;
}

/** The app's own stylesheet with only the classes the app uses. */
async function styles() {
  const { default: postcss } = await load(createRequire(vitePath).resolve("postcss"));
  const file = resolve(ROOT, "src/app/globals.css");
  const done = await postcss([tailwind({ base: ROOT, optimize: true })]).process(
    readFileSync(file, "utf8"),
    { from: file },
  );
  return done.css;
}

const [js, css, appFont, iconFont] = await Promise.all([
  script(),
  styles(),
  inlineFonts(APP_FONT, "latin"),
  inlineFonts(iconFontHref()),
]);
const html = assembleHtml({
  title: "Tug-of-war demo",
  css: `${appFont}\n${iconFont}\n:root { --font-app-sans: "Be Vietnam Pro"; }\n${css}`,
  js,
});
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
console.log(`${OUT} (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);
