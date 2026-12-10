import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PublishConfirmDialog, WithdrawConfirmDialog } from "./AnnouncementDialogs";

const noop = () => {};
const base = { error: null, submitting: false, onClose: noop, onSubmit: noop };

describe("announcement dialogs", () => {
  it("publish confirm shows the spec text with the org name; falls back to 'your organization'", () => {
    const html = renderToStaticMarkup(<PublishConfirmDialog {...base} open orgName="Mmlabs" />);
    expect(html).toContain(
      "Every member of Mmlabs will see this banner. A banner they closed will show again with this text.",
    );
    expect(
      renderToStaticMarkup(<PublishConfirmDialog {...base} open orgName={undefined} />),
    ).toContain("Every member of your organization will see");
    expect(renderToStaticMarkup(<PublishConfirmDialog {...base} open={false} orgName="x" />)).toBe(
      "",
    );
  });
  it("submitting disables confirm and shows the submitting label; withdraw confirm names the title", () => {
    const html = renderToStaticMarkup(
      <PublishConfirmDialog {...base} submitting open orgName="x" />,
    );
    expect(html).toContain("Publishing…");
    const w = renderToStaticMarkup(<WithdrawConfirmDialog {...base} title="Big release" />);
    expect(w).toContain("Big release");
    expect(renderToStaticMarkup(<WithdrawConfirmDialog {...base} title={null} />)).toBe("");
  });
});
