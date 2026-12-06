import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SeatDto } from "@/lib/seats/types";
import { devicesCopy } from "../copy/devices";
import { portalCopy } from "../copy/portal";
import { INITIAL_PICKER } from "../seats/member-picker";
import { BulkPlaceFields, BulkReturnBody, BulkTransferFields } from "./MyBulkDialogs";

const copy = portalCopy.devices.bulk;
const noop = () => {};
const esc = (t: string) => t.replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
const seat = (id: string, code: string, primary = false) =>
  ({
    id,
    code,
    roomCode: "R1",
    devices: primary ? [{ role: "primary" }] : [],
  }) as unknown as SeatDto;
const place = (over: Partial<Parameters<typeof BulkPlaceFields>[0]> = {}) =>
  renderToStaticMarkup(
    <BulkPlaceFields
      seats={{
        status: "ready",
        seats: [seat("s1", "S-1"), seat("s2", "S-2", true)],
        onRetry: noop,
      }}
      target={undefined}
      role="secondary"
      onTarget={noop}
      onRole={noop}
      {...over}
    />,
  );

describe("BulkReturnBody", () => {
  it("count, Note for the Admin field, and the pending skip hint", () => {
    const html = renderToStaticMarkup(<BulkReturnBody count={3} note="" onNote={noop} />);
    expect(html).toContain(copy.returnBody(3));
    expect(html).toContain(devicesCopy.giveBack.note);
    expect(html).toContain(copy.pendingSkip);
  });
});

describe("BulkTransferFields", () => {
  const picker = {
    state: {
      ...INITIAL_PICKER,
      status: "ready" as const,
      items: [
        { id: "me", displayName: "Me", employeeCode: null },
        { id: "o", displayName: "Other", employeeCode: null },
      ],
    },
    query: "",
    canMore: false,
    onQuery: noop,
    onSelect: noop,
    onMore: noop,
    onRetry: noop,
  };
  const render = (name: string | null) =>
    renderToStaticMarkup(
      <BulkTransferFields picker={picker} selfId="me" note="" recipientName={name} onNote={noop} />,
    );
  it("recipients radiogroup with the caller disabled, note, pending skip hint and next text", () => {
    const html = render(null);
    expect(html).toContain(`aria-label="${devicesCopy.transfer.recipients}"`);
    expect(html).toContain(devicesCopy.transfer.ownerSuffix);
    expect(html).toContain('disabled=""');
    expect(html).toContain(devicesCopy.transfer.note);
    expect(html).toContain(copy.pendingSkip);
    expect(html).toContain(esc(copy.transferNextBefore));
    expect(render("Ann")).toContain("Ann must confirm each device.");
  });
});

describe("BulkPlaceFields", () => {
  it("inventory radio plus one radio per own seat in one labelled radiogroup; no role group until a seat is chosen; no pending skip hint", () => {
    const html = place();
    expect(html).toContain(`aria-label="${copy.target}"`);
    expect(html).toContain(portalCopy.devices.inMyInventory);
    expect(html).toContain("R1 · S-1");
    expect(html).toContain(`(${devicesCopy.place.hasPrimary})`);
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html.match(/name="([^"]+)"/g)?.length).toBe(3);
    expect(new Set(html.match(/name="([^"]+)"/g)).size).toBe(1);
    expect(html).not.toContain(`aria-label="${devicesCopy.place.role}"`);
    expect(html).not.toContain(copy.pendingSkip);
  });
  it("role group with Secondary checked and the primary hint once a seat is chosen", () => {
    const html = place({ target: "s1" });
    expect(html).toContain(`aria-label="${devicesCopy.place.role}"`);
    expect(html).toContain(copy.primaryHint);
    expect(html).toMatch(/value="secondary"[^>]*checked=""|checked=""[^>]*value="secondary"/);
    expect(place({ target: null })).not.toContain(copy.primaryHint);
  });
  it("loading text; error with Try again; no seats shows the inventory option and the hint", () => {
    expect(place({ seats: { status: "loading", seats: [], onRetry: noop } })).toContain(
      devicesCopy.place.seatsLoading,
    );
    const err = place({ seats: { status: "error", seats: [], onRetry: noop } });
    expect(err).toContain(devicesCopy.place.seatsError);
    expect(err).toContain(devicesCopy.retry);
    const none = place({ seats: { status: "ready", seats: [], onRetry: noop } });
    expect(none).toContain(esc(copy.noSeats));
    expect(none).toContain(portalCopy.devices.inMyInventory);
  });
});
