import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomDto } from "@/lib/rooms/types";
import { shellCopy } from "./copy/shell";
import { RoomPickerOptions, RoomSwitcherView } from "./RoomSwitcher";

const room = (code: string, name: string): RoomDto => ({
  id: code,
  code,
  name,
  description: null,
  floor: null,
  seatCount: 0,
  occupiedCount: 0,
  disabled: false,
  musicLounge: false,
  lobby: false,
});
const lobby = { ...room("L1", "Sảnh chính"), lobby: true };
const rooms = [room("C302", "Phòng <họp>"), room("A1", "Lab")];
const withLobby = [...rooms, lobby];

const render = (current: string | null) =>
  renderToStaticMarkup(<RoomSwitcherView rooms={rooms} current={current} onPick={() => {}} />);

describe("RoomSwitcherView", () => {
  it("combobox markup: role, aria-expanded false, autocomplete list, controls the listbox", () => {
    const html = render("A1");
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-autocomplete="list"');
    const controls = /aria-controls="([^"]+)"/.exec(html)?.[1];
    expect(controls).toBeDefined();
    expect(html).not.toContain("<ul");
  });
  it("has an sr-only label for the input", () => {
    const html = render("A1");
    const id = /<input id="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(
      `<label for="${id}" class="sr-only">${shellCopy.roomSwitcher.label}</label>`,
    );
  });
  it("closed value is CODE - Name of the current room, escaped; placeholder when null or not listed", () => {
    expect(render("C302")).toContain('value="C302 - Phòng &lt;họp&gt;"');
    for (const c of [null, "ZZ"]) {
      const html = render(c);
      expect(html).toContain('value=""');
      expect(html).toContain(`placeholder="${shellCopy.roomSwitcher.placeholder}"`);
    }
  });
  it("SW1: a lobby option text contains (Lobby)", () => {
    const html = renderToStaticMarkup(
      <RoomPickerOptions rooms={withLobby} active={-1} listId="x" current={null} />,
    );
    expect(html).toContain("L1 - Sảnh chính (Lobby)");
    expect(html).not.toContain("A1 - Lab (Lobby)");
  });
  it("SW2: the input value for a lobby shows the suffix", () => {
    const html = renderToStaticMarkup(
      <RoomSwitcherView rooms={withLobby} current="L1" onPick={() => {}} />,
    );
    expect(html).toContain('value="L1 - Sảnh chính (Lobby)"');
  });
  it("has no select and no Go button", () => {
    const html = render("A1");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<button");
  });
  it("the open picker stacks above the Find a colleague box below it (both z-40; that box comes later in the DOM)", () => {
    expect(render(null)).toContain("relative z-40 has-[[aria-expanded=true]]:z-[41]");
  });
  it("control scale: min-h-control rounded-lg border-border-strong bg-surface text-label w-full", () => {
    const html = render(null);
    for (const c of [
      "min-h-control",
      "rounded-lg",
      "border-border-strong",
      "bg-surface",
      "text-label",
      "w-full",
    ]) {
      expect(html).toContain(c);
    }
  });
});

describe("RoomPickerOptions", () => {
  it("one option per room; the active one is aria-selected and has an id", () => {
    const html = renderToStaticMarkup(<RoomPickerOptions rooms={rooms} active={1} listId="L" />);
    expect(html.match(/role="option"/g)).toHaveLength(2);
    expect(html).toContain('id="L-0"');
    expect(html).toMatch(/id="L-1"[^>]*aria-selected="true"/);
    expect(html).toMatch(/id="L-0"[^>]*aria-selected="false"/);
  });
  it("an empty list shows the no-match row, no options", () => {
    const html = renderToStaticMarkup(<RoomPickerOptions rooms={[]} active={-1} listId="L" />);
    expect(html).toContain(shellCopy.roomSwitcher.noMatch);
    expect(html).not.toContain('role="option"');
  });
});
