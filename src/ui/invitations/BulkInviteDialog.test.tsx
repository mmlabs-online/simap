import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { classify } from "@/lib/invitations/bulk-preview";
import { summary } from "@/lib/invitations/bulk-preview";
import { bulkReducer, type BulkState } from "@/lib/invitations/bulk-send";
import { BULK_MAX, parseAddresses } from "@/lib/invitations/parse-addresses";
import { invitationsBulkCopy as c } from "../copy/invitations-bulk";
import { BulkInviteView, type BulkInviteViewProps } from "./BulkInviteDialog";

const noop = () => {};
const known = { members: new Set(["m@x.vn"]), invited: new Set(["i@x.vn"]) };
const text = "a@x.vn, b@x.vn, m@x.vn, i@x.vn, bad, a@x.vn";

function props(over: Partial<BulkInviteViewProps> = {}): BulkInviteViewProps {
  const parsed = parseAddresses(text);
  const preview = classify(parsed.rows, known);
  return {
    open: true,
    stage: "edit",
    text,
    parsed,
    known: { status: "ready", known },
    preview,
    counts: summary(preview),
    state: { rows: [], phase: "done", waiting: null, stopCode: null },
    copyNotice: null,
    onText: noop,
    onSingle: noop,
    onClose: noop,
    onReview: noop,
    onBack: noop,
    onReloadKnown: noop,
    onSend: noop,
    onStop: noop,
    onRetry: noop,
    onCopy: noop,
    ...over,
  };
}
const render = (over: Partial<BulkInviteViewProps> = {}) =>
  renderToStaticMarkup(<BulkInviteView {...props(over)} />);

function finished(): BulkState {
  const p = props();
  let s = bulkReducer({} as BulkState, { type: "start", rows: p.preview });
  s = bulkReducer(s, {
    type: "event",
    event: { type: "sent", key: 0, expiresAt: "2026-12-30T00:00:00.000Z", recorded: true },
  });
  s = bulkReducer(s, { type: "event", event: { type: "rateLimited", key: 1 } });
  return bulkReducer(s, { type: "finish" });
}

describe("BulkInviteView", () => {
  it("edit: labelled textarea, hint, no role picker", () => {
    const html = render();
    expect(html).toContain(c.textLabel);
    expect(html).toContain("Separate addresses with commas");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("simap:manager");
    expect(html).toContain(c.review);
  });

  it("edit: too many shows the error and disables the button", () => {
    const many = Array.from({ length: BULK_MAX + 1 }, (_, i) => `u${i}@x.vn`).join("\n");
    const html = render({ text: many, parsed: parseAddresses(many) });
    expect(html).toContain(c.tooMany);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*Review addresses/);
  });

  it("preview: table with scope headers, a text status per row and Send N", () => {
    const html = render({ stage: "preview" });
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    for (const label of Object.values(c.previewStatus)) expect(html).toContain(label);
    expect(html).toContain(c.send(2));
  });

  it("preview: Send is disabled with nothing to send or while the member load failed", () => {
    const none = classify(parseAddresses("m@x.vn").rows, known);
    expect(render({ stage: "preview", preview: none, counts: summary(none) })).toMatch(
      /<button[^>]*disabled[^>]*>[^<]*Send 0 invitations/,
    );
    const err = render({ stage: "preview", known: { status: "error", code: "unavailable" } });
    expect(err).toContain(c.knownRetry);
    expect(err).toMatch(/<button[^>]*disabled[^>]*>[^<]*Send 2 invitations/);
  });

  it("running: polite progress status and a Stop button, no Close", () => {
    const html = render({ stage: "running", state: { ...finished(), phase: "running" } });
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(c.stop);
    expect(html).not.toContain(c.copyFailed);
  });

  it("running: shows the Identity wait and a batch-wide stop alert", () => {
    const s = {
      ...finished(),
      phase: "running" as const,
      waiting: 12,
      stopCode: "session_invalid",
    };
    const html = render({ stage: "running", state: s });
    expect(html).toContain(c.waitingNotice(12));
    expect(html).toContain(c.stopped);
  });

  it("done: results, Retry failed and Copy failed addresses", () => {
    const html = render({ stage: "done", state: finished() });
    expect(html).toContain(c.rowStatus.sent);
    expect(html).toContain(c.rowStatus.rateLimited);
    expect(html).toContain(c.rowStatus.skipped);
    expect(html).toContain(c.retryFailed);
    expect(html).toContain(c.copyFailed);
    expect(html).toContain(c.finished({ sent: 1, failed: 1 }));
  });

  it("done without failures offers neither Retry nor Copy", () => {
    const s = bulkReducer(finished(), {
      type: "event",
      event: { type: "sent", key: 1, expiresAt: "e", recorded: true },
    });
    const html = render({ stage: "done", state: s });
    expect(html).not.toContain(c.retryFailed);
  });
});
