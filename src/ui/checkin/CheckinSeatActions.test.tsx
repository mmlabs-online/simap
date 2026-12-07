import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SeatDto } from "@/lib/seats/types";
import type { Tier } from "@/lib/tier";
import { checkinCopy } from "../copy/checkin";
import { seatsCopy } from "../copy/seats";
import type { PendingLookup } from "./checkin-seat-actions";
import { CheckinSeatActions } from "./CheckinSeatActions";

const seat = (over: Partial<SeatDto> = {}): SeatDto => ({
  id: "s1",
  code: "B2-03",
  seq: 3,
  roomId: "r1",
  roomCode: "B2",
  status: "empty",
  cannotSeat: false,
  cannotSeatReason: null,
  occupant: null,
  mine: false,
  group: null,
  project: null,
  deviceCount: 0,
  devices: [],
  ...over,
});
const none: PendingLookup = { status: "ready", requestId: null };
const has: PendingLookup = { status: "ready", requestId: "q1" };
const render = (
  tier: Tier | null,
  s: SeatDto | null,
  pending: PendingLookup = none,
  o: { notice?: string | null; info?: string | null; busy?: boolean; sitHere?: boolean } = {},
) =>
  renderToStaticMarkup(
    <CheckinSeatActions
      tier={tier}
      seat={s}
      pending={pending}
      notice={o.notice ?? null}
      info={o.info ?? null}
      busy={o.busy ?? false}
      onRequest={() => {}}
      onCancel={() => {}}
      sitHere={o.sitHere ? { onPress: () => {}, seatCode: "B2-03" } : undefined}
    />,
  );

describe("CheckinSeatActions", () => {
  it("user: request button with the seat code, no link", () => {
    const html = render("user", seat());
    expect(html).toContain('aria-label="Request seat B2-03"');
    expect(html).toContain(checkinCopy.seatActions.request);
    expect(html).not.toContain("<a");
    expect(html).not.toContain("/rooms");
  });
  it("pending: cancel replaces request", () => {
    const html = render("user", seat(), has);
    expect(html).toContain('aria-label="Cancel request for seat B2-03"');
    expect(html).not.toContain("Request seat");
  });
  it("manager and admin: request and Manage seat link, no room-detail actions", () => {
    for (const tier of ["manager", "admin"] as const) {
      for (const s of [
        seat(),
        seat({ occupant: { id: "m", displayName: "X" } as never, mine: true }),
      ]) {
        const html = render(tier, s);
        expect(html).toContain('href="/rooms/B2?seat=B2-03"');
        expect(html).toContain('aria-label="Manage seat B2-03"');
        for (const text of [
          seatsCopy.actions.assign,
          seatsCopy.actions.replace,
          seatsCopy.actions.release,
          seatsCopy.actions.removeOccupant,
          seatsCopy.actions.tags,
          seatsCopy.actions.blockSeat,
          seatsCopy.actions.unblockSeat,
          seatsCopy.actions.delete,
        ]) {
          expect(html).not.toContain(`>${text}<`);
        }
      }
      expect(render(tier, seat())).toContain("Request seat B2-03");
    }
  });
  it("notices render in alert and status, also without a seat", () => {
    const html = render("user", null, { status: "loading" }, { notice: "Bad", info: "Fine" });
    expect(html).toContain('<p role="alert"');
    expect(html).toContain("Bad");
    expect(html).toContain('<p role="status"');
    expect(html).toContain("Fine");
    expect(html).not.toContain("<button");
  });
  it("busy uses aria-disabled, not disabled", () => {
    const html = render("user", seat(), none, { busy: true });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled(=| )/);
  });
  it("Sit here is a labelled button only with the sitHere prop", () => {
    const html = render("user", seat(), none, { sitHere: true });
    expect(html).toContain('aria-label="Sit here at seat B2-03"');
    expect(html).toContain(">Sit here<");
    expect(html).toContain('type="button"');
    expect(render("user", seat())).not.toContain("Sit here");
  });
});
