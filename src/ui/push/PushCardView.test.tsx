import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PushStatus } from "@/lib/push/opt-in";
import { pushCopy } from "../copy/push";
import { PushCardView } from "./PushCardView";
import type { PushOptIn } from "./usePushOptIn";

const noop = () => {};
const render = (status: PushStatus, o: Partial<PushOptIn> = {}) =>
  renderToStaticMarkup(
    <PushCardView
      status={status}
      busy={false}
      error={null}
      turnOn={noop}
      turnOff={noop}
      retry={noop}
      {...o}
    />,
  );
const esc = (s: string) => s.replace(/'/g, "&#x27;");

describe("PushCardView", () => {
  it.each(Object.keys(pushCopy.status) as PushStatus[])("shows the text for %s", (status) => {
    const html = render(status);
    expect(html).toContain(esc(pushCopy.status[status]));
    if (status !== "server_off" && status !== "unsupported")
      expect(html).toContain(esc(pushCopy.privacy));
  });
  it("server_off and unsupported: one inline warning with the warning icon, no card, no buttons", () => {
    for (const s of ["server_off", "unsupported"] as const) {
      const html = render(s);
      expect(html).toContain(">warning<");
      expect(html).not.toContain("<section");
      expect(html).not.toContain("<button");
      expect(html).not.toContain(esc(pushCopy.privacy));
    }
  });
  it("other statuses: the card header has the notifications icon", () => {
    expect(render("off")).toContain(">notifications<");
  });
  it("has a toggle only for off and on, and every button is type=button", () => {
    expect(render("off")).toContain(pushCopy.turnOn);
    expect(render("on")).toContain(pushCopy.turnOff);
    for (const s of [
      "checking",
      "denied",
      "unsupported",
      "server_off",
      "ios_home_screen",
    ] as const) {
      expect(render(s)).not.toContain("<button");
    }
    for (const html of [render("off"), render("on"), render("key_error")]) {
      for (const b of html.match(/<button[^>]*>/g) ?? []) expect(b).toContain('type="button"');
    }
    expect(render("key_error")).toContain(pushCopy.retry);
  });
  it("disables the toggle while busy and shows an error", () => {
    expect(render("off", { busy: true })).toMatch(/<button[^>]*disabled/);
    expect(render("off", { error: "Boom" })).toContain("Boom");
  });
  it("explains the Home Screen on iOS", () => {
    expect(render("ios_home_screen")).toContain("Add to Home Screen");
  });
});
