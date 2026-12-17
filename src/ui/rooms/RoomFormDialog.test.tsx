import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomDto } from "@/lib/rooms/types";
import { roomsCopy } from "../copy/rooms";
import { RoomFormDialog } from "./RoomFormDialog";
import type { RoomsApi } from "./rooms-api";

const noop = () => {};
const api = {} as RoomsApi;
const room: RoomDto = {
  id: "r1",
  code: "A01",
  name: "Room",
  description: null,
  floor: null,
  seatCount: 0,
  occupiedCount: 0,
  disabled: false,
  musicLounge: true,
  lobby: false,
};

const render = (r: RoomDto | null) =>
  renderToStaticMarkup(<RoomFormDialog open room={r} api={api} onClose={noop} onDone={noop} />);

describe("RoomFormDialog music lounge", () => {
  it("shows the checkbox and hint in edit mode, checked for a lounge", () => {
    const html = render(room);
    expect(html).toContain(roomsCopy.fields.musicLounge);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("checked");
  });
  it("hides the checkbox in create mode", () => {
    const html = render(null);
    expect(html).not.toContain(roomsCopy.fields.musicLounge);
    expect(html).not.toContain('type="checkbox"');
  });
});
