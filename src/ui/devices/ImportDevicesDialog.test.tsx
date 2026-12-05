import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ImportReport } from "@/lib/devices/import";
import { apiErrorMessage } from "../copy/api";
import { devicesCopy } from "../copy/devices";
import { ImportDevicesView, ImportIssuesTable } from "./ImportDevicesDialog";
import { PICK, sortIssues, type ImportState } from "./import-state";

const copy = devicesCopy.import;
const noop = () => {};
const file = new File(["x"], "devices.csv");
const report = (over: Partial<ImportReport> = {}): ImportReport => ({
  okToImport: true,
  rows: 4,
  errors: [],
  warnings: [],
  summary: { create: 4, assign: 1, inventory: 3 },
  ...over,
});
const view = (state: ImportState, showAll = false) =>
  renderToStaticMarkup(
    <ImportDevicesView
      open
      state={state}
      showAll={showAll}
      onShowAll={noop}
      onClose={noop}
      onSubmit={noop}
    />,
  );
const preview = (r: ImportReport, error: string | null = null): ImportState => ({
  phase: "preview",
  file,
  report: r,
  error,
});
const submitButton = (h: string) => /<button[^>]*type="submit"[^>]*>[^<]*/.exec(h)?.[0] ?? "";
const withErrors = report({
  okToImport: false,
  errors: [{ row: 2, column: "name", code: "required" }],
  warnings: [{ row: 3, column: null, code: "no_owner" }],
});

describe("pick step", () => {
  it("template button and a labelled file input with a hint", () => {
    const h = view(PICK);
    expect(h).toContain(copy.templateButton);
    expect(h).toMatch(/<input[^>]*type="file"[^>]*accept="\.csv,text\/csv"/);
    const hint = /aria-describedby="([^"]+)"[^>]*\/?>/.exec(h.slice(h.indexOf("<input")))?.[1];
    expect(hint).toBeTruthy();
    expect(h).toContain(`id="${hint}"`);
    expect(h).toContain("1,000 rows and 1 MB");
    expect(h).toMatch(/<label[^>]*for="[^"]+"[^>]*>CSV file<\/label>/);
  });
  it("a refusal code shows its message in role=alert", () => {
    const h = view({ phase: "pick", error: "import_bad_header", retryFile: null });
    expect(h).toMatch(/role="alert"[^>]*>The header row must/);
    expect(h).toContain(apiErrorMessage("import_bad_header").replace(/'/g, "&#x27;"));
  });
  it("Check again only with a retry file", () => {
    expect(view(PICK)).not.toContain(copy.checkAgain);
    expect(view({ phase: "pick", error: "unavailable", retryFile: file })).toContain(
      copy.checkAgain,
    );
  });
});

describe("preview step", () => {
  it("semantic table with column headers, one row per issue and a status counts line", () => {
    const h = view(preview(withErrors));
    for (const t of [
      copy.headers.row,
      copy.headers.column,
      copy.headers.severity,
      copy.headers.reason,
    ])
      expect(h).toMatch(new RegExp(`<th scope="col"[^>]*>${t}</th>`));
    expect(h.match(/<tbody>[\s\S]*<\/tbody>/)![0].match(/<tr /g)).toHaveLength(2);
    expect(h).toMatch(/role="status"[^>]*>4 rows checked: 1 error, 1 warning\./);
    expect(h).toContain(copy.wholeRow);
  });
  it("error rows carry label, block icon and danger class; warning rows the info icon and warning class", () => {
    const h = renderToStaticMarkup(
      <ImportIssuesTable issues={sortIssues(withErrors)} showAll={false} onShowAll={noop} />,
    );
    const [errRow, warnRow] = h.match(
      /<tr class="border-b border-divider align-top[\s\S]*?<\/tr>/g,
    )!;
    expect(errRow).toContain(copy.severity.error);
    expect(errRow).toContain(">block<");
    expect(errRow).toContain("text-danger");
    expect(warnRow).toContain(copy.severity.warning);
    expect(warnRow).toContain(">info<");
    expect(warnRow).toContain("text-warning");
  });
  it("renders the first 200 issues and a Show all button", () => {
    const many = sortIssues({
      errors: [],
      warnings: Array.from({ length: 250 }, (_, i) => ({
        row: i + 2,
        column: "mac" as const,
        code: "invalid" as const,
      })),
    });
    const h = renderToStaticMarkup(
      <ImportIssuesTable issues={many} showAll={false} onShowAll={noop} />,
    );
    expect(h.match(/<tr class="border-b border-divider align-top/g)).toHaveLength(200);
    expect(h).toContain(copy.showAll(250));
    const all = renderToStaticMarkup(<ImportIssuesTable issues={many} showAll onShowAll={noop} />);
    expect(all.match(/<tr class="border-b border-divider align-top/g)).toHaveLength(250);
    expect(all).not.toContain(copy.showAll(250));
  });
  it("no issues reads the empty line", () => {
    expect(view(preview(report()))).toContain(copy.noIssues);
  });
  it("submit disabled with a described reason when errors remain", () => {
    const h = view(preview(withErrors));
    const btn = submitButton(h);
    expect(btn).toContain('disabled=""');
    const id = /aria-describedby="([^"]+)"/.exec(btn)?.[1];
    expect(id).toBeTruthy();
    expect(h).toMatch(new RegExp(`id="${id}"[^>]*>${copy.blockedReason(1)}`));
  });
  it("submit enabled and reads Import N devices with warnings only", () => {
    const btn = submitButton(
      view(preview(report({ warnings: [{ row: 2, column: "mac", code: "invalid" }] }))),
    );
    expect(btn).not.toContain('disabled=""');
    expect(btn).toContain("Import 4 devices");
  });
  it("submit disabled with the Importing label while importing", () => {
    const btn = submitButton(view({ phase: "importing", file, report: report() }));
    expect(btn).toContain('disabled=""');
    expect(btn).toContain(copy.importing);
  });
  it("import_busy shows its copy and keeps submit enabled", () => {
    const h = view(preview(report(), "import_busy"));
    expect(h).toMatch(/role="alert"[^>]*>Another import/);
    expect(submitButton(h)).not.toContain('disabled=""');
  });
  it("file name renders as text, escaped", () => {
    const h = view({
      phase: "preview",
      file: new File(["x"], "<b>x</b>.csv"),
      report: report(),
      error: null,
    });
    expect(h).toContain("&lt;b&gt;x&lt;/b&gt;.csv");
    expect(h).not.toContain("<b>x</b>");
  });
});

describe("done step", () => {
  it("shows the three counts, the notify note and the confirm warnings", () => {
    const h = view({
      phase: "done",
      report: report({ warnings: [{ row: 2, column: "owner_email", code: "owner_not_found" }] }),
    });
    expect(h).toContain(`${copy.done.created}</dt><dd>4</dd>`);
    expect(h).toContain(`${copy.done.assigned}</dt><dd>1</dd>`);
    expect(h).toContain(`${copy.done.inventory}</dt><dd>3</dd>`);
    expect(h).toContain(copy.done.notified);
    expect(h).toContain(copy.warnings.owner_not_found);
    expect(submitButton(h)).toContain(copy.done.close);
    expect(submitButton(h)).not.toContain('disabled=""');
  });
});
