import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomDto } from "@/lib/rooms/types";
import { apiCopy } from "../copy/api";
import { importCopy } from "../copy/import";
import { planRoomCopy } from "../copy/plan-room";
import { reportCopy } from "../copy/report";
import { roomsCopy } from "../copy/rooms";
import { shellCopy } from "../copy/shell";
import { RoomsView, type RoomsViewProps } from "./RoomsView";

const noop = () => {};
const rooms: RoomDto[] = [
  {
    id: "1",
    code: "C302",
    name: "Phòng họp",
    description: null,
    floor: "3",
    seatCount: 4,
    occupiedCount: 1,
    disabled: false,
    musicLounge: false,
    lobby: false,
  },
  {
    id: "2",
    code: "C400",
    name: "Kho",
    description: null,
    floor: null,
    seatCount: 0,
    occupiedCount: 0,
    disabled: false,
    musicLounge: false,
    lobby: false,
  },
];
const render = (p: Partial<RoomsViewProps> = {}) =>
  renderToStaticMarkup(
    <RoomsView
      status="ready"
      rooms={rooms}
      errorCode={null}
      canManage={false}
      onRetry={noop}
      onNew={noop}
      onEdit={noop}
      onDelete={noop}
      onDisable={noop}
      onEnable={noop}
      {...p}
    />,
  );

describe("RoomsView", () => {
  it("RV1: a Manager's room list has no Edit action", () => {
    const html = render({ canManage: false });
    expect(html).not.toContain(roomsCopy.edit);
  });
  it("RV2: a lobby card shows the Lobby pill, no seat summary and no occupancy ring", () => {
    const lobby: RoomDto = { ...rooms[1]!, id: "3", code: "L1", name: "Sảnh chính", lobby: true };
    const html = render({ rooms: [lobby] });
    expect(html).toContain(roomsCopy.lobbyMark);
    expect(html).toContain("Sảnh chính");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("seats</");
  });
  it("loading shows aria-busy skeletons and no rooms", () => {
    const html = render({ status: "loading", rooms: [] });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("C302");
  });
  it("ready with no rooms shows the empty text", () => {
    expect(render({ rooms: [] })).toContain(shellCopy.pages.rooms.empty);
  });
  it("error shows an alert with the message and Retry", () => {
    const html = render({ status: "error", rooms: [], errorCode: "unavailable" });
    expect(html).toContain('role="alert"');
    expect(html).toContain(apiCopy.errors.unavailable);
    expect(html).toContain(roomsCopy.retry);
  });
  it("error state: Report this problem next to Retry; loading/ready: absent", () => {
    expect(render({ status: "error", rooms: [], errorCode: null })).toContain(
      reportCopy.reportThis,
    );
    expect(render({ status: "loading", rooms: [] })).not.toContain(reportCopy.reportThis);
    expect(render()).not.toContain(reportCopy.reportThis);
  });
  it("ready renders a card and ring per room, 0-seat safe", () => {
    const html = render();
    for (const r of rooms) {
      expect(html).toContain(r.code);
      expect(html).toContain(r.name);
    }
    expect(html.match(/role="img"/g)).toHaveLength(2);
    expect(html).toContain(roomsCopy.occupancyLabel(1, 4));
    expect(html).toContain(roomsCopy.percent(25));
    expect(html).toContain(roomsCopy.percent(0));
  });
  it("the card code links to the room detail page", () => {
    const html = render();
    expect(html).toContain('href="/rooms/C302"');
    expect(html).toContain('href="/rooms/C400"');
  });
  it("hides New room, Edit and Delete unless canManage", () => {
    const hidden = render({ canManage: false });
    expect(hidden).not.toContain(roomsCopy.newRoom);
    expect(hidden).not.toContain(roomsCopy.editLabel("C302"));
    expect(hidden).not.toContain(roomsCopy.deleteLabel("C302"));
    const shown = render({ canManage: true });
    expect(shown).toContain(roomsCopy.newRoom);
    for (const r of rooms) {
      expect(shown).toContain(roomsCopy.editLabel(r.code));
      expect(shown).toContain(roomsCopy.deleteLabel(r.code));
    }
  });
  it("tokens: display h1, subtitle card titles, ring on the divider and ink, 44 px actions", () => {
    const html = render({ canManage: true });
    expect(html).toMatch(/<h1[^>]*text-display/);
    expect(html.match(/<h2[^>]*text-subtitle/g)).toHaveLength(rooms.length);
    expect(html).toContain("stroke-divider");
    expect(html).toContain("stroke-text-primary");
    expect(html).toMatch(/<span[^>]*text-caption/);
    expect(html).not.toContain("text-[");
    expect(html).toContain("flex flex-wrap items-center gap-2");
    const buttons = html.match(/<button[^>]*aria-label="(?:Edit|Delete)[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) expect(b).toContain("min-h-control");
  });
});

describe("RoomsView: disabled rooms (ROO-03)", () => {
  const off: RoomDto[] = [{ ...rooms[0]!, disabled: true }, rooms[1]!];
  it("Admin: Disable on an enabled room, Enable on a disabled one", () => {
    const html = render({ canManage: true, rooms: off });
    expect(html).toContain(roomsCopy.enableLabel("C302"));
    expect(html).toContain(roomsCopy.disableLabel("C400"));
    expect(html).not.toContain(roomsCopy.disableLabel("C302"));
    expect(html).not.toContain(roomsCopy.enableLabel("C400"));
  });
  it("Manager: the Disabled mark has text and an icon, and no actions", () => {
    const html = render({ canManage: false, rooms: off });
    expect(html).toContain(roomsCopy.disabledMark);
    expect(html).toContain(">block<");
    expect(html).not.toContain(roomsCopy.enable);
    expect(html).not.toContain(roomsCopy.disable);
  });
  it("an enabled room has no mark", () => {
    expect(render({ rooms })).not.toContain(roomsCopy.disabledMark);
  });
  it("shows the enable error", () => {
    expect(render({ actionError: roomsCopy.enableError })).toContain(roomsCopy.enableError);
  });

  it("shows the floor plan button beside New room only with onNewFromPlan, for Admins", () => {
    expect(render({ canManage: true })).not.toContain(planRoomCopy.button);
    const html = render({ canManage: true, onNewFromPlan: noop });
    expect(html).toContain(planRoomCopy.button);
    expect(html).toContain(roomsCopy.newRoom);
    expect(render({ canManage: false, onNewFromPlan: noop })).not.toContain(planRoomCopy.button);
  });
  it("Import rooms button only when onImport is set", () => {
    expect(render({ canManage: true })).not.toContain(importCopy.entry);
    expect(render({ canManage: false })).not.toContain(importCopy.entry);
    expect(render({ canManage: true, onImport: noop })).toContain(importCopy.entry);
  });
  it("notice renders in role=status", () => {
    expect(render({ notice: "Imported 1 room with 1 seat." })).toMatch(
      /role="status"[^>]*>Imported 1 room with 1 seat\./,
    );
    expect(render()).not.toContain('role="status"');
  });
});
