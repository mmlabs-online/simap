import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOTTERY_SETTINGS_DEFAULTS, type LotteryAdminView } from "@/lib/lottery/settings";
import { apiErrorMessage } from "../copy/api";
import { gamingCopy } from "../copy/gaming";
import { initialForm, setField, type GamingForm } from "./gaming-state";
import { GamingSettingsView, type GamingViewState } from "./GamingSettingsView";

const noop = () => {};
const render = (state: GamingViewState, access: "ok" | "forbidden" = "ok") =>
  renderToStaticMarkup(
    <GamingSettingsView
      access={access}
      state={state}
      onRetry={noop}
      onChange={noop}
      onSave={noop}
    />,
  );
const ready = (form: GamingForm) => render({ status: "ready", form });
const view = (over: Partial<LotteryAdminView> = {}): LotteryAdminView => ({
  settings: LOTTERY_SETTINGS_DEFAULTS,
  pointsOn: true,
  draw: null,
  kiosk: null,
  ...over,
});
const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const draw = { drawNo: 12, drawAt: "2026-12-16T09:00:00.000000Z", jackpot: 1234, ticketsSold: 7 };
const on = { ...LOTTERY_SETTINGS_DEFAULTS, enabled: true };
const room = { roomCode: "C302", roomName: "Room C302", roomDisabled: false };

describe("GamingSettingsView", () => {
  it("one h1 Gaming, lead, h2 SiLoteri and the just-for-fun line", () => {
    const html = unescape(ready(initialForm(view())));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain(`>${gamingCopy.title}</h1>`);
    expect(html).toContain(gamingCopy.lead);
    expect(html).toContain(`>${gamingCopy.siloteri.title}</h2>`);
    expect(html).toContain("Just for fun. Cookies have no cash value.");
  });

  it("ready form: switches, interval hours and minutes, labelled inputs, rules line, no cap field", () => {
    const html = unescape(ready(initialForm(view())));
    expect(html.match(/role="switch"/g)).toHaveLength(2);
    expect(html).not.toContain("<option");
    expect(html).toContain(">Draw interval</legend>");
    expect(html).toContain(">Hours<");
    expect(html).toContain(">Minutes<");
    expect(html).toContain('value="4"');
    expect(html).toContain(gamingCopy.interval.closeLong);
    expect(html).not.toContain(gamingCopy.interval.notifyNote);
    expect(html).toContain(">Ticket price<");
    expect(html).toContain(">Starting jackpot<");
    expect(html).not.toMatch(/tickets per member/i);
    expect(html).toContain("Each member can buy up to 500 tickets per draw.");
    expect(html).toContain("<legend");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save</);
    expect(html).toContain("Changes apply from the next draw.");
    expect(html).not.toMatch(/5 minutes?/i);
  });

  it("hint under the interval fields follows the typed value", () => {
    const at = (h: string, m: string) =>
      unescape(
        ready(setField(setField(initialForm(view()), "intervalHours", h), "intervalMinutes", m)),
      );
    const short = at("0", "1");
    expect(short).toContain(gamingCopy.interval.closeShort);
    expect(short).toContain(gamingCopy.interval.notifyNote);
    const ten = at("0", "10");
    expect(ten).toContain(gamingCopy.interval.closeLong);
    expect(ten).not.toContain(gamingCopy.interval.notifyNote);
  });

  it("24 h 1 min shows the field error and no hint; Save is disabled", () => {
    const html = unescape(
      ready(setField(setField(initialForm(view()), "intervalHours", "24"), "intervalMinutes", "1")),
    );
    expect(html).toContain(gamingCopy.errors.drawInterval);
    expect(html).not.toContain(gamingCopy.interval.closeLong);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save</);
  });

  it("points off: switch disabled and unchecked, described by the hint, link outside the label; price enabled", () => {
    const html = unescape(ready(initialForm(view({ pointsOn: false, settings: on }))));
    const sw = html.match(/<input[^>]*role="switch"[^>]*>/)![0];
    expect(sw).toContain('disabled=""');
    expect(sw).not.toContain('checked=""');
    const hintId = html.match(/<p id="([^"]+)"[^>]*><span>Turn cookies on first<\/span>/)![1]!;
    expect(sw).toContain(hintId);
    expect(html).toMatch(/<\/label>[\s\S]*<a [^>]*href="\/configurations\/points"/);
    const price = html.match(/<input[^>]*inputMode="numeric"[^>]*>/)![0];
    expect(price).not.toContain("disabled");
  });

  it("status none: no draw open, with the enable hint while off", () => {
    expect(ready(initialForm(view()))).toContain("No draw is open.");
    expect(ready(initialForm(view()))).toContain(gamingCopy.status.noneOff);
    expect(ready(initialForm(view({ settings: on })))).not.toContain(gamingCopy.status.noneOff);
  });

  it("status open: draw number, time in UTC+7, jackpot and tickets sold", () => {
    const html = ready(initialForm(view({ settings: on, draw })));
    expect(html).toContain("Draw #12");
    expect(html).toContain("Draws at 16:00 (UTC+7)");
    expect(html).toContain("1,234 cookies");
    expect(html).toContain(">7<");
  });

  it("status offPending: SiLoteri is off, the draw still settles", () => {
    expect(ready(initialForm(view({ draw })))).toContain(
      "SiLoteri is off. Draw #12 still settles at 16:00.",
    );
  });

  it("kiosk placed, room disabled, none", () => {
    expect(ready(initialForm(view({ kiosk: room })))).toContain("Kiosk in C302");
    const closed = unescape(ready(initialForm(view({ kiosk: { ...room, roomDisabled: true } }))));
    expect(closed).toContain(gamingCopy.status.kioskClosed);
    const none = unescape(ready(initialForm(view())));
    expect(none).toContain(gamingCopy.status.noKiosk);
    expect(none).toMatch(/role="status"[^>]*><span>No SiLoteri kiosk[\s\S]*<a [^>]*href="\/rooms"/);
  });

  it("a 422 field error shows under Ticket price with aria-invalid", () => {
    const form: GamingForm = {
      ...setField(initialForm(view()), "ticketPrice", "20"),
      status: "error",
      errorCode: "invalid_settings",
      errorField: "ticketPrice",
    };
    const html = ready(form);
    expect(html).toContain(gamingCopy.errors.ticketPrice);
    expect(html).toContain('aria-invalid="true"');
    expect(html).not.toContain('role="alert"');
  });

  it("error status shows the message in role=alert; saved shows the note in role=status; saving is busy", () => {
    const base = setField(initialForm(view()), "ticketPrice", "20");
    const err = ready({ ...base, status: "error", errorCode: "points_off" });
    expect(err).toContain('role="alert"');
    expect(unescape(err)).toContain(apiErrorMessage("points_off"));
    expect(ready({ ...base, status: "saved" })).toContain(`>${gamingCopy.saved}</p>`);
    expect(ready({ ...base, status: "saving" })).toContain('aria-busy="true"');
  });

  it("load error shows the message and a Try again button; forbidden shows no form", () => {
    const html = unescape(render({ status: "error", errorCode: "unavailable" }));
    expect(html).toContain(apiErrorMessage("unavailable"));
    expect(html).toContain(">Try again<");
    const f = render({ status: "loading" }, "forbidden");
    expect(f).toContain(gamingCopy.noAccess);
    expect(f).not.toContain("<form");
  });

  it("2-digit prize: field, hint 12.4 for 100, 24.9 for 200, none for 0, no figure when invalid", () => {
    const base = initialForm(view());
    const html = unescape(ready(base));
    expect(html).toContain(`>${gamingCopy.twoDigit.label}<`);
    expect(html).toContain(gamingCopy.twoDigit.average("12.4", 10));
    expect(html).toContain(gamingCopy.twoDigit.jackpotExtra);
    expect(unescape(ready(setField(base, "twoDigitPrize", "200")))).toContain(
      gamingCopy.twoDigit.average("24.9", 10),
    );
    expect(html).toContain("(price 10)");
    expect(unescape(ready(setField(base, "ticketPrice", "25")))).toContain("(price 25)");
    expect(unescape(ready(setField(base, "ticketPrice", "abc")))).toContain("(price 10)");
    const zero = unescape(ready(setField(base, "twoDigitPrize", "0")));
    expect(zero).toContain(gamingCopy.twoDigit.none);
    expect(zero).not.toContain("On average");
    const bad = unescape(ready(setField(base, "twoDigitPrize", "10001")));
    expect(bad).not.toContain("On average");
    expect(bad).toContain(gamingCopy.errors.twoDigitPrize);
  });
});
