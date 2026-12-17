import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./pack.mjs";
import { writeWardrobeTemplates } from "./template.mjs";
import { wardrobeTemplate } from "../../src/lib/sprites/wardrobe-template";

const SLOTS = ["top", "outfit", "headwear", "face", "pet"] as const;

describe("committed wardrobe templates", () => {
  it("equal a fresh render", () => {
    const dir = mkdtempSync(join(tmpdir(), "wtpl-"));
    writeWardrobeTemplates({ outDir: dir });
    for (const slot of SLOTS) {
      const committed = (ext: string) =>
        readFileSync(join(ROOT, "public/wardrobe-templates", `${slot}.${ext}`));
      expect(committed("png").equals(readFileSync(join(dir, `${slot}.png`))), slot).toBe(true);
      // The JSON is committed in oxfmt style, so compare parsed values.
      expect(JSON.parse(committed("json").toString()), slot).toEqual(
        JSON.parse(readFileSync(join(dir, `${slot}.json`), "utf8")),
      );
    }
  });

  it("png size equals the layout size", () => {
    for (const slot of SLOTS) {
      const b = readFileSync(join(ROOT, "public/wardrobe-templates", `${slot}.png`));
      const t = wardrobeTemplate(slot);
      expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([t.width, t.height]);
    }
  });
});
