import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SNOW_Z } from "@/lib/snow";
import { SeasonEffects, SnowCanvasView } from "./SeasonEffects";

describe("SeasonEffects", () => {
  it("server render is empty (no node before hydration)", () => {
    expect(renderToStaticMarkup(<SeasonEffects />)).toBe("");
  });

  it("SnowCanvasView: aria-hidden canvas, pointer-events-none fixed inset-0, z-[SNOW_Z], print:hidden, no tabindex, no text", () => {
    const html = renderToStaticMarkup(<SnowCanvasView />);
    expect(html).toMatch(/^<canvas [^>]*><\/canvas>$/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("pointer-events-none fixed inset-0");
    expect(html).toContain(`z-[${SNOW_Z}]`);
    expect(html).toContain("print:hidden");
    expect(html).not.toContain("tabindex");
  });
});
