/** The game can be switched on. `false` hides the section and refuses the switch, new rounds and bets; running
 *  rounds still finish. */
export const XIDACH_AVAILABLE: boolean = true;

/** `small`: the room has the old 3 x 2 table without chairs. */
export type XidachTable = {
  roomCode: string;
  roomName: string;
  roomDisabled: boolean;
  small: boolean;
};

/** `GET`/`PUT /api/xidach/settings` response (any member may read it). */
export type XidachSettingsView = {
  enabled: boolean;
  pointsOn: boolean;
  /** The event ranking is on, so no new round can open (PTS-02). */
  eventRunning: boolean;
  tables: XidachTable[];
};
