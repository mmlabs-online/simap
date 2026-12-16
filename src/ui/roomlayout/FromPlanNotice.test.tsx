import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { layoutAiCopy } from "../copy/layout-ai";
import { FromPlanNotice } from "./FromPlanNotice";

describe("FromPlanNotice", () => {
  it("renders the notice as a status with a Try again button", () => {
    const html = renderToStaticMarkup(<FromPlanNotice onRetry={() => {}} />);
    expect(html).toContain('role="status"');
    expect(html).toContain(layoutAiCopy.fromPlan.notice);
    expect(html).toContain(layoutAiCopy.fromPlan.retry);
    expect(html).toContain("<button");
  });
  it("Try again calls onRetry", () => {
    let calls = 0;
    const el = FromPlanNotice({ onRetry: () => (calls += 1) });
    const children = (el.props as { children: { props: { onClick: () => void } }[] }).children;
    children[1].props.onClick();
    expect(calls).toBe(1);
  });
});
