import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { roomlayoutCopy } from "../copy/roomlayout";
import { TugMachines } from "./TugMachines";

const entry = (x: number, name: string) => ({
  x,
  y: 2,
  memberId: `m${x}`,
  name,
  opponent: "buffalo" as const,
});
const box = { x: 0, y: 0, w: 60, h: 18 };

const html = renderToStaticMarkup(
  <TugMachines
    scene={{
      busy: [entry(1, "Lan"), entry(3, "")],
      wins: [{ ...entry(5, "Vy"), at: "a" }],
      nextAt: null,
      key: "",
    }}
    places={{
      labels: [{ ...entry(1, "Lan"), box }],
      wins: [{ ...entry(5, "Vy"), at: "a", box }],
    }}
  />,
);

describe("TugMachines", () => {
  it("hides the pills from a screen reader", () => {
    expect(html).toMatch(/aria-hidden="true" data-map-tug-name/);
    expect(html).toMatch(/aria-hidden="true" data-map-tug-win/);
    expect(html).toContain(">Lan</span>");
    expect(html).toContain("> beat the buffalo!</span>");
  });

  it("reads one line per busy machine, also without a label, and names the unnamed", () => {
    expect(html.match(/data-map-tug-state/g)).toHaveLength(2);
    expect(html).toContain("Tug-of-war machine: Lan is playing the buffalo.");
    expect(html).toContain(
      `Tug-of-war machine: ${roomlayoutCopy.presence.unnamed} is playing the buffalo.`,
    );
  });

  it("has one live region and animates nothing", () => {
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).not.toMatch(/animate|transition/);
  });
});
