import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FormFooterBar } from "./FormFooterBar";

const props = {
  status: { tone: "dirty" as const, text: "Unsaved changes" },
  cancelLabel: "Cancel",
  saveLabel: "Save changes",
  busyLabel: "Saving",
  canCancel: true,
  canSave: true,
  busy: false,
  onCancel: () => {},
};
const render = (extra: { sticky?: boolean; busy?: boolean } = {}) =>
  renderToStaticMarkup(<FormFooterBar {...props} {...extra} />);

describe("FormFooterBar", () => {
  it("default is in flow (no sticky, no data-slot)", () => {
    const h = render();
    expect(h).not.toContain("sticky");
    expect(h).not.toContain("data-slot");
  });
  it("sticky: data-slot=save-bar, sticky bottom-0, bg-surface, end padding, buttons flex-wrap", () => {
    const h = render({ sticky: true });
    for (const c of [
      'data-slot="save-bar"',
      "sticky",
      "bottom-0",
      "bg-surface",
      "pe-[calc(--spacing(16))]",
      "md:pe-[calc(--spacing(20))]",
      "flex-wrap",
    ])
      expect(h).toContain(c);
  });
  it("status stays on one line on a phone: text truncates, detail hidden below sm", () => {
    const h = renderToStaticMarkup(
      <FormFooterBar
        {...props}
        status={{ tone: "saved", text: "All changes saved", detail: "Saved to your account" }}
        sticky
      />,
    );
    expect(h).toContain('class="truncate"');
    expect(h).toMatch(/class="hidden[^"]*sm:inline"[^>]*>Saved to your account/);
  });
  it("error status wraps instead of truncating", () => {
    const h = renderToStaticMarkup(
      <FormFooterBar {...props} status={{ tone: "error", text: "Photo too big" }} sticky />,
    );
    expect(h).toContain("break-words");
    expect(h).not.toContain("truncate");
  });
  it("Save label is rendered in full while idle and busy", () => {
    expect(render({ sticky: true })).toContain("Save changes");
    expect(render({ sticky: true, busy: true })).toContain("Saving");
  });
});
