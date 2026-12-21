import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GiftButton } from "./GiftButton";

const render = (variant: "text" | "icon" | "inline") =>
  renderToStaticMarkup(<GiftButton variant={variant} name="Lan" onClick={() => {}} />);

describe("GiftButton", () => {
  it.each(["text", "icon", "inline"] as const)("%s carries the aria-label", (v) => {
    expect(render(v)).toContain('aria-label="Gift cookies to Lan"');
    expect(render(v)).toContain("redeem");
  });
  it("the text variant shows the label", () => {
    expect(render("text")).toContain(">Gift cookies<");
  });
});
