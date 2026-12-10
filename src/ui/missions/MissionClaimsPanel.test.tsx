import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PendingClaim } from "@/lib/points/missions";
import { DecideDialog } from "./DecideDialog";
import { MissionClaimsPanelView, type MissionClaimsPanelViewProps } from "./MissionClaimsPanel";

const claim = (n: number, name: string | null = `Member ${n}`): PendingClaim => ({
  id: `c${n}`,
  member: { id: `m${n}`, displayName: name },
  createdAt: "2026-12-09T17:30:00.000Z",
});
const noop = () => {};
const base: MissionClaimsPanelViewProps = {
  title: "Khảo sát",
  status: "ready",
  errorText: null,
  claims: [claim(1, "Nguyễn Thị Lan"), claim(2)],
  selected: new Set(),
  onToggle: noop,
  onToggleAll: noop,
  onDecide: noop,
  onClear: noop,
  onRetry: noop,
};
const render = (p: Partial<MissionClaimsPanelViewProps> = {}) =>
  renderToStaticMarkup(<MissionClaimsPanelView {...base} {...p} />);

describe("MissionClaimsPanelView", () => {
  it("each row has a checkbox labelled with the member; a Select all checkbox", () => {
    const html = render();
    expect(html).toContain('aria-label="Select Nguyễn Thị Lan"');
    expect(html).toContain('aria-label="Select Member 2"');
    expect(html).toContain("Select all");
    expect(html).toContain("Claimed 10 Dec 2026");
  });

  it("0 selected: no Approve or Reject, an empty status region", () => {
    const html = render();
    expect(html).not.toContain(">Approve<");
    expect(html).not.toContain(">Reject<");
    expect(html).toMatch(/<p role="status" class="sr-only"><\/p>/);
  });

  it("2 selected: '2 selected' in role=status and the action bar", () => {
    const html = render({ selected: new Set(["c1", "c2"]) });
    expect(html).toMatch(/role="status"[^>]*>2 selected</);
    expect(html).toContain(">Approve<");
    expect(html).toContain(">Reject<");
    expect(html).toContain(">Clear<");
  });

  it("more than 100 pending: capped note and label", () => {
    const many = Array.from({ length: 101 }, (_, i) => claim(i));
    const html = render({ claims: many });
    expect(html).toContain("You can decide up to 100 claims at a time.");
    expect(html).toContain("Select all (first 100)");
  });

  it("at 100 selected the unchecked boxes are disabled", () => {
    const many = Array.from({ length: 101 }, (_, i) => claim(i));
    const html = render({ claims: many, selected: new Set(many.slice(0, 100).map((c) => c.id)) });
    expect(html.match(/disabled=""/g)).toHaveLength(1);
  });

  it("no pending claims -> 'No claims waiting'", () => {
    expect(render({ claims: [] })).toContain("No claims waiting.");
  });

  it("loading and error states; a former member has a fallback name", () => {
    expect(render({ status: "loading", claims: [] })).toContain('aria-busy="true"');
    const err = render({ status: "error", claims: [], errorText: "Boom" });
    expect(err).toContain('role="alert"');
    expect(err).toContain("Boom");
    expect(err).toContain("Try again");
    expect(render({ claims: [claim(1, null)] })).toContain("Select A former member");
  });
});

describe("DecideDialog", () => {
  const props = {
    decision: "approve" as const,
    count: 3,
    summary: "Approve 3 claims, +150 points total.",
    budget: "You have 100 of 200 points left this month.",
    overBudget: false,
    note: "",
    noteError: null,
    submitting: false,
    error: null,
    onNote: noop,
    onClose: noop,
    onSubmit: noop,
  };
  it("shows title, total points, budget line, the optional note and its counter", () => {
    const html = renderToStaticMarkup(<DecideDialog {...props} />);
    expect(html).toContain("Approve 3 claims");
    expect(html).toContain("+150 points total");
    expect(html).toContain("100 of 200 points left");
    expect(html).toContain("Note (optional)");
    expect(html).toContain("0/200");
    expect(html).toContain("Shown to the members in My claims.");
  });
  it("reject has no budget; a note error replaces the hint; over budget warns", () => {
    const html = renderToStaticMarkup(
      <DecideDialog {...props} decision="reject" budget={null} noteError="Bad note" />,
    );
    expect(html).toContain("Reject 3 claims");
    expect(html).toContain("Bad note");
    expect(html).toContain('aria-invalid="true"');
    expect(html).not.toContain("points left");
    expect(renderToStaticMarkup(<DecideDialog {...props} overBudget />)).toContain(
      "Some claims may be skipped",
    );
  });
});
