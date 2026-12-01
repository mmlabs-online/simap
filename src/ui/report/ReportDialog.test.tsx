import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REPORT_LIMITS } from "@/lib/report/contract";
import { buildTechDetails } from "@/lib/report/tech-details";
import { reportCopy } from "../copy/report";
import { ReportDialog, partialMessage } from "./ReportDialog";
import { INITIAL_FORM, type ReportForm, type ReportPhase } from "./report-state";
import type { UploadItem, UploadStatus } from "./upload-state";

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
      onRetry={async (p) => p}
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
  it("image picker: hidden multiple input with the accept list, add button and hint, no rows yet", () => {
    const html = render();
    expect(html).toContain('accept="image/png,image/jpeg,image/webp,image/gif"');
    expect(html).toMatch(/type="file"[^>]*multiple|multiple=""[^>]*type="file"/);
    expect(html).toContain(reportCopy.images.add);
    expect(html).toContain(reportCopy.images.hint);
    expect(html).not.toContain("blob:");
  });
  describe("partial phase", () => {
    const item = (name: string, status: UploadStatus): UploadItem => ({
      key: name,
      file: new File(["x"], name, { type: "image/png" }),
      status,
    });
    const partial = (items: UploadItem[], reportId: string | null = "r1"): ReportPhase => ({
      name: "partial",
      reportId,
      reference: "BR-7",
      items,
    });
    it("failed image: retry button, Done as cancel, per-image status, reference kept", () => {
      const html = render({
        phase: partial([
          item("Ảnh 1.png", { state: "done" }),
          item("b.png", { state: "failed", error: { kind: "network" } }),
        ]),
      });
      expect(html).toContain("BR-7");
      expect(html).toContain(reportCopy.images.partial);
      expect(html).toContain("Ảnh 1.png");
      expect(html).toContain(reportCopy.images.status.done);
      expect(html).toContain(reportCopy.images.status.failed.network);
      expect(html).toContain(`>${reportCopy.images.retry}<`);
      expect(html).toContain(`>${reportCopy.done}<`);
    });
    it("closed window: says the report was sent without the images, no retry", () => {
      const html = render({
        phase: partial([item("a.png", { state: "failed", error: { kind: "window_closed" } })]),
      });
      expect(html).toContain(reportCopy.images.windowClosed);
      expect(html).not.toContain(reportCopy.images.retry);
      expect(html).toContain(reportCopy.done);
    });
    it("429: message and retry offered", () => {
      const items = [
        item("a.png", { state: "failed", error: { kind: "rate_limited", retryAfterSeconds: 120 } }),
        item("b.png", {
          state: "not_sent",
          error: { kind: "rate_limited", retryAfterSeconds: 120 },
        }),
      ];
      expect(partialMessage(items)).toBe(reportCopy.images.rateLimited(120));
      const html = render({ phase: partial(items) });
      expect(html).toContain("Try again in 2 minutes");
      expect(html).toContain(reportCopy.images.retry);
    });
  });
});
