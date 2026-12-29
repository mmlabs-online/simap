import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TugLeave } from "./TugLeave";

const view = (p: { unconfirmed?: boolean; ready?: boolean }) =>
  renderToStaticMarkup(
    <TugLeave
      unconfirmed={p.unconfirmed ?? false}
      ready={p.ready ?? false}
      onStay={() => {}}
      onLeave={() => {}}
    />,
  );
const button = (html: string, label: string) =>
  html.match(new RegExp(`<button[^>]*>${label}</button>`))![0];

describe("leave question", () => {
  it("says what is lost and that the match goes on, with Keep playing first", () => {
    const html = view({});
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain("Leave this match?");
    expect(html).toContain(
      "You lose the match and the 50 cookies. The match goes on while you decide.",
    );
    expect(button(html, "Keep playing")).toContain("data-tug-first");
    expect(button(html, "Keep playing")).not.toContain('disabled=""');
    expect(button(html, "Leave")).toContain('disabled=""');
    expect(button(view({ ready: true }), "Leave")).not.toContain('disabled=""');
  });

  it("has other words while the start is unconfirmed", () => {
    const html = view({ unconfirmed: true });
    expect(html).toContain("Stop trying?");
    expect(html).toContain("If the match started, the 50 cookies are lost.");
    expect(button(html, "Keep trying")).toContain("data-tug-first");
    expect(html).not.toContain("Keep playing");
  });
});
