import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CrossOrgTotalView, type CrossOrgTotalViewProps } from "./CrossOrgTotalView";

const render = (p: CrossOrgTotalViewProps) => renderToStaticMarkup(<CrossOrgTotalView {...p} />);
const data = {
  total: 342,
  counted: [{ id: "a", name: "A" }],
  skipped: [
    { id: "b", name: "Phòng B", reason: "points_off" as const },
    { id: "c", name: "C", reason: "failed" as const },
  ],
};

describe("CrossOrgTotalView", () => {
  it('shows "All my orgs: N earned"', () => {
    const html = render({ status: "ready", data: { ...data, skipped: [] } });
    expect(html).toContain("All my orgs: 342 cookies earned");
    expect(html.match(/src="\/sprites\/cookie\.png"/g)).toHaveLength(1);
    expect(render({ status: "ready", data: { ...data, total: 1, skipped: [] } })).toContain(
      "All my orgs: 1 cookie earned",
    );
  });

  it("lists skipped orgs by name", () => {
    const html = render({ status: "ready", data });
    expect(html).toContain("Phòng B (cookies off)");
    expect(html).toContain("C (could not be read)");
  });

  it("loading and error with retry", () => {
    expect(render({ status: "loading" })).toContain('aria-busy="true"');
    const html = render({ status: "error", onRetry: () => {} });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });

  it("region is labelled", () => {
    const html = render({ status: "loading" });
    expect(html).toContain("<section");
    expect(html).toContain("Cookies across all my organizations");
  });
});
