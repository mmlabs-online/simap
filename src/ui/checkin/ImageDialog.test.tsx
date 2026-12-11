import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ImageDialog } from "./ImageDialog";

// No DOM in this suite: hooks are stubbed so the component can be called directly to inspect its root props.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  useRef: (v: unknown) => ({ current: v }),
  useEffect: () => {},
}));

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
  it("stops clicks from bubbling to the message bubble that hosts it", () => {
    const el = ImageDialog({
      open: true,
      src: "blob:x",
      label: "x",
      openerRef: { current: null },
      onClose: () => {},
    }) as { props: { onClick: (e: { stopPropagation: () => void }) => void } };
    const stopPropagation = vi.fn();
    el.props.onClick({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledOnce();
  });
});
