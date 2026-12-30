/** The game can be switched on. `false` hides the section and the map, and refuses the switch and new plays; a
 *  running play still finishes. */
export const TUG_AVAILABLE: boolean = true;

/** GAM-18: how many tug-of-war machines one room may hold. */
export const TUG_MACHINES_PER_ROOM = 10;

export type TugRoom = {
  roomCode: string;
  roomName: string;
  roomDisabled: boolean;
  machines: number;
};

/** `GET`/`PUT /api/tug/settings` response (any member may read it). */
export type TugSettingsView = {
  enabled: boolean;
  pointsOn: boolean;
  /** The event ranking is on, so no new play can start (PTS-02). */
  eventRunning: boolean;
  rooms: TugRoom[];
};
