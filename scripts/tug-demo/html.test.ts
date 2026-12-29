import { describe, expect, it } from "vitest";
import { assembleHtml, dropSeasonAssets, escapeScript, remoteReferences } from "./html.mjs";

const parts = (p: { css?: string; js?: string }) => ({ title: "t", css: "", js: "", ...p });

describe("demo html", () => {
  it("keeps the script inside its element", () => {
    const js = 'const a = "</SCRIPT><!--";';
    expect(escapeScript(js)).toBe('const a = "<\\/SCRIPT><\\!--";');
    const html = assembleHtml(parts({ js }));
    expect(html.match(/<\/script>/gi)).toHaveLength(1);
    // The escaped text means the same to the browser.
    expect(new Function(`${escapeScript(js)} return a;`)()).toBe("</SCRIPT><!--");
  });

  it("takes data urls and replaces the season cursors", () => {
    const css = 'a{cursor:url("/seasons/tet/cursor.png"),auto;src:url(data:font/woff2;base64,AA)}';
    expect(dropSeasonAssets(css)).toContain("url(data:,),auto");
    expect(() => assembleHtml(parts({ css }))).not.toThrow();
  });

  it.each([
    ["@font-face{src:url(https://fonts.gstatic.com/x.woff2)}"],
    ["a{background:url('/sprites/tug.png')}"],
    ['@import url("https://fonts.googleapis.com/css2");'],
    ['@import "other.css";'],
  ])("refuses a style that would fetch: %s", (css) => {
    expect(() => assembleHtml(parts({ css }))).toThrow(/would fetch/);
  });

  it.each([
    '<script src="https://example.com/a.js"></script>',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2">',
    '<img src="/sprites/office.png">',
  ])("refuses a remote element: %s", (markup) => {
    expect(remoteReferences(markup)).toHaveLength(1);
  });

  it("does not read text inside the script as markup", () => {
    expect(() => assembleHtml(parts({ js: 'x = "<img src=/a.png>";' }))).not.toThrow();
  });
});
