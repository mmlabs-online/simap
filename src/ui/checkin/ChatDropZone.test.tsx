import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatDropZone, DropHint } from "./ChatDropZone";

describe("ChatDropZone", () => {
  it("DropHint is a dashed, aria-hidden, pointer-events-none overlay with the copy", () => {
    const html = renderToStaticMarkup(<DropHint />);
    expect(html).toContain("border-dashed");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("Drop image to attach");
  });
  it("renders its children and no hint by default", () => {
    const html = renderToStaticMarkup(
      <ChatDropZone shown enabled onFile={() => {}} onRefuse={() => {}}>
        <i>CHILD</i>
      </ChatDropZone>,
    );
    expect(html).toContain("<i>CHILD</i>");
    expect(html).not.toContain("Drop image to attach");
  });
});
