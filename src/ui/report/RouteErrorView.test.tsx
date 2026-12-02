import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { reportCopy } from "../copy/report";
import { RouteErrorView } from "./RouteErrorView";

describe("RouteErrorView", () => {
  it("shows title, message, Retry and Report this problem; never shows the error message text", () => {
    const html = renderToStaticMarkup(<RouteErrorView digest="123" reset={() => {}} />);
    expect(html).toContain(reportCopy.routeError.title);
    expect(html).toContain(reportCopy.routeError.message);
    expect(html).toContain(reportCopy.routeError.retry);
    expect(html).toContain(reportCopy.reportThis);
    expect(html).not.toContain("secret boom");
  });
  it("Retry onClick is reset", () => {
    const reset = vi.fn();
    const el = RouteErrorView({ reset });
    const json = JSON.stringify(el, (_k, v) => (typeof v === "function" ? "fn" : v));
    expect(json).toContain(reportCopy.routeError.retry);
    // find the Retry button element in the tree
    const find = (n: unknown): { onClick?: unknown } | null => {
      if (!n || typeof n !== "object") return null;
      const e = n as { props?: { onClick?: unknown; children?: unknown } };
      if (e.props?.onClick === reset) return e.props;
      const kids = e.props?.children;
      for (const k of Array.isArray(kids) ? kids : [kids]) {
        const r = find(k);
        if (r) return r;
      }
      return null;
    };
    expect(find(el)).not.toBeNull();
  });
});
