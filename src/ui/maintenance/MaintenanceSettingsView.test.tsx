import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { maintenanceCopy as copy } from "../copy/maintenance";
import { MaintenanceSettingsView, type MaintenanceViewState } from "./MaintenanceSettingsView";

const noop = () => {};
const render = (state: MaintenanceViewState) =>
  renderToStaticMarkup(
    <MaintenanceSettingsView
      access="ok"
      state={state}
      onRetry={noop}
      onTurnOn={noop}
      onTurnOff={noop}
      onCheckAgain={noop}
    />,
  );
const ready = (over: Partial<Extract<MaintenanceViewState, { status: "ready" }>> = {}) =>
  render({
    status: "ready",
    enabled: false,
    busy: false,
    unconfirmed: false,
    errorCode: null,
    done: null,
    ...over,
  });
const button = (html: string) => /<button[\s\S]*?<\/button>/.exec(html)![0];

describe("MaintenanceSettingsView", () => {
  it("loading and load error", () => {
    expect(render({ status: "loading" })).toContain('aria-busy="true"');
    const html = render({ status: "error", errorCode: "unavailable" });
    expect(html).toContain(apiErrorMessage("unavailable").replaceAll("'", "&#x27;"));
    expect(button(html)).toContain(copy.retry);
  });
  it("on and off show the state as text with one button and a status line", () => {
    const off = ready();
    expect(off).toContain(copy.stateOff);
    expect(button(off)).toContain(copy.turnOn);
    const on = ready({ enabled: true, done: "on" });
    expect(on).toContain(copy.stateOn);
    expect(button(on)).toContain(copy.turnOff);
    expect(on.match(/<button/g)).toHaveLength(1);
    expect(on).toMatch(new RegExp(`role="status"[^>]*>${copy.turnedOn}<`));
    expect(off).toMatch(/role="status"[^>]*><\/p>/);
  });
  it("saving marks the button aria-disabled, never disabled", () => {
    const html = button(ready({ enabled: true, busy: true }));
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('disabled=""');
    expect(html).toContain(copy.saving);
  });
  it("a failed save keeps the state text and shows the error", () => {
    const html = ready({ enabled: true, errorCode: "unavailable" });
    expect(html).toContain(copy.stateOn);
    expect(html).toContain('role="alert"');
  });
  it("unconfirmed shows neither on nor off", () => {
    const html = ready({ unconfirmed: true });
    expect(html).not.toContain(copy.stateOn);
    expect(html).not.toContain(copy.stateOff);
    expect(html).toContain(copy.unconfirmed);
    expect(button(html)).toContain(copy.checkAgain);
  });
});
