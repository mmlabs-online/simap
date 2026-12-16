import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomImportReport } from "@/lib/rooms/import";
import { importCopy as copy } from "../copy/import";
import { ImportRoomIssuesTable, ImportRoomsView } from "./ImportRoomsDialog";
import { PICK, sortIssues, type RoomImportState } from "./room-import-state";

const noop = () => {};
const file = new File(["x"], "rooms.csv");
const report = (over: Partial<RoomImportReport> = {}): RoomImportReport => ({
  okToImport: true,
  rows: 3,
  errors: [],
  summary: { rooms: 3, seats: 12 },
  ...over,
});
const view = (state: RoomImportState, showAll = false) =>
  renderToStaticMarkup(
    <ImportRoomsView
      open
      state={state}
      showAll={showAll}
      onShowAll={noop}
      onClose={noop}
      onSubmit={noop}
    />,
  );
const preview = (r: RoomImportReport, error: string | null = null): RoomImportState => ({
  phase: "preview",
  file,
  report: r,
  error,
});
const submitButton = (h: string) => /<button[^>]*type="submit"[^>]*>[^<]*/.exec(h)?.[0] ?? "";
const withErrors = report({
  okToImport: false,
  errors: [
    { row: 2, column: "code", code: "code_taken" },
    { row: 3, column: null, code: "bad_columns" },
  ],
});

describe("pick step", () => {
  it("template button and a labelled file input with a hint", () => {
    const h = view(PICK);
    expect(h).toContain(copy.templateButton);
    expect(h).toMatch(/<input[^>]*type="file"[^>]*accept="\.csv,text\/csv"/);
    const hint = /aria-describedby="([^"]+)"[^>]*\/?>/.exec(h.slice(h.indexOf("<input")))?.[1];
    expect(hint).toBeTruthy();
    expect(h).toContain(`id="${hint}"`);
    expect(h).toMatch(/<label[^>]*for="[^"]+"[^>]*>CSV file<\/label>/);
  });
  it("a refusal shows room wording in role=alert; Check again only with a retry file", () => {
    const h = view({ phase: "pick", error: "import_no_rows", retryFile: null });
    expect(h).toMatch(/role="alert"[^>]*>The file has no room rows\./);
    expect(h).not.toContain(copy.checkAgain);
    expect(view({ phase: "pick", error: "unavailable", retryFile: file })).toContain(
      copy.checkAgain,
    );
  });
});

describe("preview step", () => {
  it("every issue row (Row, Column, Reason) and Whole row; submit disabled and described", () => {
    const h = view(preview(withErrors));
    for (const t of [copy.headers.row, copy.headers.column, copy.headers.reason])
      expect(h).toMatch(new RegExp(`<th scope="col"[^>]*>${t}</th>`));
    expect(h.match(/<tbody>[\s\S]*<\/tbody>/)![0].match(/<tr /g)).toHaveLength(2);
    expect(h).toContain(copy.wholeRow);
    expect(h).toContain(copy.errors.code_taken);
    expect(h).toMatch(/role="status"[^>]*>3 rows checked: 2 errors\./);
    const btn = submitButton(h);
    expect(btn).toContain('disabled=""');
    const id = /aria-describedby="([^"]+)"/.exec(btn)?.[1];
    expect(id).toBeTruthy();
    expect(h).toMatch(new RegExp(`id="${id}"[^>]*>${copy.blockedReason(2)}`));
  });
  it("clean preview: No errors, wouldDo text, submit enabled and labelled", () => {
    const h = view(preview(report()));
    expect(h).toContain(copy.noIssues);
    expect(h).toContain("Importing would create 3 rooms with 12 seats.");
    const btn = submitButton(h);
    expect(btn).not.toContain('disabled=""');
    expect(btn).toContain("Import 3 rooms");
  });
  it("renders the first 200 issues and Show all reveals the rest", () => {
    const many = sortIssues({
      errors: Array.from({ length: 201 }, (_, i) => ({
        row: i + 2,
        column: "name" as const,
        code: "invalid" as const,
      })),
    });
    const rows = (h: string) => h.match(/<tr class="[^"]*align-top/g)?.length;
    const h = renderToStaticMarkup(
      <ImportRoomIssuesTable issues={many} showAll={false} onShowAll={noop} />,
    );
    expect(rows(h)).toBe(200);
    expect(h).toContain(copy.showAll(201));
    const all = renderToStaticMarkup(
      <ImportRoomIssuesTable issues={many} showAll onShowAll={noop} />,
    );
    expect(rows(all)).toBe(201);
    expect(all).not.toContain(copy.showAll(201));
  });
  it("file name renders as escaped text", () => {
    const h = view({
      phase: "preview",
      file: new File(["x"], "<b>x</b>.csv"),
      report: report(),
      error: null,
    });
    expect(h).toContain("&lt;b&gt;x&lt;/b&gt;.csv");
    expect(h).not.toContain("<b>x</b>");
  });
  it("import_busy shows room wording and keeps submit enabled", () => {
    const h = view(preview(report(), "import_busy"));
    expect(h).toMatch(/role="alert"[^>]*>Another import or room change/);
    expect(submitButton(h)).not.toContain('disabled=""');
  });
});

describe("importing and done", () => {
  it("importing: submit shows Importing and Choose another is disabled", () => {
    const h = view({ phase: "importing", file, report: report() });
    const btn = submitButton(h);
    expect(btn).toContain('disabled=""');
    expect(btn).toContain(copy.importing);
    expect(h).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>[^<]*${copy.chooseAnother}`));
  });
  it("done shows rooms and seats created; submit is Close; no Cancel", () => {
    const h = view({ phase: "done", report: report({ summary: { rooms: 3, seats: 12 } }) });
    expect(h).toContain(`${copy.done.rooms}</dt><dd>3</dd>`);
    expect(h).toContain(`${copy.done.seats}</dt><dd>12</dd>`);
    expect(submitButton(h)).toContain(copy.done.close);
    expect(submitButton(h)).not.toContain('disabled=""');
    expect(h.match(/<button/g)).toHaveLength(1);
  });
});
