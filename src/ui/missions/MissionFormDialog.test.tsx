import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CloseMissionDialogView } from "./CloseMissionDialog";
import { draftFrom, EMPTY_DRAFT } from "./mission-form";
import { MissionFormDialogView, type MissionFormDialogViewProps } from "./MissionFormDialog";
import { item } from "./fixtures";

const noop = () => {};
const base: MissionFormDialogViewProps = {
  draft: EMPTY_DRAFT,
  errors: {},
  general: null,
  limits: { perGrantCap: 50, monthlyBudget: null, used: null, remaining: null },
  minDate: "2026-12-09",
  submitting: false,
  onChange: noop,
  onClose: noop,
  onSubmit: noop,
};
const render = (p: Partial<MissionFormDialogViewProps> = {}) =>
  renderToStaticMarkup(<MissionFormDialogView {...base} {...p} />);

describe("MissionFormDialogView", () => {
  it("create: every field labelled, the due date is type=date with min, the cap and counter show", () => {
    const html = render();
    expect(html).toContain("New mission");
    for (const label of [
      "Title",
      "Description",
      "Link (optional)",
      "Reward (cookies)",
      "Max claimants (optional)",
      "Due date (optional)",
    ]) {
      expect(html).toContain(`>${label}</span>`);
    }
    expect(html).toContain('type="date"');
    expect(html).toContain('min="2026-12-09"');
    expect(html).toContain("Up to 50 cookies per mission");
    expect(html).toContain("0/1000");
    expect(html).toContain("https://");
    expect(html).toContain("Create mission");
  });
  it("loading limits: submit disabled and the loading line", () => {
    const html = render({ limits: null });
    expect(html).toContain("Loading your limit");
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });
  it("a field error renders beside its field with aria-invalid", () => {
    const html = render({ errors: { link: "Enter a link that starts with https://" } });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Enter a link that starts with https://");
    expect(html).toMatch(/aria-describedby="[^"]* [^"]*"/);
  });
  it("edit: title, initial values and the reward hint; the Vietnamese title is kept", () => {
    const m = item({ description: "Mô tả", link: "https://forms.example/x" });
    const html = render({ mission: m, draft: draftFrom(m) });
    expect(html).toContain("Edit mission");
    expect(html).toContain("Khảo sát văn hóa");
    expect(html).toContain("https://forms.example/x");
    expect(html).toContain("A new reward applies to claims approved from now on.");
    expect(html).toContain("Save changes");
  });
  it("a general error and the busy label", () => {
    const html = render({ general: "Something failed", submitting: true });
    expect(html).toContain("Something failed");
    expect(html).toContain("Creating…");
  });
});

describe("CloseMissionDialogView", () => {
  it("names the mission, says what closing does, and has the Close mission button", () => {
    const html = renderToStaticMarkup(
      <CloseMissionDialogView
        title="Khảo sát văn hóa"
        submitting={false}
        error={null}
        onClose={noop}
        onSubmit={noop}
      />,
    );
    expect(html).toContain("Khảo sát văn hóa");
    expect(html).toContain("Members can no longer claim. Pending claims can still be decided.");
    expect(html).toContain(">Close mission<");
  });
});
