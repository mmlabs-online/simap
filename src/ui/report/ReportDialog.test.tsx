import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REPORT_LIMITS } from "@/lib/report/contract";
import { buildTechDetails } from "@/lib/report/tech-details";
import { reportCopy } from "../copy/report";
import { ReportDialog } from "./ReportDialog";
import { INITIAL_FORM, type ReportForm, type ReportPhase } from "./report-state";

const tech = buildTechDetails({
  pathname: "/rooms",
  appVersion: "v9.9.9",
  userAgent: "TestBrowser/1.0",
  viewport: { width: 390, height: 844 },
  openedAt: new Date("2026-11-30T03:00:00Z"),
  tier: "manager",
  errorCode: "render_error",
});

const render = (initial?: { form?: ReportForm; phase?: ReportPhase }) =>
  renderToStaticMarkup(
    <ReportDialog
      open
      tech={tech}
      onSend={async () => ({ name: "sending" })}
      onClose={() => {}}
      initial={initial}
    />,
  );

describe("ReportDialog", () => {
  it('initial: type, summary (maxLength, required), details (maxLength), checkbox checked, "What will be sent" lists every tech value', () => {
    const html = render();
    expect(html).toContain(reportCopy.types.broken);
    expect(html).toContain(reportCopy.types.looks_wrong);
    expect(html).toContain(`maxLength="${REPORT_LIMITS.summaryMax}"`);
    expect(html).toContain(`maxLength="${REPORT_LIMITS.detailsMax}"`);
    expect(html).toContain("required");
    expect(html).toMatch(/type="checkbox"[^>]*checked/);
    expect(html).toContain(reportCopy.preview);
    for (const line of tech) {
      expect(html).toContain(reportCopy.contextLabels[line.key]);
      expect(html).toContain(line.value);
    }
    expect(html).toContain(reportCopy.send);
  });
  it("unticked: no preview values rendered", () => {
    const html = render({ form: { ...INITIAL_FORM, includeTech: false } });
    for (const line of tech) expect(html).not.toContain(line.value);
    expect(html).toContain(reportCopy.previewOff);
  });
  it("error phase: role=alert message, fields keep their values", () => {
    const html = render({
      form: { ...INITIAL_FORM, summary: "Bản đồ không tải", details: "chi tiết" },
      phase: { name: "editing", error: { kind: "rate_limited", retryAfterSeconds: 120 } },
    });
    expect(html).toMatch(/role="alert"[^>]*>Too many reports\. Try again in 2 minutes\./);
    expect(html).toContain('value="Bản đồ không tải"');
    expect(html).toContain("chi tiết");
  });
  it("field errors are linked with aria-invalid and aria-describedby", () => {
    const html = render({
      phase: { name: "editing", fieldErrors: { summary: "summary_required" } },
    });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="report-summary-error"');
    expect(html).toContain(reportCopy.fieldErrors.summary_required);
  });
  it("sent phase: reference text and Done, no Cancel", () => {
    const html = render({ phase: { name: "sent", reference: "BR-1234" } });
    expect(html).toContain(reportCopy.success);
    expect(html).toContain("BR-1234");
    expect(html).toContain(reportCopy.done);
    expect(html).not.toContain(`>${reportCopy.cancel}<`);
    expect(html).not.toContain(reportCopy.send);
    const none = render({ phase: { name: "sent", reference: null } });
    expect(none).toContain(reportCopy.success);
    expect(none).not.toContain(reportCopy.reference);
  });
  it("sending phase: submit shows the sending label and is disabled", () => {
    const html = render({ phase: { name: "sending" } });
    expect(html).toContain(reportCopy.sending);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });
});
