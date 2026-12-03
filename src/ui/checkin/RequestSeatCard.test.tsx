import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { checkinPopupCopy } from "../copy/checkin-popup";
import { RequestSeatCard } from "./RequestSeatCard";

const copy = checkinPopupCopy.requestCard;
type Props = Parameters<typeof RequestSeatCard>[0];

const base: Props = {
  name: "Ming",
  character: <span data-testid="char" />,
  rooms: [
    { code: "A1", name: "Phòng Họp" },
    { code: "B2", name: "Annex" },
  ],
  selectedCode: "B2",
  pending: [],
  onSelect: () => {},
  onChoose: () => {},
};
const render = (over: Partial<Props> = {}) =>
  renderToStaticMarkup(<RequestSeatCard {...base} {...over} />);

describe("RequestSeatCard (PRE-02, D109)", () => {
  it("shows the tag, character, greeting and intro", () => {
    const html = render();
    expect(html).toContain(copy.quest);
    expect(html).toContain('data-testid="char"');
    expect(html).toContain(">Welcome, Ming</h1>");
    expect(html).toContain("You don&#x27;t have a seat yet. Pick a room and choose an empty seat.");
  });
  it("greets without a name", () => {
    expect(render({ name: null })).toContain(">Welcome</h1>");
  });
  it("one labelled select with an option per room by name, the selected one chosen", () => {
    const html = render();
    const id = /<label for="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeDefined();
    expect(html).toContain(`<select id="${id}"`);
    expect(html).toContain(copy.roomLabel);
    expect(html.match(/<option/g)).toHaveLength(2);
    expect(html).toContain('<option value="A1">Phòng Họp</option>');
    expect(html).toContain('<option value="B2" selected="">Annex</option>');
  });
  it("lists pending requests", () => {
    const html = render({ pending: [{ id: "1", seatCode: "B2-03", roomName: "Annex" }] });
    expect(html).toContain("Request for B2-03 in Annex is pending");
    expect(render()).not.toContain("is pending");
  });
  it("has the Choose a seat button, enabled", () => {
    const btn = /<button[^>]*>[^]*?<\/button>/.exec(render())![0];
    expect(btn).toContain(copy.choose);
    expect(btn).not.toContain(`disabled=""`);
  });
  it("no rooms: the notice, no select and no button", () => {
    const html = render({ rooms: [], selectedCode: null });
    expect(html).toContain("There are no rooms yet.");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<button");
  });
});
