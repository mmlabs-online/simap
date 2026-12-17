import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SeatHistoryDay, SeatHistoryDto } from "@/lib/dashboard/seat-history";
import type { RoomDto } from "@/lib/rooms/types";
import { apiCopy } from "../copy/api";
import { dashboardCopy } from "../copy/dashboard";
import { SeatUsageView, type SeatUsageViewProps } from "./SeatUsageView";
import type { SeatUsageState } from "./useSeatUsage";

const copy = dashboardCopy.usage;

const room = (id: string, code: string, name: string): RoomDto => ({
  id,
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
const rooms = [room("r1", "C302", "Phòng họp"), room("r2", "C400", "Kho")];

const dayKey = (i: number) => `2026-11-${String(i + 1).padStart(2, "0")}`;
const dtoOf = (
  make: (i: number) => Partial<SeatHistoryDay>,
  scope: SeatHistoryDto["scope"] = { kind: "org" },
): SeatHistoryDto => ({
  range: 30,
  scope,
  from: dayKey(0),
  to: dayKey(29),
  firstDataDay: dayKey(0),
  generatedAt: "2026-11-30T00:00:00.000Z",
  days: Array.from({ length: 30 }, (_, i) => ({
    day: dayKey(i),
    total: 84,
    assigned: 40 + (i === 20 ? 15 : 0),
    ...make(i),
  })),
});
const ready = (data: SeatHistoryDto, refreshing = false): SeatUsageState => ({
  status: "ready",
  data,
  errorCode: null,
  refreshing,
});

const render = (p: Partial<SeatUsageViewProps> = {}) =>
  renderToStaticMarkup(
    <SeatUsageView
      state={ready(dtoOf(() => ({})))}
      range={30}
      roomId={null}
      rooms={rooms}
      roomsTruncated={false}
      totalRooms={2}
      onRangeChange={() => {}}
      onRoomChange={() => {}}
      onRetry={() => {}}
      {...p}
    />,
  );

describe("SeatUsageView controls", () => {
  it("heading and range buttons are aria-pressed per value", () => {
    const html = render({ range: 90 });
    expect(html).toContain(copy.heading);
    for (const l of Object.values(copy.ranges)) expect(html).toContain(`>${l}</button>`);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>90 days</);
  });
  it("room options from rooms, All rooms first, selected current", () => {
    const html = render({ roomId: "r2" });
    expect(html).toContain('<label for="seat-usage-room"');
    expect(html.indexOf(`value="">${copy.allRooms}`)).toBeGreaterThan(-1);
    expect(html.indexOf(copy.allRooms)).toBeLessThan(html.indexOf("C302 · Phòng họp"));
    expect(html).toMatch(/<option value="r2" selected="">C400 · Kho<\/option>/);
  });
  it("truncated note only when roomsTruncated", () => {
    expect(render({ roomsTruncated: true, totalRooms: 9 })).toContain(copy.roomsTruncated(2, 9));
    expect(render()).not.toContain(copy.roomsTruncated(2, 2));
  });
});

describe("SeatUsageView states", () => {
  it("loading skeleton keeps controls", () => {
    const html = render({
      state: { status: "loading", data: null, errorCode: null, refreshing: false },
    });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("<svg");
    expect(html).toContain("<select");
  });
  it("error: alert + retry + controls still rendered", () => {
    const html = render({
      state: { status: "error", data: null, errorCode: "not_found", refreshing: false },
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain(apiCopy.errors.not_found);
    expect(html).toContain(dashboardCopy.retry);
    expect(html).toContain("<select");
  });
  it("refreshing sets aria-busy and keeps the chart", () => {
    const html = render({
      state: ready(
        dtoOf(() => ({})),
        true,
      ),
    });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="img"');
  });
  it("empty states", () => {
    const none = render({ state: ready(dtoOf(() => ({ total: null, assigned: null }))) });
    expect(none).toContain(copy.empty);
    expect(none).not.toContain('role="img"');
    const zero = render({ state: ready(dtoOf(() => ({ total: 0, assigned: 0 }))) });
    expect(zero).toContain(copy.noSeats);
    expect(zero).not.toContain('role="img"');
  });
});

describe("SeatUsageView chart", () => {
  const html = render();
  it("two paths: assigned solid info, total dashed", () => {
    const paths = html.match(/<path [^>]*>/g)!;
    expect(paths).toHaveLength(2);
    const assigned = paths.find((p) => p.includes("stroke-info"))!;
    const total = paths.find((p) => p.includes("stroke-text-secondary"))!;
    expect(assigned).not.toContain("stroke-dasharray");
    expect(total).toContain("stroke-dasharray");
    for (const p of paths) expect(p).toContain('vector-effect="non-scaling-stroke"');
  });
  it("svg role, label and describedby the summary", () => {
    const svg = html.match(/<svg[^>]*role="img"[^>]*>/)![0];
    expect(svg).toContain("aria-label=");
    const id = /aria-describedby="([^"]+)"/.exec(svg)![1]!;
    expect(html).toContain(`<p id="${id}"`);
  });
  it("no <text> in svg, no hex colour", () => {
    expect(html).not.toContain("<text");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
  it("legend labels", () => {
    expect(html).toContain(copy.assigned);
    expect(html).toContain(copy.total);
  });
  it("summary text", () => {
    expect(html).toContain(
      copy.summary({
        range: 30,
        scope: copy.allRooms,
        last: "30 Nov 2026",
        lastAssigned: 40,
        lastTotal: 84,
        percent: 48,
        peak: 55,
        peakDay: "21 Nov 2026",
      }),
    );
  });
  it("room scope summary names the room and disabled days", () => {
    const dto = dtoOf((i) => (i < 3 ? { total: 0, assigned: 0, disabled: true } : {}), {
      kind: "room",
      roomId: "r1",
      roomCode: "C302",
      roomName: "Phòng họp",
    });
    const h = render({ state: ready(dto), roomId: "r1" });
    expect(h).toContain("C302 · Phòng họp");
    expect(h).toContain(copy.disabledDays(3));
    expect(h).toContain(copy.disabledCell);
  });
  it("No data before text", () => {
    const dto = dtoOf((i) => (i < 2 ? { total: null, assigned: null } : {}));
    expect(render({ state: ready(dto) })).toContain(copy.noDataBefore("3 Nov 2026"));
    expect(html).not.toContain("No data before");
  });
  it("table rows equal the DTO values, newest first; null day shows No data", () => {
    const dto = dtoOf((i) => (i === 0 ? { total: null, assigned: null } : {}));
    const h = render({ state: ready(dto) });
    expect(h).toContain(copy.tableToggle);
    expect(h).toContain("<caption");
    expect(h.match(/<th scope="col"/g)).toHaveLength(4);
    expect(h.match(/<tbody>.*<\/tbody>/)![0].match(/<tr/g)).toHaveLength(30);
    expect(h.indexOf("30 Nov 2026")).toBeLessThan(h.indexOf("1 Nov 2026"));
    expect(h).toContain(">55<");
    expect(h).toContain(`>${copy.noDataCell}<`);
    expect(h).toContain('tabindex="0"');
    expect(h).toContain("max-h-80");
  });
});
