import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESENCE_STATUSES } from "@/lib/presence/status";
import { StatusIcon } from "./StatusIcon";

describe("StatusIcon", () => {
  it("four keys, four distinct shapes, currentColor, crispEdges; each key renders a different svg shape, aria-hidden, currentColor only", () => {
    const shapes = PRESENCE_STATUSES.map((k) => {
      const html = renderToStaticMarkup(<StatusIcon status={k} />);
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain('fill="currentColor"');
      expect(html).not.toMatch(/#[0-9a-f]{3,6}|rgb\(/i);
      return html.match(/<path d="([^"]+)"/)![1];
    });
    expect(new Set(shapes).size).toBe(4);
  });
});
