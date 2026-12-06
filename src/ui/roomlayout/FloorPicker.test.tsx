import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LayoutItem } from "@/lib/sprites/layout";
import { FloorPicker } from "./FloorPicker";

const art = { sprite: null, hasImage: false, imageVersion: 0 };
const item = (builtinKey: string, name: string): LayoutItem => ({
  builtinKey,
  name,
  group: "floor",
  w: 1,
  h: 1,
  kind: "floor",
  directional: false,
  fixedSize: true,
  art: { n: art, e: art, s: art, w: art },
});
const options = [item("floor.wood", "Sàn gỗ"), item("floor.carpet", "Carpet")];
const html = (current: Parameters<typeof FloorPicker>[0]["current"], disabled = false) =>
  renderToStaticMarkup(
    <FloorPicker
      options={options}
      current={current}
      disabled={disabled}
      atlas={null}
      onPick={() => {}}
    />,
  );

describe("FloorPicker", () => {
  it("is a labelled radio group listing the floors with names", () => {
    const h = html({ kind: "single", sprite: "floor.wood" });
    expect(h).toContain("<fieldset");
    expect(h).toContain("<legend");
    expect(h).toContain(">Floor<");
    expect(h.match(/type="radio"/g)).toHaveLength(2);
    expect(h).toContain("Sàn gỗ");
    expect(h).toContain("Carpet");
  });

  it("marks the current floor", () => {
    const h = html({ kind: "single", sprite: "floor.carpet" });
    expect(h.match(/checked=""/g)).toHaveLength(1);
    expect(
      /value="floor.carpet"[^>]*checked/.test(h) || /checked=""[^>]*value="floor.carpet"/.test(h),
    ).toBe(true);
    expect(h).not.toContain("Mixed");
  });

  it("shows Mixed and None with nothing checked", () => {
    const mixed = html({ kind: "mixed" });
    expect(mixed).toContain("Mixed");
    expect(mixed).not.toContain('checked=""');
    expect(html({ kind: "none" })).toContain("None");
  });

  it("disables every radio while frozen", () => {
    const h = html({ kind: "none" }, true);
    expect(h.match(/disabled=""/g)).toHaveLength(2);
  });

  it("many floors render inside one scroll list with a radio each; the Mixed status stays outside the list", () => {
    const many = Array.from({ length: 22 }, (_, n) => item(`floor.f${n}`, `Floor ${n}`));
    const h = renderToStaticMarkup(
      <FloorPicker
        options={many}
        current={{ kind: "mixed" }}
        disabled={false}
        atlas={null}
        onPick={() => {}}
      />,
    );
    const start = h.indexOf("max-h-64 flex-col") >= 0 ? h.indexOf("max-h-64") : -1;
    expect(start).toBeGreaterThan(0);
    expect(h.match(/overflow-auto/g)).toHaveLength(1);
    expect(h.match(/type="radio"/g)).toHaveLength(22);
    expect(h.indexOf("Mixed")).toBeLessThan(start);
    expect(h.indexOf('type="radio"')).toBeGreaterThan(start);
  });
});
