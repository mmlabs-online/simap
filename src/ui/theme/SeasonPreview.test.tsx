import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { themeCopy } from "../copy/theme";
import { SeasonPreview } from "./SeasonPreview";

describe("SeasonPreview", () => {
  const html = renderToStaticMarkup(<SeasonPreview season="christmas" />);
  it("each panel is a labelled group with a visible heading", () => {
    expect(html).toContain(`role="group" aria-label="${themeCopy.lightPreview}"`);
    expect(html).toContain(`role="group" aria-label="${themeCopy.darkPreview}"`);
    expect(html).toContain(`>${themeCopy.light}</p>`);
    expect(html).toContain(`>${themeCopy.dark}</p>`);
  });
  it("samples are inert, buttons are not tabbable, the caption says colours only", () => {
    expect(html.match(/inert=""/g)).toHaveLength(2);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(4);
    expect(html).toContain(themeCopy.previewCaption);
  });
  it("samples use the 7 season tokens", () => {
    for (const c of [
      "bg-workspace-action",
      "bg-pixel-primary",
      "text-workspace-primary",
      "outline-focus",
      "bg-workspace-primary",
      "bg-workspace-hover",
      "bg-workspace-action-hover",
      "bg-pixel-hover",
      "bg-focus",
    ])
      expect(html, c).toContain(c);
  });
  it("a season sets data-season on both panels; None sets none and adds the caption", () => {
    expect(html.match(/data-season="christmas"/g)).toHaveLength(2);
    const none = renderToStaticMarkup(<SeasonPreview season={null} />);
    expect(none).not.toContain("data-season");
    expect(none).toContain(themeCopy.previewNone);
  });
});
