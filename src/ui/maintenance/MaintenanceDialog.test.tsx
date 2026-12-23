import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MaintenanceDialog } from "./MaintenanceDialog";

const noop = () => {};
const render = (over: Partial<Parameters<typeof MaintenanceDialog>[0]> = {}) =>
  renderToStaticMarkup(
    <MaintenanceDialog
      open
      error={null}
      submitting={false}
      onClose={noop}
      onSubmit={noop}
      {...over}
    />,
  );

describe("MaintenanceDialog", () => {
  it("closed renders nothing", () => {
    expect(render({ open: false })).toBe("");
  });
  it("names the effect, the Admins and the notifications", () => {
    const html = render();
    expect(html).toContain("Managers and users");
    expect(html).toContain("Admins keep access");
    expect(html).toContain("Notifications are still sent");
  });
  it("shows the error; Cancel is disabled while saving", () => {
    expect(render({ error: "Boom" })).toMatch(/role="alert"[^>]*>Boom</);
    expect(render()).not.toContain('disabled=""');
    expect(render({ submitting: true })).toMatch(/<button[^>]*disabled=""[^>]*>Cancel</);
  });
});
