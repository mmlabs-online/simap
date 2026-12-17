import type { DashboardDto } from "@/lib/dashboard/types";
import type { RoomDto } from "@/lib/rooms/types";
import type { RoomsApi } from "@/ui/rooms/rooms-api";

const room = (over: Partial<RoomDto>): RoomDto => ({
  id: "r",
  code: "A1",
  name: "Room",
  description: null,
  floor: null,
  seatCount: 0,
  occupiedCount: 0,
  disabled: false,
  musicLounge: false,
  lobby: false,
  ...over,
});

export const SEAT_ROOM = room({
  id: "r-a1",
  code: "A1",
  name: "Phòng họp",
  floor: "3",
  seatCount: 8,
  occupiedCount: 5,
});
export const LOBBY_ROOM = room({
  id: "r-l1",
  code: "L1",
  name: "Sảnh chính",
  floor: "1",
  lobby: true,
});
export const OTHER_LOBBY = room({ id: "r-l2", code: "L2", name: "Sảnh phụ", lobby: true });
export const OTHER_SEAT_ROOM = room({
  id: "r-b2",
  code: "B2",
  name: "Annex",
  seatCount: 4,
  occupiedCount: 1,
});

export const DEMO_ROOMS: RoomDto[] = [SEAT_ROOM, OTHER_SEAT_ROOM, LOBBY_ROOM, OTHER_LOBBY];

export const DEMO_DASHBOARD: DashboardDto = {
  totals: { rooms: 4, seats: 12, occupied: 6, devicesPlaced: 9, devicesInventory: 2, inLobbies: 3 },
  rooms: DEMO_ROOMS,
  roomsTruncated: false,
  deactivatedHolders: null,
};

/** The room edit dialog's API: saving always answers `room_has_seats`, as a seat room marked as a lobby would. */
export const REFUSING_ROOMS_API = {
  update: () => Promise.resolve({ ok: false as const, code: "room_has_seats" }),
} as unknown as RoomsApi;
