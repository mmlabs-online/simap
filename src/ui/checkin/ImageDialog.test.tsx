import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ImageDialog } from "./ImageDialog";

const render = (open: boolean) =>
  renderToStaticMarkup(
    <ImageDialog
      open={open}
      src="blob:x"
      label="Image from An at 12:30"
      openerRef={{ current: null }}
      onClose={() => {}}
    />,
  );

describe("ImageDialog", () => {
  it("renders nothing when closed", () => {
    expect(render(false)).toBe("");
  });
  it("is labelled, has a Close button and no download or copy control", () => {
    const html = render(true);
    expect(html).toContain('aria-label="Image from An at 12:30"');
    expect(html).toContain("Close");
    expect(html).not.toContain("download");
    expect(html.toLowerCase()).not.toContain("copy");
    expect(html.toLowerCase()).not.toContain("download");
  });
});
