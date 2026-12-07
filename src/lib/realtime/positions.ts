/** One character's place in a room (PRE-09). `sit` is true when the tile is a sit spot of a sittable item. */
export type RoomPositionDto = { memberId: string; x: number; y: number; sit: boolean };

/** GET /api/rooms/[id]/positions. Members at their seat are not listed. */
export type RoomPositionsResponse = {
  roomId: string;
  workDate: string;
  layoutVersion: number;
  positions: RoomPositionDto[];
};

/** POST /api/rooms/[id]/position. `position: null` means the character is at its seat. */
export type OwnPositionResponse = {
  position: { x: number; y: number; sit: boolean } | null;
  layoutVersion: number;
};
