import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shellCopy } from "@/ui/copy/shell";
import manifest from "./manifest";

describe("manifest", () => {
  const m = manifest();
  it("has the app fields", () => {
    expect(m).toMatchObject({
      name: shellCopy.brand,
      short_name: shellCopy.brand,
      start_url: "/",
      scope: "/",
      display: "standalone",
      theme_color: "#A56540",
    });
  });
  it("lists 192, 512 and a maskable icon whose files exist at the stated size", () => {
    expect(m.icons?.map((i) => [i.sizes, i.purpose])).toEqual([
      ["192x192", undefined],
      ["512x512", undefined],
      ["512x512", "maskable"],
    ]);
    for (const icon of m.icons ?? []) {
      const buf = readFileSync(join(process.cwd(), "public", icon.src));
      const side = Number(String(icon.sizes).split("x")[0]);
      expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([side, side]);
    }
  });
});
