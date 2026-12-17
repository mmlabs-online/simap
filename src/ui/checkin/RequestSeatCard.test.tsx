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
    { id: "r1", code: "A1", name: "Phòng Họp", lobby: false },
    { id: "r2", code: "B2", name: "Annex", lobby: false },
    { id: "l1", code: "L1", name: "Sảnh chính", lobby: true },
  ],
  selectedCode: "B2",
  pending: [],
  onSelect: () => {},
  onChoose: () => {},
  onCheckInLobby: () => {},
  busy: false,
  errorCode: null,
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
    expect(html.match(/<option/g)).toHaveLength(3);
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

  it("RS1: a lobby option reads '<name> (Lobby)'", () => {
    expect(render()).toContain('<option value="L1">Sảnh chính (Lobby)</option>');
  });
  it("RS2: a lobby selected shows Check in to lobby, not Choose a seat", () => {
    const html = render({ selectedCode: "L1" });
    expect(html).toContain(copy.checkInLobby);
    expect(html).not.toContain(copy.choose);
  });
  it("RS3: a seat room selected shows Choose a seat", () => {
    const html = render();
    expect(html).toContain(copy.choose);
    expect(html).not.toContain(copy.checkInLobby);
  });
  it("RS4: busy disables the lobby button with aria-busy; an error code is a role=alert", () => {
    const html = render({ selectedCode: "L1", busy: true, errorCode: "lobby_no_space" });
    const btn = /<button[^>]*>/.exec(html)![0];
    expect(btn).toContain("disabled");
    expect(btn).toContain('aria-busy="true"');
    expect(html).toContain('role="alert"');
    expect(render()).not.toContain('role="alert"');
  });
});
