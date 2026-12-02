import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { checkinPopupCopy as copy } from "../copy/checkin-popup";
import { CheckinWelcome } from "./CheckinWelcome";

type Props = Parameters<typeof CheckinWelcome>[0];

const room = (code: string, name: string, seatCode: string) => ({
  roomId: `id-${code}`,
  code,
  name,
  seatCode,
  count: null,
  lastCheckedInAt: null,
});
const base: Props = {
  name: "Ming",
  character: <span data-testid="char" />,
  seatRooms: [room("SOS", "SOS - Software", "SOS-36"), room("B2", "Annex", "B2-01")],
  selectedCode: "SOS",
  busy: false,
  errorCode: null,
  onSelect: () => {},
  onCheckIn: () => {},
};
const render = (over: Partial<Props> = {}) =>
  renderToStaticMarkup(<CheckinWelcome {...base} {...over} />);

describe("CheckinWelcome (D99)", () => {
  it("greets the member by name, with a plain fallback", () => {
    expect(render()).toContain(">Ready, Ming?</h1>");
    expect(render({ name: null })).toContain(">Ready?</h1>");
  });

  it("shows the quest tag, the character slot and the selected room's seat", () => {
    const html = render();
    expect(html).toContain(copy.quest);
    expect(html).toContain('data-testid="char"');
    expect(html).toContain(copy.waiting("SOS - Software", "SOS-36"));
  });

  it("lists only room names in one labelled dropdown, the selected room chosen", () => {
    const html = render({ selectedCode: "B2" });
    const options = html.match(/<option[^>]*>[^<]*<\/option>/g) ?? [];
    expect(options).toEqual([
      '<option value="SOS">SOS - Software</option>',
      '<option value="B2" selected="">Annex</option>',
    ]);
    const id = /<select id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain(copy.roomLabel);
    expect(html).toContain(copy.waiting("Annex", "B2-01"));
  });

  it("falls back to the first room when the selection is not a seat room", () => {
    expect(render({ selectedCode: "ZZ" })).toContain(copy.waiting("SOS - Software", "SOS-36"));
  });

  it("has one check-in button and no Just look or locked rooms", () => {
    const html = render();
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain("Check in &amp; enter room");
    expect(html).not.toContain("Just look");
    expect(html).not.toContain("Request a seat");
  });

  it("disables the button while busy and shows an error", () => {
    const html = render({ busy: true, errorCode: "conflict" });
    expect(/<button[^>]*disabled=""/.test(html)).toBe(true);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(`role="alert"`);
    expect(html).toContain(apiErrorMessage("conflict"));
  });
});
