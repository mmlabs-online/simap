import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { groupsCopy } from "../copy/groups";
import { mapItemsCopy } from "../copy/mapItems";
import { SeatSetsSectionView, type SeatSetsSectionViewProps } from "./SeatSetsSection";
import { dto, seatSet } from "./test-items";

const copy = mapItemsCopy.seatSets;
const noop = () => {};
const sets = [
  seatSet(),
  seatSet({ id: "s2", name: "Bàn đứng", mode: "desk", chairKey: null, isDefault: false }),
  seatSet({ id: "s3", name: "Old", isDefault: false, hidden: true }),
];
const render = (p: Partial<SeatSetsSectionViewProps> = {}) =>
  renderToStaticMarkup(
    <SeatSetsSectionView
      sets={{ status: "ready", items: sets, errorCode: null }}
      items={[dto("desk.single"), dto("chair.office")]}
      itemsReady
      busyId={null}
      rowError={null}
      status={null}
      onCreate={noop}
      onEdit={noop}
      onArt={noop}
      onToggleHidden={noop}
      onRetry={noop}
      {...p}
    />,
  );

describe("SeatSetsSectionView", () => {
  it("ready: heading, labelled section, one li per set with mode, items and a dash", () => {
    const html = render();
    expect(html).toMatch(/<section aria-labelledby="[^"]+"/);
    expect(html).toContain(`>${copy.heading}</h2>`);
    expect(html.match(/<li /g)).toHaveLength(3);
    expect(html).toContain(copy.modes.desk_chair);
    expect(html).toContain(copy.summary(copy.modes.desk, dto("desk.single").name, copy.none));
  });

  it("Default and Hidden pills; a hidden set's button reads Show", () => {
    const html = render();
    expect(html).toContain(`>${copy.default}<`);
    expect(html).toContain(`>${copy.hidden}<`);
    expect(html).toContain(`aria-label="${copy.showLabel("Old")}"`);
  });

  it("default set: Hide is aria-disabled with a visible reason, not natively disabled", () => {
    const html = render();
    const btn = html.match(/<button[^>]*aria-label="Hide seat set Standard"[^>]*>/)![0];
    expect(btn).toContain('aria-disabled="true"');
    expect(btn).not.toContain(' disabled=""');
    const id = btn.match(/aria-describedby="([^"]+)"/)![1];
    expect(html).toContain(`<p id="${id}"`);
    expect(html).toContain("is the default set and can");
    expect(html.match(/aria-describedby/g)).toHaveLength(1);
  });

  it("button names", () => {
    const html = render();
    expect(html).toContain(`aria-label="${copy.editLabel("Standard")}"`);
    expect(html).toContain(`aria-label="${copy.hideLabel("Bàn đứng")}"`);
  });

  it("loading is aria-busy; error has an alert and Retry", () => {
    expect(render({ sets: { status: "loading", items: [], errorCode: null } })).toContain(
      'aria-busy="true"',
    );
    const html = render({ sets: { status: "error", items: [], errorCode: "internal" } });
    expect(html).toContain('role="alert"');
    expect(html).toContain(apiErrorMessage("internal"));
    expect(html).toContain(groupsCopy.retry);
  });

  it("rowError is an alert, status a status; busyId disables that row's toggle", () => {
    const html = render({ rowError: "boom", status: "done it", busyId: "s2" });
    expect(html).toContain('role="alert"');
    expect(html).toContain('role="status"');
    expect(html).toMatch(/<button[^>]*aria-label="Hide seat set Bàn đứng"[^>]*disabled/);
    expect(html).not.toMatch(/<button[^>]*aria-label="Show seat set Old"[^>]*disabled/);
  });

  it("itemsReady false disables New and Edit", () => {
    const html = render({ itemsReady: false });
    expect(html).toMatch(/<button[^>]*aria-label="Edit seat set Standard"[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:<span[^>]*>.*?<\/span>)?[^<]*New seat set/);
  });

  it("every row has an Art button, enabled for default and hidden sets and while itemsReady is false", () => {
    for (const html of [render(), render({ itemsReady: false })]) {
      for (const name of ["Standard", "Bàn đứng", "Old"]) {
        const btn = html.match(
          new RegExp(`<button[^>]*aria-label="${copy.art.buttonLabel(name)}"[^>]*>`),
        )![0];
        expect(btn).not.toContain('disabled=""');
      }
    }
  });
});
