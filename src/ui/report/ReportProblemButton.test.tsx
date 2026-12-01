import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { reportCopy } from "../copy/report";
import { ReportProblemButtonView } from "./ReportProblemButton";

describe("ReportProblemButton", () => {
  it('renders tonal button with bug_report icon and "Report this problem"', () => {
    const html = renderToStaticMarkup(
      <ReportProblemButtonView errorCode="x" onReport={() => {}} />,
    );
    expect(html).toContain(reportCopy.reportThis);
    expect(html).toContain("bug_report");
    expect(html).toContain("border-border");
  });
  it("click calls openReport with { errorCode }", () => {
    const onReport = vi.fn();
    const el = ReportProblemButtonView({ errorCode: "unavailable", onReport });
    (el.props as { onClick: () => void }).onClick();
    expect(onReport).toHaveBeenCalledWith({ errorCode: "unavailable" });
  });
});
