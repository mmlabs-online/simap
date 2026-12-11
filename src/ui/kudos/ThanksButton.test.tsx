import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThanksButton } from "./ThanksButton";

const render = (variant: "text" | "icon" | "inline") =>
  renderToStaticMarkup(<ThanksButton variant={variant} name="Lan" onClick={() => {}} />);

describe("ThanksButton", () => {
  it.each(["text", "icon", "inline"] as const)(
    "%s has the Send a cookie label and type=button",
    (v) => {
      const html = render(v);
      expect(html).toContain('aria-label="Send a cookie to Lan"');
      expect(html).toContain('type="button"');
    },
  );
  it("text shows the visible words Send a cookie", () => {
    expect(render("text")).toMatch(/>Send a cookie<\/button>/);
  });
  it("icon uses the 44 px box", () => {
    expect(render("icon")).toContain("size-control");
  });
  it("inline has the 44 px touch target", () => {
    expect(render("inline")).toContain("before:h-control");
  });
});
