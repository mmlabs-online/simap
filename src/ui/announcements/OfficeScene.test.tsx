import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OfficeScene } from "./OfficeScene";
import { SCENE_PROPS } from "./officeScene";

describe("OfficeScene", () => {
  it("every prop background carries ?v=<office.json meta.version>", () => {
    const atlas = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as {
      meta: { version: string };
    };
    const html = renderToStaticMarkup(<OfficeScene />);
    const url = `/sprites/office.png?v=${encodeURIComponent(atlas.meta.version)}`;
    expect(html.split(url).length - 1).toBe(SCENE_PROPS.length);
    expect(html).not.toContain("url(/sprites/office.png)");
  });
});
