import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { XidachHost } from "./XidachHost";
import type { Xidach } from "./useXidach";

const xidach = {
  sheet: { kind: "ended", reason: "cancelled" },
  chip: null,
  missed: null,
  clock: null,
  flow: {},
  play: { timedOut: null },
  close: () => {},
} as unknown as Xidach;

describe("XidachHost", () => {
  it("says the arrival at the own chair in a live region inside the dialog (GAM-16)", () => {
    const html = renderToStaticMarkup(<XidachHost xidach={xidach} arrival="You are there" />);
    const dialog = html.slice(html.indexOf("<dialog"), html.indexOf("</dialog>"));
    expect(dialog).toMatch(/<p aria-live="polite"[^>]*>You are there<\/p>/);
  });

  it("says the arrival once, inside the dialog or outside the panel", () => {
    const said = (asPanel: boolean) =>
      renderToStaticMarkup(
        <XidachHost xidach={{ ...xidach, asPanel }} arrival="You are there" />,
      ).match(/You are there/g);
    expect(said(false)).toHaveLength(1);
    expect(said(true)).toHaveLength(1);
  });

  it("renders no dialog for a panel without a place, and says that the round ended once", () => {
    const html = renderToStaticMarkup(<XidachHost xidach={{ ...xidach, asPanel: true }} />);
    expect(html).not.toContain("<dialog");
    expect(html.match(/This round was closed before anyone bet/g)).toHaveLength(1);
    expect(html).toMatch(/aria-live="polite"[^>]*>This round was closed/);
  });
});
