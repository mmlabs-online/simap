import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { musicCopy } from "../copy/music";
import { TrackPicker, type TrackPickerProps } from "./TrackPicker";

const tracks = [
  { id: "1", title: "Alpha", artist: "Band" },
  { id: "2", title: "Beta", artist: null },
  { id: "3", title: "Gamma", artist: null, hidden: true },
  { id: "4", title: "Delta", artist: null },
];
const noop = () => {};
const render = (over: Partial<TrackPickerProps> = {}) =>
  renderToStaticMarkup(
    <TrackPicker
      tracks={tracks}
      excludeIds={["4"]}
      query=""
      onQuery={noop}
      onPick={noop}
      busy={false}
      actionLabel={(t) => `Add ${t}`}
      {...over}
    />,
  );

describe("TrackPicker meta", () => {
  it("meta renders a caption line and describes the button", () => {
    const html = render({ meta: (t) => `Uploaded by X ${t.title}` });
    expect(html).toContain("Uploaded by X Alpha");
    const id = /aria-describedby="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`id="${id}"`);
    expect(render()).not.toContain("aria-describedby");
  });
});

describe("TrackPicker", () => {
  it("has a labelled search input", () => {
    const html = render();
    expect(html).toContain('type="search"');
    expect(html).toContain(musicCopy.picker.searchLabel);
  });
  it("renders one labelled button per result, without excluded and hidden tracks", () => {
    const html = render();
    expect(html).toContain('aria-label="Add Alpha"');
    expect(html).toContain('aria-label="Add Beta"');
    expect(html).not.toContain("Gamma");
    expect(html).not.toContain("Delta");
  });
  it("shows the no-results text for a query without a match", () => {
    expect(render({ query: "zzz" })).toContain(musicCopy.picker.noResults);
  });
  it("shows the empty text for an empty list", () => {
    expect(render({ tracks: [], emptyText: "Nothing here." })).toContain("Nothing here.");
  });
  it("disabledNote makes the buttons aria-disabled and renders the note", () => {
    const html = render({ disabledNote: "Full." });
    expect(html).toContain("Full.");
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
  });
  it("busy makes the buttons aria-disabled", () => {
    expect(render({ busy: true }).match(/aria-disabled="true"/g)).toHaveLength(2);
  });
});
