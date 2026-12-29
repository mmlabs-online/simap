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
});
