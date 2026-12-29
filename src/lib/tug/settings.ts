/** False until every tug-of-war screen is on `main`: the server refuses turning the game on and the UI hides the
 *  section. SIM-296 sets it to true. */
export const TUG_AVAILABLE: boolean = false;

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
