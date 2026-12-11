import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ImageMessage } from "./ImageMessage";
import type { ChatImages } from "./useChatImages";

const label = "Image from Nguyễn An at 12:30";
const images = (url: string | null, status: ReturnType<ChatImages["status"]>): ChatImages => ({
  url: () => url,
  status: () => status,
  request: () => {},
});
const render = (i?: ChatImages) =>
  renderToStaticMarkup(
    <ImageMessage messageId="1" width={480} height={240} label={label} images={i} />,
  );

describe("ImageMessage", () => {
  it("shows a sized placeholder and no img before the image loads", () => {
    const html = render(images(null, "loading"));
    expect(html).toContain("width:240px;height:120px");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<button");
  });
  it("a ready image is a labelled button holding an empty-alt img in the same box", () => {
    const html = render(images("blob:x", "ready"));
    expect(html).toContain(`<button type="button" aria-label="${label}"`);
    expect(html).toContain('<img src="blob:x" alt=""');
    expect(html).toContain("width:240px;height:120px");
  });
  it("a failed load is plain text with no button", () => {
    const html = render(images(null, "failed"));
    expect(html).toContain("Image unavailable");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<img");
  });
});
