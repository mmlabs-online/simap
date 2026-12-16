import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lightsCopy } from "../copy/lights";
import { LightsButton } from "./LightsToggle";

describe("LightsButton", () => {
  it("renders aria-pressed=false and the turn-off label", () => {
    const html = renderToStaticMarkup(<LightsButton off={false} onToggle={() => {}} />);
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain(`aria-label="${lightsCopy.turnOff}"`);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-hidden="true"');
  });
  it("renders aria-pressed=true and the turn-on label", () => {
    const html = renderToStaticMarkup(<LightsButton off onToggle={() => {}} />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(`aria-label="${lightsCopy.turnOn}"`);
  });
});
