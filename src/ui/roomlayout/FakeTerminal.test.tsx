import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("./useReducedMotion");
  vi.resetModules();
});

async function render(reduced: boolean) {
  vi.doMock("./useReducedMotion", () => ({ useReducedMotion: () => reduced }));
  const { FakeTerminal } = await import("./FakeTerminal");
  return renderToStaticMarkup(<FakeTerminal />);
}

describe("FakeTerminal", () => {
  it("reduced motion renders the whole round at once with red was and green now spans", async () => {
    const html = await render(true);
    expect(html).toContain("glyphhanger --subset=Inter-Light.ttf");
    expect(html).toContain("Warning: Accessing non-existent property &#x27;which&#x27;");
    expect(html).toMatch(/text-\[#ff6b6b\]">281\.34 KB</);
    expect(html).toMatch(/text-\[#5af78e\]">255\.1 KB</);
    expect(html).toContain("Inter-Light-subset.woff2");
  });
  it("is hidden from screen readers except for a short note", async () => {
    const html = await render(true);
    expect(html).toContain('class="sr-only"');
    expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it("without reduced motion only the command line starts (typing)", async () => {
    const html = await render(false);
    expect(html).not.toContain("Warning:");
  });
});
