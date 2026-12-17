export type RoomDto = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  floor: string | null;
  seatCount: number;
  occupiedCount: number;
  /** True while an Admin has disabled the room (ROO-03); Users never get such a room. */
  disabled: boolean;
  /** True while the room is a music lounge (PRE-15): members checked in share one queue. */
  musicLounge: boolean;
  /** True while the room is a lobby (PRE-16): members check in without a seat; no seats allowed. */
  lobby: boolean;
};

export type DeleteImpact = {
  seats: number;
  occupiedSeats: number;
  placedDevices: number;
  pendingRequests: number;
};

/** What disabling a room would release (ROO-03), shown before the Admin confirms. */
export type DisableImpact = {
  occupiedSeats: number;
  members: number;
  placedDevices: number;
  pendingRequests: number;
  activeCheckIns: number;
};
