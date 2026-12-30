import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { chatCopy } from "../copy/chat";
import { checkinCopy } from "../copy/checkin";
import { CHECKIN_MAP, CheckinView, type CheckinViewState } from "./CheckinView";

const render = (state: CheckinViewState) =>
  renderToStaticMarkup(<CheckinView state={state} switcher={<p>switcher-marker</p>} />);
const room: CheckinViewState = { kind: "room", map: <p>map-marker</p> };

describe("CheckinView", () => {
  it("CHECKIN_MAP is 1x stepper bare", () => {
    expect(CHECKIN_MAP).toEqual({
      defaultZoom: 1,
      zoomPlacement: "corner",
      bare: true,
      fitToFrame: true,
      lights: true,
    });
  });
  it("room state: map slot, side panel section labelled by its sr-only heading, switcher, button slot", () => {
    const html = render(room);
    expect(html).toContain("map-marker");
    expect(html).toContain("switcher-marker");
    expect(html).toContain('data-slot="checkin-button"');
    const labelledBy = /<section aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(labelledBy).toBeDefined();
    expect(html).toContain(`<h2 id="${labelledBy}" class="sr-only">${chatCopy.panelTitle}</h2>`);
  });
  it("lg grid: sidebar column then map column, map spans all rows", () => {
    const html = render(room);
    expect(html).toContain("lg:grid-cols-[var(--checkin-panel)_minmax(0,1fr)]");
    expect(html).toContain("lg:grid-rows-[auto_minmax(0,1fr)_auto]");
    expect(html).toContain("lg:col-start-2 lg:row-span-3");
  });
  it("splitter: a focusable vertical separator in room state, hidden below lg, absent in loading/error", () => {
    const html = render(room);
    const tag = /<div role="separator"[^>]*>/.exec(html)?.[0] ?? "";
    expect(tag).toContain('aria-orientation="vertical"');
    expect(tag).toContain('tabindex="0"');
    expect(tag).toContain('aria-valuenow="300"');
    expect(tag).toContain('aria-valuemin="300"');
    expect(tag).toContain(`aria-label="${checkinCopy.panelSplitter.label}"`);
    expect(tag).toContain("hidden");
    expect(tag).toContain("lg:block");
    expect(html).toContain("--checkin-panel:300px");
    expect(render({ kind: "loading" })).not.toContain('role="separator"');
    expect(render({ kind: "error", code: "internal", onRetry: () => {} })).not.toContain(
      'role="separator"',
    );
  });
  it("root fits the viewport; the side panel cell does not scroll, its panels do", () => {
    const html = render(room);
    expect(html).toMatch(/class="page-content max-w-none! [^"]*lg:flex-1 lg:min-h-0/);
    const section = /<section [^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(section).toContain("lg:min-h-0");
    expect(section).not.toContain("overflow-auto");
  });
  it("the side panel keeps clearance for the floating button below lg", () => {
    expect(/<section [^>]*class="([^"]*)"/.exec(render(room))?.[1]).toMatch(
      /pb-\[calc\(--spacing\(32\)\+env\(safe-area-inset-bottom\)\)\].*\blg:pb-0\b/,
    );
  });
  it("h1 is sr-only with the title, no text-display, no room heading", () => {
    const html = render(room);
    expect(html).toContain(`<h1 class="sr-only">${checkinCopy.title}</h1>`);
    expect(html).not.toContain("text-display");
    expect(html.match(/<h2/g)).toHaveLength(1);
  });
  it("exactly one checkin-button slot: fixed below lg, static in row 3 of column 1 from lg", () => {
    const html = render(room);
    expect(html.match(/data-slot="checkin-button"/g)).toHaveLength(1);
    expect(html).toContain("bottom-[calc(--spacing(20)+env(safe-area-inset-bottom))]");
    expect(html).toContain("fixed");
    expect(html).toContain("lg:static lg:z-auto lg:col-start-1 lg:row-start-3");
  });
  it("DOM order: switcher, map, Online, button; single column below lg", () => {
    const html = render(room);
    const at = (s: string) => html.indexOf(s);
    expect(at("switcher-marker")).toBeLessThan(at("map-marker"));
    expect(at("map-marker")).toBeLessThan(at("<section"));
    expect(at("<section")).toBeLessThan(at('data-slot="checkin-button"'));
    expect(html).toContain("grid-cols-[minmax(0,1fr)]");
  });
  it("loading and error still render the switcher and the button slot, no Online", () => {
    for (const s of [
      { kind: "loading" },
      { kind: "error", code: "internal", onRetry: () => {} },
    ] as CheckinViewState[]) {
      const html = render(s);
      expect(html).toContain("switcher-marker");
      expect(html).toContain('data-slot="checkin-button"');
      expect(html).not.toContain("<section");
    }
  });
  it("button prop renders inside data-slot=checkin-button", () => {
    const html = renderToStaticMarkup(
      <CheckinView state={room} switcher={<p>s</p>} button={<b>btn-marker</b>} />,
    );
    expect(html).toMatch(/data-slot="checkin-button"[^>]*><b>btn-marker<\/b>/);
  });
  it("loading shows aria-busy skeleton; error shows message and retry", () => {
    expect(render({ kind: "loading" })).toContain('aria-busy="true"');
    const html = render({ kind: "error", code: "internal", onRetry: () => {} });
    expect(html).toContain('role="alert"');
    expect(html).toContain(checkinCopy.retry);
  });
});

describe("CheckinView sidePanel slot", () => {
  it("sidePanel prop replaces the placeholder", () => {
    const html = renderToStaticMarkup(
      <CheckinView state={room} switcher={<p>s</p>} sidePanel={<ul>list-marker</ul>} />,
    );
    expect(html).toContain("list-marker");
    expect(html).not.toContain(checkinCopy.whosHerePlaceholder);
    expect(render(room)).toContain(checkinCopy.whosHerePlaceholder);
  });

  it("has the panel's fallback place after the map and before the chat", () => {
    const html = renderToStaticMarkup(
      <CheckinView state={room} switcher={null} panelSlot={<i>slot-marker</i>} />,
    );
    const at = html.indexOf("slot-marker");
    expect(at).toBeGreaterThan(html.indexOf("map-marker"));
    expect(at).toBeLessThan(html.indexOf("<section"));
  });
});
